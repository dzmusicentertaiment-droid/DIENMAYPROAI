import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GenerateContentResponse, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface FbSession {
  accessToken: string;
  user: { id: string; name: string; avatarUrl?: string };
  pageTokens: Map<string, string>;
  expiresAt: number;
}

const oauthStates = new Map<string, number>();
const fbSessions = new Map<string, FbSession>();

function getAppBaseUrl(): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function requireFbSession(req: express.Request): FbSession | null {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+([a-f0-9]+)$/i);
  if (!match) return null;
  const session = fbSessions.get(match[1]);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    fbSessions.delete(match[1]);
    return null;
  }
  return session;
}

interface CachedLookupResult {
  description: string;
  sources: Array<{ title: string; uri: string }>;
  suggestedWarrantyMonths?: number;
  usedFallbackNoSearch?: boolean;
  cachedAt: number;
}

const lookupCache = new Map<string, CachedLookupResult>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorDetails(error: unknown): { status: number; message: string; isQuota: boolean } {
  const err = error as { status?: number; code?: number; message?: string };
  let status =
    typeof err?.status === 'number'
      ? err.status
      : typeof err?.code === 'number'
      ? err.code
      : 500;
  const rawMessage = err?.message || '';

  if (
    status === 429 ||
    rawMessage.includes('429') ||
    rawMessage.includes('RESOURCE_EXHAUSTED') ||
    rawMessage.toLowerCase().includes('quota') ||
    rawMessage.toLowerCase().includes('rate limit')
  ) {
    status = 429;
  } else if (status < 400 || status >= 600) {
    status = 500;
  }

  return {
    status,
    message: rawMessage,
    isQuota: status === 429,
  };
}

function formatVietnameseAIError(error: unknown, defaultMsg: string): { status: number; error: string } {
  const { status, message, isQuota } = extractErrorDetails(error);
  if (isQuota) {
    return {
      status: 429,
      error:
        'Hạn mức Gemini API tạm thời đã hết hoặc vượt giới hạn lượt gọi (429). Vui lòng đợi 1 phút rồi thử lại, hoặc chọn API Key có thanh toán trong mục Settings > Secrets trên Google AI Studio. Bạn vẫn có thể tự nhập mô tả trực tiếp bên dưới.',
    };
  }
  if (status === 401 || status === 403 || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
    return {
      status: status === 401 ? 401 : 403,
      error:
        'API Key Gemini không hợp lệ hoặc chưa được cấp quyền. Vui lòng kiểm tra lại API Key trong mục Settings > Secrets.',
    };
  }
  return {
    status,
    error: defaultMsg,
  };
}

async function generateWithRetryAndFallback(
  ai: GoogleGenAI,
  attempts: Array<{
    model: string;
    contents: string;
    useGoogleSearch?: boolean;
    thinkingLevel?: ThinkingLevel;
    responseMimeType?: string;
    responseSchema?: Record<string, unknown>;
  }>
): Promise<{ response: GenerateContentResponse; usedSearch: boolean }> {
  let lastError: unknown;

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (i > 0) {
      await sleep(900 * i);
    }
    try {
      const config: Record<string, unknown> = {};
      if (attempt.useGoogleSearch) {
        config.tools = [{ googleSearch: {} }];
      }
      if (attempt.thinkingLevel) {
        config.thinkingConfig = { thinkingLevel: attempt.thinkingLevel };
      }
      if (attempt.responseMimeType) {
        config.responseMimeType = attempt.responseMimeType;
      }
      if (attempt.responseSchema) {
        config.responseSchema = attempt.responseSchema;
      }

      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: attempt.contents,
        config: Object.keys(config).length > 0 ? config : undefined,
      });

      return { response, usedSearch: Boolean(attempt.useGoogleSearch) };
    } catch (err) {
      lastError = err;
      const details = extractErrorDetails(err);
      const isRetryable = details.isQuota || details.status === 503 || details.status === 500 || details.status === 400;
      if (!isRetryable || i === attempts.length - 1) {
        if (!isRetryable) throw err;
      }
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/lookup-model', async (req, res) => {
    try {
      const { model, category } = req.body as { model?: string; category?: string };
      const cleanModel = (model || '').trim();
      const cleanCategory = (category || 'Thiết bị điện máy').trim();

      if (!cleanModel) {
        return res.status(400).json({
          error: 'Vui lòng nhập mã Model sản phẩm trước khi tra cứu thông số.',
        });
      }

      const cacheKey = `${cleanCategory.toLowerCase()}::${cleanModel.toLowerCase()}`;
      const cached = lookupCache.get(cacheKey);
      if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
        return res.json({
          description: cached.description,
          sources: cached.sources,
          suggestedWarrantyMonths: cached.suggestedWarrantyMonths,
          usedFallbackNoSearch: cached.usedFallbackNoSearch,
        });
      }

      const ai = getGeminiClient();
      const prompt = [
        `Hãy cung cấp thông tin kỹ thuật chính xác cho sản phẩm điện máy:`,
        `- Chủng loại: ${cleanCategory}`,
        `- Mã Model: ${cleanModel}`,
        ``,
        `Yêu cầu trả lời bằng tiếng Việt ngắn gọn, rõ ràng, thực tế cho nhân viên bán hàng điện máy, gồm các dòng gạch đầu dòng:`,
        `1. Tên đầy đủ & Thương hiệu`,
        `2. Thông số chính (kích thước / dung tích / công suất / độ phân giải / công nghệ nổi bật)`,
        `3. Tính năng nổi bật (3–4 điểm thực tế khách hàng quan tâm)`,
        `4. Thời hạn bảo hành chính hãng tham khảo (số tháng)`,
        `5. Kích thước / Trọng lượng tham khảo (nếu có)`,
        ``,
        `Không viết lời mở đầu dài dòng, trình bày sạch sẽ để chèn thẳng vào ô mô tả sản phẩm.`,
      ].join('\n');

      const { response, usedSearch } = await generateWithRetryAndFallback(ai, [
        {
          model: 'gemini-4-hydrogen',
          contents: prompt,
          useGoogleSearch: true,
          thinkingLevel: ThinkingLevel.LOW,
        },
        {
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
          useGoogleSearch: true,
        },
        {
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
          useGoogleSearch: false,
        },
      ]);

      const description = (response.text || '').trim();
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources: Array<{ title: string; uri: string }> = [];
      const seenUris = new Set<string>();

      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          sources.push({
            title: title || uri,
            uri,
          });
        }
      }

      const warrantyMatch = description.match(/(\d{1,2})\s*tháng/i);
      const suggestedWarrantyMonths = warrantyMatch ? Number(warrantyMatch[1]) : undefined;

      if (!description) {
        return res.status(502).json({
          error: 'Không tìm thấy thông số phù hợp cho mã model này. Vui lòng kiểm tra lại tên model.',
        });
      }

      const payload = {
        description,
        sources: sources.slice(0, 5),
        suggestedWarrantyMonths,
        usedFallbackNoSearch: !usedSearch,
      };

      if (lookupCache.size >= 200) {
        const oldestKey = lookupCache.keys().next().value;
        if (oldestKey) lookupCache.delete(oldestKey);
      }
      lookupCache.set(cacheKey, { ...payload, cachedAt: Date.now() });

      return res.json(payload);
    } catch (error: unknown) {
      console.error('Gemini lookup-model error:', error);
      const formatted = formatVietnameseAIError(
        error,
        'Lỗi kết nối AI tra cứu thông số từ Google. Vui lòng thử lại sau.'
      );
      return res.status(formatted.status).json({ error: formatted.error });
    }
  });

  app.post('/api/ai/generate-social-post', async (req, res) => {
    try {
      const {
        model,
        category,
        conditionLabel,
        priceFormatted,
        description,
        warrantyMonths,
        platform,
        postStyle,
        promoNote,
        storeName,
        ownerName,
        storePhone,
        storeAddress,
      } = req.body as {
        model?: string;
        category?: string;
        conditionLabel?: string;
        priceFormatted?: string;
        description?: string;
        warrantyMonths?: number;
        platform?: 'facebook' | 'zalo';
        postStyle?: 'simple' | 'detailed';
        promoNote?: string;
        storeName?: string;
        ownerName?: string;
        storePhone?: string;
        storeAddress?: string;
      };

      const cleanModel = (model || '').trim();
      if (!cleanModel) {
        return res.status(400).json({
          error: 'Vui lòng chọn hoặc nhập tên sản phẩm cần tạo bài đăng.',
        });
      }

      const ai = getGeminiClient();
      const isZalo = platform === 'zalo';
      const isSimple = postStyle === 'simple';
      const cleanCondition = (conditionLabel || '').trim() || 'Mới 100%';
      const cleanAddress = (storeAddress || '').trim() || (storeName || 'Điện máy siêu rẽ').trim();

      const prompt = isSimple
        ? [
            `Bạn là trợ lý soạn bài bán hàng điện máy siêu ngắn gọn cho ${isZalo ? 'Zalo' : 'Facebook'}.`,
            `Hãy tạo đúng 1 bài đăng ĐƠN GIẢN, KHÔNG dài dòng, chỉ gồm 4 thông tin sau:`,
            `- Model: ${cleanModel}`,
            `- Tình trạng: ${cleanCondition}`,
            `- Giá: ${priceFormatted || 'Liên hệ'}`,
            `- Địa chỉ: ${cleanAddress}`,
            ``,
            `Quy tắc BẮT BUỘC:`,
            `- Chỉ xuất đúng 4 dòng gọn gàng (Model, Tình trạng, Giá, Địa chỉ), có thể gắn icon ngắn đầu mỗi dòng cho dễ nhìn.`,
            `- Tuyệt đối KHÔNG viết lời chào, KHÔNG viết mô tả tính năng, KHÔNG viết bảo hành, KHÔNG thêm ưu đãi hay lời kêu gọi dài dòng.`,
            `- Giữ nguyên chính xác tên Model, Tình trạng, Giá và Địa chỉ đã cung cấp.`,
          ].join('\n')
        : [
            `Bạn là chuyên gia viết bài bán hàng điện máy thực tế, gần gũi, dễ chốt đơn cho cửa hàng bán lẻ Việt Nam.`,
            `Hãy viết 1 bài đăng quảng cáo bán hàng dành riêng cho ${isZalo ? 'Zalo (ngắn gọn, súc tích, dễ đọc trên điện thoại, chốt đơn nhanh)' : 'Facebook (thu hút tương tác, đầy đủ ưu điểm, kêu gọi bình luận/nhắn tin)'}.`,
            ``,
            `Thông tin sản phẩm:`,
            `- Chủng loại: ${category || 'Điện máy'}`,
            `- Sản phẩm / Model: ${cleanModel}`,
            `- Tình trạng: ${cleanCondition}`,
            `- Giá bán: ${priceFormatted || 'Liên hệ báo giá tốt nhất'}`,
            `- Bảo hành: ${warrantyMonths ? `${warrantyMonths} tháng chính hãng` : 'Chính hãng'}`,
            description ? `- Thông số / Mô tả: ${description}` : '',
            promoNote ? `- Ưu đãi / Quà tặng thêm: ${promoNote}` : '',
            ``,
            `Thông tin liên hệ cửa hàng (bắt buộc đưa đầy đủ vào cuối bài):`,
            `- Cửa hàng: ${storeName || 'Điện máy siêu rẽ'}`,
            ownerName ? `- Chủ cửa hàng / Tư vấn: ${ownerName}` : '',
            storePhone ? `- SĐT / Zalo đặt hàng: ${storePhone}` : '',
            storeAddress ? `- Địa chỉ: ${storeAddress}` : '',
            ``,
            `Yêu cầu trình bày:`,
            `- Dùng icon mạng xã hội vừa phải, bắt mắt (🔥, ✅, ⚡, 📞, 📍) giúp bài viết nổi bật trên bảng tin.`,
            `- Nêu rõ tên máy, tình trạng máy, điểm nổi bật thực tế dễ hiểu cho người mua gia đình, giá bán siêu tốt và chế độ bảo hành.`,
            `- Kết bài có lời kêu gọi hành động rõ ràng kèm SĐT/Zalo và địa chỉ.`,
            `- Không viết giải thích thừa, chỉ xuất đúng nội dung bài đăng để chủ shop copy đăng ngay.`,
          ]
            .filter(Boolean)
            .join('\n');

      const { response } = await generateWithRetryAndFallback(ai, [
        {
          model: 'gemini-4-hydrogen',
          contents: prompt,
          thinkingLevel: ThinkingLevel.LOW,
        },
        {
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
        },
      ]);

      const postText = (response.text || '').trim();
      if (!postText) {
        return res.status(502).json({
          error: 'AI chưa tạo được bài viết. Vui lòng thử lại.',
        });
      }

      return res.json({ postText });
    } catch (error: unknown) {
      console.error('Gemini generate-social-post error:', error);
      const formatted = formatVietnameseAIError(
        error,
        'Lỗi kết nối AI tạo bài bán hàng. Vui lòng thử lại sau.'
      );
      return res.status(formatted.status).json({ error: formatted.error });
    }
  });

  // Batch 10-product AI post polisher for Facebook Groups
  app.post('/api/ai/generate-batch-post', async (req, res) => {
    try {
      const {
        keyword,
        postStyle,
        items,
        promoNote,
        storeName,
        ownerName,
        storePhone,
        storeAddress,
      } = req.body as {
        keyword?: string;
        postStyle?: 'simple' | 'detailed';
        items?: Array<{
          model: string;
          conditionLabel?: string;
          priceFormatted: string;
          warrantyMonths?: number;
        }>;
        promoNote?: string;
        storeName?: string;
        ownerName?: string;
        storePhone?: string;
        storeAddress?: string;
      };

      const validItems = Array.isArray(items) ? items.slice(0, 50) : [];
      if (validItems.length === 0) {
        return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 sản phẩm để tạo bài đăng.' });
      }

      const ai = getGeminiClient();
      const isSimple = postStyle === 'simple';
      const cleanAddress = (storeAddress || '').trim() || (storeName || 'Điện máy siêu rẽ').trim();

      const itemLines = validItems
        .map((it, idx) => {
          const cond = (it.conditionLabel || '').trim() || 'Mới 100%';
          if (isSimple) {
            return `${idx + 1}. Model: ${it.model} | Tình trạng: ${cond} | Giá: ${it.priceFormatted}`;
          }
          return `${idx + 1}. ${it.model} (${cond}) — Giá: ${it.priceFormatted}${
            it.warrantyMonths ? ` (BH ${it.warrantyMonths}T)` : ''
          }`;
        })
        .join('\n');

      const prompt = isSimple
        ? [
            `Hãy viết 1 bài đăng bán hàng CỰC KỲ ĐƠN GIẢN, KHÔNG dài dòng cho danh sách ${validItems.length} sản phẩm sau:`,
            ``,
            itemLines,
            ``,
            `Địa chỉ: ${cleanAddress}`,
            ``,
            `Quy tắc BẮT BUỘC:`,
            `- Mỗi sản phẩm chỉ hiển thị ngắn gọn: Model, Tình trạng, Giá (1–2 dòng thật gọn).`,
            `- Cuối bài chỉ ghi đúng 1 dòng Địa chỉ: ${cleanAddress}.`,
            `- Tuyệt đối KHÔNG viết lời mở đầu dài dòng, KHÔNG ghi thông số kỹ thuật, bảo hành, ưu đãi hay lời kêu gọi thừa.`,
            `- Giữ nguyên chính xác Model, Tình trạng và Giá từng máy.`,
          ].join('\n')
        : [
            `Hãy viết 1 bài đăng bán hàng Facebook Group hấp dẫn, gọn gàng, dễ đọc trên điện thoại cho danh sách ${validItems.length} sản phẩm điện máy (${keyword || 'Tổng hợp'}):`,
            ``,
            itemLines,
            ``,
            promoNote ? `Ưu đãi kèm theo: ${promoNote}` : '',
            `Thông tin cửa hàng cuối bài:`,
            `- ${storeName || 'Điện máy siêu rẽ'}`,
            ownerName ? `- Liên hệ: ${ownerName}` : '',
            storePhone ? `- Hotline/Zalo: ${storePhone}` : '',
            storeAddress ? `- Địa chỉ kho: ${storeAddress}` : '',
            ``,
            `Trình bày bằng tiếng Việt có icon vừa phải (🔥, ✅, 📞, 📍), giữ nguyên chính xác tên model, tình trạng và giá của từng máy trong danh sách 1-${validItems.length}, không thêm giải thích thừa.`,
          ]
            .filter(Boolean)
            .join('\n');

      const { response } = await generateWithRetryAndFallback(ai, [
        {
          model: 'gemini-4-hydrogen',
          contents: prompt,
          thinkingLevel: ThinkingLevel.LOW,
        },
        {
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
        },
      ]);

      const postText = (response.text || '').trim();
      if (!postText) {
        return res.status(502).json({ error: 'AI chưa tạo được bài viết tổng hợp.' });
      }
      return res.json({ postText });
    } catch (error: unknown) {
      console.error('Gemini generate-batch-post error:', error);
      const formatted = formatVietnameseAIError(
        error,
        'Lỗi kết nối AI tạo bài đăng nhóm.'
      );
      return res.status(formatted.status).json({ error: formatted.error });
    }
  });

  // Auto-generate Facebook & Zalo sales posts from imported Excel quote with profit markup
  app.post('/api/ai/generate-excel-post', async (req, res) => {
    try {
      const {
        sheetName,
        marginPercent,
        postStyle,
        items,
        storeName,
        ownerName,
        storePhone,
        storeAddress,
      } = req.body as {
        sheetName?: string;
        marginPercent?: number;
        postStyle?: 'simple' | 'detailed';
        items?: Array<{
          name?: string;
          retailPriceFormatted?: string;
          specsNote?: string;
        }>;
        storeName?: string;
        ownerName?: string;
        storePhone?: string;
        storeAddress?: string;
      };

      const validItems = Array.isArray(items)
        ? items
            .filter((it) => it && typeof it.name === 'string' && it.name.trim())
            .slice(0, 40)
        : [];

      if (validItems.length === 0) {
        return res.status(400).json({
          error: 'Không tìm thấy sản phẩm có giá hợp lệ trong bảng Excel để tạo bài đăng.',
        });
      }

      const ai = getGeminiClient();
      const isSimple = postStyle === 'simple';
      const cleanAddress = (storeAddress || '').trim() || (storeName || 'Điện máy siêu rẽ').trim();
      const itemLines = validItems
        .map((it, idx) => {
          const pricePart = it.retailPriceFormatted ? ` — Giá: ${it.retailPriceFormatted}` : '';
          const notePart = !isSimple && it.specsNote ? ` (${it.specsNote})` : '';
          return `${idx + 1}. ${String(it.name).trim()}${isSimple ? ' · Tình trạng: Mới 100%' : ''}${pricePart}${notePart}`;
        })
        .join('\n');

      const prompt = isSimple
        ? [
            `Bạn là trợ lý tạo bài đăng bán hàng ĐƠN GIẢN, KHÔNG dài dòng.`,
            `Từ danh sách sản phẩm và giá dưới đây, hãy trả về JSON gồm 2 trường "facebookPost" và "zaloPost" đều theo định dạng cực ngắn:`,
            `- Mỗi dòng chỉ gồm: Model — Tình trạng (Mới 100%) — Giá bán chính xác`,
            `- Cuối bài chỉ ghi 1 dòng Địa chỉ: ${cleanAddress}`,
            `- Tuyệt đối KHÔNG viết lời mở đầu, KHÔNG quảng cáo dài dòng, KHÔNG nhắc giá gốc hay % lời.`,
            ``,
            `Danh sách:`,
            itemLines,
          ].join('\n')
        : [
            `Bạn là chuyên gia viết bài bán hàng điện máy thực tế, thu hút cho cửa hàng bán lẻ Việt Nam.`,
            `Từ danh sách sản phẩm và GIÁ BÁN LẺ ĐÃ TÍNH SẴN dưới đây (${sheetName ? `Nhóm hàng: ${sheetName}` : 'Bảng giá mới nhập'}), hãy viết 2 phiên bản bài đăng bán hàng hoàn chỉnh bằng tiếng Việt:`,
            `1) facebookPost: Bài đăng Facebook hấp dẫn, thu hút tương tác, liệt kê rõ từng sản phẩm kèm giá bán lẻ chính xác, ưu điểm bảo hành chính hãng, giao lắp tận nơi và lời kêu gọi bình luận/inbox.`,
            `2) zaloPost: Bài đăng Zalo / gửi khách gọn gàng, súc tích, dễ đọc nhanh trên điện thoại, liệt kê đầy đủ từng mẫu và giá bán chính xác để chốt đơn nhanh.`,
            ``,
            `Danh sách sản phẩm & giá bán lẻ:`,
            itemLines,
            ``,
            `Thông tin liên hệ cửa hàng bắt buộc đưa vào cuối mỗi bài:`,
            `- Cửa hàng: ${storeName || 'Điện máy siêu rẽ'}`,
            ownerName ? `- Tư vấn / Chủ shop: ${ownerName}` : '',
            storePhone ? `- SĐT / Zalo đặt hàng: ${storePhone}` : '',
            storeAddress ? `- Địa chỉ: ${storeAddress}` : '',
            ``,
            `Quy tắc BẮT BUỘC:`,
            `- Giữ nguyên chính xác từng tên sản phẩm/model và giá bán lẻ trong danh sách trên (tuyệt đối KHÔNG tự đổi giá, KHÔNG nhắc tới giá gốc đại lý hay phần trăm lời ${typeof marginPercent === 'number' ? `(+${marginPercent}%)` : ''}).`,
            `- Dùng icon vừa phải, bắt mắt (🔥, ✅, ⚡, 📞, 📍) giúp dễ đọc trên điện thoại.`,
            `- Trả về đúng JSON gồm 2 trường "facebookPost" và "zaloPost".`,
          ]
            .filter(Boolean)
            .join('\n');

      const schema = {
        type: Type.OBJECT,
        properties: {
          facebookPost: {
            type: Type.STRING,
            description: 'Nội dung bài đăng Facebook kèm thông tin liên hệ shop.',
          },
          zaloPost: {
            type: Type.STRING,
            description: 'Nội dung bài đăng Zalo kèm thông tin liên hệ shop.',
          },
        },
        required: ['facebookPost', 'zaloPost'],
      };

      const { response } = await generateWithRetryAndFallback(ai, [
        {
          model: 'gemini-4-hydrogen',
          contents: prompt,
          thinkingLevel: ThinkingLevel.LOW,
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
        {
          model: 'gemini-3.1-flash-lite',
          contents: prompt,
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      ]);

      const rawText = (response.text || '').trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'AI chưa tạo được nội dung bài bán hàng từ bảng giá Excel.',
        });
      }

      let parsed: { facebookPost?: string; zaloPost?: string } = {};
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { facebookPost: rawText, zaloPost: rawText };
      }

      const facebookPost = String(parsed.facebookPost || '').trim();
      const zaloPost = String(parsed.zaloPost || '').trim();
      if (!facebookPost && !zaloPost) {
        return res.status(502).json({
          error: 'AI trả về nội dung trống. Vui lòng thử lại.',
        });
      }

      return res.json({
        facebookPost: facebookPost || zaloPost,
        zaloPost: zaloPost || facebookPost,
      });
    } catch (error: unknown) {
      console.error('Gemini generate-excel-post error:', error);
      const formatted = formatVietnameseAIError(
        error,
        'Lỗi kết nối AI tạo bài đăng từ file Excel. Vui lòng thử lại sau.'
      );
      return res.status(formatted.status).json({ error: formatted.error });
    }
  });

  // Facebook OAuth & Graph API Integration
  app.get('/api/facebook/status', (_req, res) => {
    const appId = (process.env.FACEBOOK_APP_ID || '').trim();
    const appSecret = (process.env.FACEBOOK_APP_SECRET || '').trim();
    const baseUrl = getAppBaseUrl();
    res.json({
      configured: Boolean(appId && appSecret),
      callbackUrl: `${baseUrl}/auth/facebook/callback`,
    });
  });

  app.get('/api/facebook/auth-url', (_req, res) => {
    const appId = (process.env.FACEBOOK_APP_ID || '').trim();
    const appSecret = (process.env.FACEBOOK_APP_SECRET || '').trim();
    const baseUrl = getAppBaseUrl();
    const redirectUri = `${baseUrl}/auth/facebook/callback`;

    if (!appId || !appSecret) {
      return res.status(400).json({
        configured: false,
        callbackUrl: redirectUri,
        error:
          'Chưa cấu hình FACEBOOK_APP_ID và FACEBOOK_APP_SECRET trong Settings > Secrets. Bạn vẫn có thể lưu danh sách link Nhóm Facebook và đăng nhanh bên dưới.',
      });
    }

    const state = crypto.randomBytes(16).toString('hex');
    oauthStates.set(state, Date.now() + 10 * 60 * 1000);

    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      state,
      response_type: 'code',
      scope: 'public_profile,pages_show_list,pages_read_engagement,pages_manage_posts',
    });

    return res.json({
      configured: true,
      callbackUrl: redirectUri,
      url: `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`,
    });
  });

  const handleFacebookCallback = async (req: express.Request, res: express.Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthError =
      typeof req.query.error_description === 'string'
        ? req.query.error_description
        : typeof req.query.error === 'string'
        ? req.query.error
        : '';

    if (oauthError) {
      return res.status(400).send(`
        <html><body style="font-family:sans-serif;background:#09090B;color:#fff;padding:24px;">
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'FACEBOOK_OAUTH_ERROR', error: ${JSON.stringify(oauthError)} }, '*');
              window.close();
            }
          </script>
          <p>Kết nối Facebook bị hủy hoặc lỗi: ${escapeHtml(oauthError)}</p>
        </body></html>
      `);
    }

    const stateExpiry = oauthStates.get(state);
    oauthStates.delete(state);
    if (!code || !stateExpiry || Date.now() > stateExpiry) {
      return res.status(400).send(`
        <html><body style="font-family:sans-serif;background:#09090B;color:#fff;padding:24px;">
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'FACEBOOK_OAUTH_ERROR', error: 'Phiên xác thực Facebook không hợp lệ hoặc đã hết hạn.' }, '*');
              window.close();
            }
          </script>
          <p>Phiên xác thực Facebook không hợp lệ hoặc đã hết hạn.</p>
        </body></html>
      `);
    }

    const appId = (process.env.FACEBOOK_APP_ID || '').trim();
    const appSecret = (process.env.FACEBOOK_APP_SECRET || '').trim();
    const redirectUri = `${getAppBaseUrl()}/auth/facebook/callback`;

    try {
      const tokenParams = new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: redirectUri,
        code,
      });
      const tokenResp = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?${tokenParams.toString()}`
      );
      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: { message?: string };
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error?.message || 'Không lấy được access token từ Facebook.');
      }

      const meResp = await fetch(
        `https://graph.facebook.com/v21.0/me?fields=id,name,picture.type(normal)&access_token=${encodeURIComponent(
          tokenData.access_token
        )}`
      );
      const meData = (await meResp.json()) as {
        id?: string;
        name?: string;
        picture?: { data?: { url?: string } };
      };

      const user = {
        id: meData.id || 'fb_user',
        name: meData.name || 'Tài khoản Facebook',
        avatarUrl: meData.picture?.data?.url,
      };

      const sessionToken = crypto.randomBytes(32).toString('hex');
      fbSessions.set(sessionToken, {
        accessToken: tokenData.access_token,
        user,
        pageTokens: new Map(),
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      });

      return res.send(`
        <html><body style="font-family:sans-serif;background:#09090B;color:#FACC15;padding:24px;text-align:center;">
          <script>
            if (window.opener) {
              window.opener.postMessage({
                type: 'FACEBOOK_OAUTH_SUCCESS',
                sessionToken: ${JSON.stringify(sessionToken)},
                user: ${JSON.stringify(user)}
              }, '*');
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
          <p>Đã kết nối Facebook thành công! Cửa sổ này sẽ tự đóng...</p>
        </body></html>
      `);
    } catch (err: unknown) {
      const msg = (err as { message?: string })?.message || 'Lỗi xác thực Facebook.';
      return res.status(500).send(`
        <html><body style="font-family:sans-serif;background:#09090B;color:#fca5a5;padding:24px;">
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'FACEBOOK_OAUTH_ERROR', error: ${JSON.stringify(msg)} }, '*');
              window.close();
            }
          </script>
          <p>${escapeHtml(msg)}</p>
        </body></html>
      `);
    }
  };

  app.get(['/auth/facebook/callback', '/auth/facebook/callback/'], handleFacebookCallback);

  app.get('/api/facebook/targets', async (req, res) => {
    const session = requireFbSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Phiên kết nối Facebook đã hết hạn. Vui lòng kết nối lại.' });
    }

    try {
      const targets: Array<{
        id: string;
        name: string;
        targetType: 'page' | 'group';
        category?: string;
        url: string;
        canPublishDirect: boolean;
      }> = [];

      const pagesResp = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,category,access_token&access_token=${encodeURIComponent(
          session.accessToken
        )}`
      );
      if (pagesResp.ok) {
        const pagesJson = (await pagesResp.json()) as {
          data?: Array<{ id: string; name: string; category?: string; access_token?: string }>;
        };
        for (const page of pagesJson.data || []) {
          if (page.access_token) {
            session.pageTokens.set(page.id, page.access_token);
          }
          targets.push({
            id: page.id,
            name: page.name,
            targetType: 'page',
            category: page.category,
            url: `https://www.facebook.com/${page.id}`,
            canPublishDirect: Boolean(page.access_token),
          });
        }
      }

      // Attempt groups lookup (Meta restricts /me/groups on newer Graph API apps)
      try {
        const groupsResp = await fetch(
          `https://graph.facebook.com/v21.0/me/groups?fields=id,name&limit=25&access_token=${encodeURIComponent(
            session.accessToken
          )}`
        );
        if (groupsResp.ok) {
          const groupsJson = (await groupsResp.json()) as {
            data?: Array<{ id: string; name: string }>;
          };
          for (const grp of groupsJson.data || []) {
            targets.push({
              id: grp.id,
              name: grp.name,
              targetType: 'group',
              url: `https://www.facebook.com/groups/${grp.id}`,
              canPublishDirect: false,
            });
          }
        }
      } catch {
        // Groups API unavailable on standard Meta apps
      }

      return res.json({ user: session.user, targets });
    } catch (err) {
      console.error('Facebook targets error:', err);
      return res.status(502).json({ error: 'Không tải được danh sách Trang / Nhóm từ Facebook.' });
    }
  });

  app.post('/api/facebook/publish', async (req, res) => {
    const session = requireFbSession(req);
    if (!session) {
      return res.status(401).json({ error: 'Vui lòng kết nối lại tài khoản Facebook.' });
    }

    const { targetId, message, imageDataUrls } = req.body as {
      targetId?: string;
      message?: string;
      imageDataUrls?: string[];
    };

    const cleanTargetId = (targetId || '').trim();
    if (!/^[a-zA-Z0-9_]{1,64}$/.test(cleanTargetId)) {
      return res.status(400).json({ error: 'Mã Trang/Nhóm Facebook không hợp lệ.' });
    }

    const cleanMessage = (message || '').trim();
    if (!cleanMessage || cleanMessage.length > 10000) {
      return res.status(400).json({ error: 'Nội dung bài viết không hợp lệ.' });
    }

    const accessToken = session.pageTokens.get(cleanTargetId) || session.accessToken;

    try {
      const attachedMedia: Array<{ media_fbid: string }> = [];
      const rawImages = Array.isArray(imageDataUrls) ? imageDataUrls.slice(0, 10) : [];

      for (const dataUrl of rawImages) {
        if (typeof dataUrl !== 'string') continue;
        const m = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!m) continue;
        const mimeType = m[1];
        const buffer = Buffer.from(m[2], 'base64');
        const form = new FormData();
        form.append('published', 'false');
        form.append('access_token', accessToken);
        form.append('source', new Blob([buffer], { type: mimeType }), 'product.jpg');

        const photoResp = await fetch(
          `https://graph.facebook.com/v21.0/${cleanTargetId}/photos`,
          { method: 'POST', body: form }
        );
        const photoJson = (await photoResp.json()) as { id?: string };
        if (photoResp.ok && photoJson.id) {
          attachedMedia.push({ media_fbid: photoJson.id });
        }
      }

      const feedBody = new URLSearchParams({
        message: cleanMessage,
        access_token: accessToken,
      });
      attachedMedia.forEach((media, idx) => {
        feedBody.append(`attached_media[${idx}]`, JSON.stringify(media));
      });

      const feedResp = await fetch(`https://graph.facebook.com/v21.0/${cleanTargetId}/feed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: feedBody.toString(),
      });
      const feedJson = (await feedResp.json()) as {
        id?: string;
        error?: { message?: string };
      };

      if (!feedResp.ok || !feedJson.id) {
        return res.status(400).json({
          error:
            feedJson.error?.message ||
            'Facebook không cho phép đăng API trực tiếp vào mục này (hãy dùng nút Mở Nhóm & Dán nhanh).',
        });
      }

      return res.json({
        ok: true,
        postId: feedJson.id,
        postUrl: `https://www.facebook.com/${feedJson.id}`,
      });
    } catch (err) {
      console.error('Facebook publish error:', err);
      return res.status(502).json({ error: 'Lỗi kết nối khi đăng bài lên Facebook.' });
    }
  });

  app.post('/api/facebook/logout', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+([a-f0-9]+)$/i);
    if (match) {
      fbSessions.delete(match[1]);
    }
    res.json({ ok: true });
  });

  // Google Photos Library API Proxy Routes (client-side OAuth token passed via Bearer header)
  const extractGoogleBearer = (req: express.Request): string | null => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+([A-Za-z0-9._\-~+/]+=*)$/);
    return match ? match[1] : null;
  };

  app.get('/api/google-photos/albums', async (req, res) => {
    const token = extractGoogleBearer(req);
    if (!token) {
      return res.status(401).json({ error: 'Chưa đăng nhập Google hoặc phiên đã hết hạn.' });
    }
    try {
      const pageToken =
        typeof req.query.pageToken === 'string' && req.query.pageToken.trim()
          ? `&pageToken=${encodeURIComponent(req.query.pageToken.trim())}`
          : '';
      const resp = await fetch(
        `https://photoslibrary.googleapis.com/v1/albums?pageSize=50${pageToken}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await resp.json().catch(() => ({}));
      return res.status(resp.status).json(data);
    } catch (err) {
      console.error('Google Photos list albums error:', err);
      return res.status(502).json({ error: 'Không thể kết nối Google Photos để tải album.' });
    }
  });

  app.post('/api/google-photos/albums', async (req, res) => {
    const token = extractGoogleBearer(req);
    if (!token) {
      return res.status(401).json({ error: 'Chưa đăng nhập Google hoặc phiên đã hết hạn.' });
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : '';
    if (!title) {
      return res.status(400).json({ error: 'Tên album không hợp lệ.' });
    }
    try {
      const resp = await fetch('https://photoslibrary.googleapis.com/v1/albums', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ album: { title } }),
      });
      const data = await resp.json().catch(() => ({}));
      return res.status(resp.status).json(data);
    } catch (err) {
      console.error('Google Photos create album error:', err);
      return res.status(502).json({ error: 'Không thể tạo album mới trên Google Photos.' });
    }
  });

  app.post(
    '/api/google-photos/upload-bytes',
    express.raw({ type: 'application/octet-stream', limit: '25mb' }),
    async (req, res) => {
      const token = extractGoogleBearer(req);
      if (!token) {
        return res.status(401).json({ error: 'Chưa đăng nhập Google hoặc phiên đã hết hạn.' });
      }
      const rawMime = String(req.headers['x-file-mime'] || 'image/jpeg').toLowerCase();
      const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
      const contentType = allowedMimes.includes(rawMime)
        ? rawMime === 'image/jpg'
          ? 'image/jpeg'
          : rawMime
        : 'image/jpeg';

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: 'Dữ liệu ảnh trống.' });
      }

      try {
        const resp = await fetch('https://photoslibrary.googleapis.com/v1/uploads', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/octet-stream',
            'X-Goog-Upload-Content-Type': contentType,
            'X-Goog-Upload-Protocol': 'raw',
          },
          body: new Uint8Array(req.body),
        });
        const text = await resp.text();
        if (!resp.ok) {
          let errMsg = text;
          try {
            const parsed = JSON.parse(text);
            errMsg = parsed?.error?.message || errMsg;
          } catch {
            // keep text
          }
          return res.status(resp.status).json({ error: errMsg || 'Lỗi tải ảnh lên Google Photos.' });
        }
        return res.json({ uploadToken: text });
      } catch (err) {
        console.error('Google Photos upload-bytes error:', err);
        return res.status(502).json({ error: 'Lỗi mạng khi tải ảnh lên Google Photos.' });
      }
    }
  );

  app.post('/api/google-photos/batch-create', async (req, res) => {
    const token = extractGoogleBearer(req);
    if (!token) {
      return res.status(401).json({ error: 'Chưa đăng nhập Google hoặc phiên đã hết hạn.' });
    }
    const { albumId, newMediaItems } = req.body as {
      albumId?: string;
      newMediaItems?: Array<{
        description?: string;
        simpleMediaItem?: { fileName?: string; uploadToken?: string };
      }>;
    };
    if (!Array.isArray(newMediaItems) || newMediaItems.length === 0 || newMediaItems.length > 50) {
      return res.status(400).json({ error: 'Danh sách ảnh batchCreate không hợp lệ.' });
    }
    try {
      const payload: Record<string, unknown> = { newMediaItems };
      if (typeof albumId === 'string' && albumId.trim()) {
        payload.albumId = albumId.trim();
      }
      const resp = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems:batchCreate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      return res.status(resp.status).json(data);
    } catch (err) {
      console.error('Google Photos batch-create error:', err);
      return res.status(502).json({ error: 'Không thể lưu ảnh vào album Google Photos.' });
    }
  });

  app.post('/api/google-photos/media-items', async (req, res) => {
    const token = extractGoogleBearer(req);
    if (!token) {
      return res.status(401).json({ error: 'Chưa đăng nhập Google hoặc phiên đã hết hạn.' });
    }
    const { albumId, pageSize, pageToken } = req.body as {
      albumId?: string;
      pageSize?: number;
      pageToken?: string;
    };
    try {
      const payload: Record<string, unknown> = {
        pageSize: typeof pageSize === 'number' ? Math.min(Math.max(pageSize, 1), 100) : 50,
      };
      if (typeof albumId === 'string' && albumId.trim()) {
        payload.albumId = albumId.trim();
      }
      if (typeof pageToken === 'string' && pageToken.trim()) {
        payload.pageToken = pageToken.trim();
      }
      const resp = await fetch('https://photoslibrary.googleapis.com/v1/mediaItems:search', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      return res.status(resp.status).json(data);
    } catch (err) {
      console.error('Google Photos media-items error:', err);
      return res.status(502).json({ error: 'Không thể tải danh sách ảnh từ Google Photos.' });
    }
  });

  // Public Store Catalog for Google Sites Embed & Customer Showcase Link
  const catalogDataDir = path.resolve(__dirname, '.data');
  const catalogFilePath = path.join(catalogDataDir, 'public-catalog.json');
  let cachedPublicCatalog: Record<string, unknown> | null = null;

  try {
    if (fs.existsSync(catalogFilePath)) {
      cachedPublicCatalog = JSON.parse(fs.readFileSync(catalogFilePath, 'utf-8'));
    }
  } catch {
    cachedPublicCatalog = null;
  }

  app.get('/api/public-catalog', (_req, res) => {
    res.json({ catalog: cachedPublicCatalog });
  });

  app.post('/api/public-catalog/publish', (req, res) => {
    try {
      const body = req.body as {
        storeName?: string;
        storePhone?: string;
        storeAddress?: string;
        googleSiteUrl?: string;
        headline?: string;
        introText?: string;
        showPrices?: boolean;
        items?: Array<{
          id?: string;
          category?: string;
          model?: string;
          description?: string;
          photos?: string[];
          intendedPrice?: number;
          warrantyMonths?: number;
          condition?: string;
          quantity?: number;
        }>;
      };

      const rawItems = Array.isArray(body.items) ? body.items.slice(0, 500) : [];
      const sanitizedItems = rawItems.map((it, idx) => ({
        id: String(it.id || `item_${idx}`).slice(0, 80),
        category: String(it.category || 'Điện máy').slice(0, 80),
        model: String(it.model || 'Sản phẩm').slice(0, 200),
        description: String(it.description || '').slice(0, 1500),
        photos: Array.isArray(it.photos)
          ? it.photos
              .filter((p) => typeof p === 'string' && p.length > 0)
              .slice(0, 3)
          : [],
        intendedPrice: Number.isFinite(Number(it.intendedPrice)) ? Math.max(0, Number(it.intendedPrice)) : 0,
        warrantyMonths: Number.isFinite(Number(it.warrantyMonths)) ? Math.max(0, Number(it.warrantyMonths)) : 0,
        condition:
          it.condition === 'trung_bay' || it.condition === 'cu' || it.condition === 'moi'
            ? it.condition
            : 'moi',
        quantity: Number.isFinite(Number(it.quantity)) ? Math.max(0, Number(it.quantity)) : 0,
      }));

      const payload = {
        updatedAt: new Date().toISOString(),
        storeName: String(body.storeName || 'Điện máy siêu rẽ').slice(0, 120),
        storePhone: String(body.storePhone || '09.33333.253 - 09.33333.493').slice(0, 100),
        storeAddress: String(body.storeAddress || '334 Phú Định P.Phú Định HCM').slice(0, 200),
        googleSiteUrl: typeof body.googleSiteUrl === 'string' ? body.googleSiteUrl.trim().slice(0, 300) : '',
        headline: String(body.headline || 'Sản Phẩm Điện Máy Chính Hãng').slice(0, 200),
        introText: String(body.introText || '').slice(0, 600),
        showPrices: body.showPrices !== false,
        items: sanitizedItems,
      };

      if (!fs.existsSync(catalogDataDir)) {
        fs.mkdirSync(catalogDataDir, { recursive: true });
      }
      fs.writeFileSync(catalogFilePath, JSON.stringify(payload), 'utf-8');
      cachedPublicCatalog = payload;

      return res.json({ ok: true, updatedAt: payload.updatedAt, itemCount: sanitizedItems.length });
    } catch (err) {
      console.error('Publish public catalog error:', err);
      return res.status(500).json({ error: 'Không thể xuất bản danh mục sản phẩm lên web.' });
    }
  });

  // App Activation & Commercial License Key Management (Dienmaypro_ai)
  type ServerLicensePlanId = 'trial_7d' | '1_month' | '1_year' | 'lifetime';
  type ServerLicenseScope =
    | 'all'
    | 'import'
    | 'sale'
    | 'inventory'
    | 'social'
    | 'quotes'
    | 'revenue'
    | 'google';

  interface ServerDeviceActivationInfo {
    deviceId: string;
    deviceLabel?: string;
    activatedAt: string;
    expiresAt: string | null;
  }

  interface ServerIssuedLicenseRecord {
    id: string;
    key: string;
    holderName: string;
    holderPhone?: string;
    planId: ServerLicensePlanId;
    planLabel: string;
    durationDays: number | null;
    maxDevices?: number;
    deviceActivations?: Record<string, ServerDeviceActivationInfo>;
    allowedFeatures: ServerLicenseScope[];
    status: 'unused' | 'active' | 'revoked' | 'expired';
    createdAt: string;
    activatedAt?: string;
    expiresAt?: string | null;
    note?: string;
  }

  interface ServerLicenseStore {
    signingSecret: string;
    adminKeySalt?: string;
    adminKeyHash?: string;
    defaultTrialSeeded?: boolean;
    issuedKeys: ServerIssuedLicenseRecord[];
  }

  const DEFAULT_ADMIN_SALT = 'dmpro_admin_salt_v1_2026';
  const DEFAULT_ADMIN_HASH =
    '07c28b307ad6733db92a00254c5df7ddfd94274799f770976fc633a2c87b02b4ae6d06f704e398182b94b478466cddbc3a4e5e9d17e7a2765c1a78e9c2803d90';
  const VALID_LICENSE_SCOPES = new Set<ServerLicenseScope>([
    'all',
    'import',
    'sale',
    'inventory',
    'social',
    'quotes',
    'revenue',
    'google',
  ]);
  const PLAN_META: Record<ServerLicensePlanId, { label: string; prefix: string; days: number | null }> = {
    trial_7d: { label: 'Dùng thử 7 ngày', prefix: 'TRIAL7', days: 7 },
    '1_month': { label: 'Gói 1 Tháng', prefix: 'M01', days: 30 },
    '1_year': { label: 'Gói 1 Năm', prefix: 'Y01', days: 365 },
    lifetime: { label: 'Bản Quyền Vĩnh Viễn', prefix: 'PRO', days: null },
  };

  const licenseFilePath = path.resolve(catalogDataDir, 'license-store.json');
  if (!licenseFilePath.startsWith(catalogDataDir + path.sep)) {
    throw new Error('Invalid license store path.');
  }

  const ensureDefaultTrialKeySeeded = (store: ServerLicenseStore): ServerLicenseStore => {
    const hasSeededFlag = Boolean(store.defaultTrialSeeded);
    const existing = store.issuedKeys.find((k) => k.key.toUpperCase() === '09101990');
    if (!hasSeededFlag && !existing) {
      store.issuedKeys.unshift({
        id: 'lic_trial_09101990',
        key: '09101990',
        holderName: 'Khách dùng thử 7 ngày',
        planId: 'trial_7d',
        planLabel: 'Dùng thử 7 ngày',
        durationDays: 7,
        maxDevices: 9999,
        deviceActivations: {},
        allowedFeatures: ['all'],
        status: 'unused',
        createdAt: new Date().toISOString(),
        expiresAt: null,
        note: 'Key dùng thử 7 ngày (09101990)',
      });
      store.defaultTrialSeeded = true;
      writeLicenseStore(store);
    } else if (existing && !existing.maxDevices) {
      existing.maxDevices = 9999;
      store.defaultTrialSeeded = true;
      writeLicenseStore(store);
    } else if (!hasSeededFlag && existing) {
      store.defaultTrialSeeded = true;
      writeLicenseStore(store);
    }
    return store;
  };

  const readLicenseStore = (): ServerLicenseStore => {
    try {
      if (fs.existsSync(licenseFilePath)) {
        const raw = JSON.parse(fs.readFileSync(licenseFilePath, 'utf-8')) as Partial<ServerLicenseStore>;
        return ensureDefaultTrialKeySeeded({
          signingSecret:
            typeof raw.signingSecret === 'string' && raw.signingSecret.length >= 32
              ? raw.signingSecret
              : crypto.randomBytes(32).toString('hex'),
          adminKeySalt: typeof raw.adminKeySalt === 'string' ? raw.adminKeySalt : undefined,
          adminKeyHash: typeof raw.adminKeyHash === 'string' ? raw.adminKeyHash : undefined,
          defaultTrialSeeded: Boolean(raw.defaultTrialSeeded),
          issuedKeys: Array.isArray(raw.issuedKeys) ? raw.issuedKeys : [],
        });
      }
    } catch {
      // fall through to fresh store
    }
    const fresh: ServerLicenseStore = {
      signingSecret: crypto.randomBytes(32).toString('hex'),
      defaultTrialSeeded: false,
      issuedKeys: [],
    };
    if (!fs.existsSync(catalogDataDir)) {
      fs.mkdirSync(catalogDataDir, { recursive: true });
    }
    fs.writeFileSync(licenseFilePath, JSON.stringify(fresh, null, 2), 'utf-8');
    return ensureDefaultTrialKeySeeded(fresh);
  };

  const writeLicenseStore = (store: ServerLicenseStore) => {
    if (!fs.existsSync(catalogDataDir)) {
      fs.mkdirSync(catalogDataDir, { recursive: true });
    }
    fs.writeFileSync(licenseFilePath, JSON.stringify(store, null, 2), 'utf-8');
  };

  let licenseStore = readLicenseStore();
  const adminSessions = new Map<string, number>();
  const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

  const getSigningSecret = (): string => {
    const envSecret = (process.env.LICENSE_SIGNING_SECRET || '').trim();
    return envSecret || licenseStore.signingSecret;
  };

  const signLicenseReceipt = (
    keyId: string,
    role: 'admin' | 'customer',
    expiresAt: string | null,
    deviceId?: string
  ): string => {
    return crypto
      .createHmac('sha256', getSigningSecret())
      .update(`${keyId}:${role}:${expiresAt || 'never'}:${deviceId || 'any'}`)
      .digest('hex')
      .slice(0, 32);
  };

  const maskLicenseKey = (raw: string): string => {
    const clean = raw.trim();
    if (clean.length <= 4) return '****';
    if (clean.includes('-')) {
      const parts = clean.split('-');
      if (parts.length >= 3) {
        return `${parts[0]}-****-${parts[parts.length - 1]}`;
      }
    }
    return `****${clean.slice(-4)}`;
  };

  const verifyAdminKeyMatch = (candidate: string): boolean => {
    const clean = candidate.trim();
    if (!clean) return false;
    const envAdminKey = (process.env.ADMIN_LICENSE_KEY || '').trim();
    if (envAdminKey) {
      const a = crypto.createHash('sha256').update(clean).digest();
      const b = crypto.createHash('sha256').update(envAdminKey).digest();
      return crypto.timingSafeEqual(a, b);
    }
    if (licenseStore.adminKeySalt && licenseStore.adminKeyHash) {
      const derived = crypto.scryptSync(clean, licenseStore.adminKeySalt, 64);
      const stored = Buffer.from(licenseStore.adminKeyHash, 'hex');
      if (derived.length === stored.length && crypto.timingSafeEqual(derived, stored)) {
        return true;
      }
      return false;
    }
    const derivedDefault = crypto.scryptSync(clean, DEFAULT_ADMIN_SALT, 64);
    const storedDefault = Buffer.from(DEFAULT_ADMIN_HASH, 'hex');
    return derivedDefault.length === storedDefault.length && crypto.timingSafeEqual(derivedDefault, storedDefault);
  };

  const createAdminSessionToken = (): string => {
    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL_MS);
    return token;
  };

  const requireAdminSession = (req: express.Request): boolean => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+([a-f0-9]{32,128})$/i);
    if (!match) return false;
    const token = match[1];
    const exp = adminSessions.get(token);
    if (!exp) return false;
    if (Date.now() > exp) {
      adminSessions.delete(token);
      return false;
    }
    return true;
  };

  const generateCustomerLicenseKey = (planId: ServerLicensePlanId): string => {
    const prefix = PLAN_META[planId].prefix;
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const randSegment = (len: number) => {
      const bytes = crypto.randomBytes(len);
      let out = '';
      for (let i = 0; i < len; i++) {
        out += alphabet[bytes[i] % alphabet.length];
      }
      return out;
    };
    const core = `DMP-${prefix}-${randSegment(4)}-${randSegment(4)}`;
    const sig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(core)
      .digest('hex')
      .toUpperCase()
      .slice(0, 4);
    return `${core}-${sig}`;
  };

  const sanitizeDeviceId = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    const clean = raw.trim().toUpperCase();
    return /^[A-Z0-9-]{6,48}$/.test(clean) ? clean : '';
  };

  app.post('/api/license/activate', (req, res) => {
    const rawKey = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    const deviceId = sanitizeDeviceId(req.body?.deviceId) || 'DEFAULT-DEVICE';
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.trim().slice(0, 60) : '';

    if (!rawKey || rawKey.length > 120) {
      return res.status(400).json({ error: 'Vui lòng nhập mã Key kích hoạt hợp lệ.' });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // 1. Check Admin key
    if (verifyAdminKeyMatch(rawKey)) {
      const adminToken = createAdminSessionToken();
      const signature = signLicenseReceipt('admin', 'admin', null, deviceId);
      return res.json({
        ok: true,
        adminToken,
        license: {
          activated: true,
          role: 'admin',
          planId: 'admin',
          planLabel: 'Admin Toàn Quyền (Bán App)',
          keyMask: maskLicenseKey(rawKey),
          keyId: 'admin',
          holderName: 'Quản trị viên (Admin)',
          deviceId,
          activatedAt: nowIso,
          expiresAt: null,
          allowedFeatures: ['all'],
          signature,
        },
      });
    }

    // 2. Check Customer / Trial issued key
    const normalizedInput = rawKey.toUpperCase();
    const idx = licenseStore.issuedKeys.findIndex((item) => item.key.toUpperCase() === normalizedInput);
    if (idx === -1) {
      return res.status(401).json({
        errorCode: 'INVALID_KEY',
        error: 'Mã Key kích hoạt không đúng hoặc chưa được cấp. Vui lòng liên hệ Admin để nhận Key.',
      });
    }

    const record = licenseStore.issuedKeys[idx];
    if (record.status === 'revoked') {
      return res.status(403).json({
        errorCode: 'LICENSE_REVOKED',
        error: 'Mã Key này đã bị Admin tạm khóa hoặc thu hồi. Vui lòng liên hệ Admin để được hỗ trợ.',
      });
    }

    const isSharedTrialKey = record.id === 'lic_trial_09101990' || (record.maxDevices ?? 1) > 100;
    const expiredMessage =
      record.planId === 'trial_7d'
        ? 'Key dùng thử 7 ngày đã hết hạn sử dụng. Vui lòng liên hệ mua Key Full để tiếp tục vào hệ thống!'
        : 'Mã Key bản quyền đã hết hạn sử dụng. Vui lòng liên hệ Admin để gia hạn hoặc mua Key Full!';
    const expiredCode = record.planId === 'trial_7d' ? 'TRIAL_EXPIRED' : 'LICENSE_EXPIRED';

    if (record.status === 'expired' || (record.expiresAt && new Date(record.expiresAt).getTime() < nowMs)) {
      record.status = 'expired';
      writeLicenseStore(licenseStore);
      return res.status(403).json({
        errorCode: expiredCode,
        error: expiredMessage,
      });
    }

    if (!record.deviceActivations || typeof record.deviceActivations !== 'object') {
      record.deviceActivations = {};
    }

    const existingDevice = record.deviceActivations[deviceId];
    const maxDevices = record.maxDevices ?? (record.planId === 'trial_7d' ? 9999 : 1);

    if (existingDevice) {
      if (existingDevice.expiresAt && new Date(existingDevice.expiresAt).getTime() < nowMs) {
        return res.status(403).json({
          errorCode: expiredCode,
          error: expiredMessage,
        });
      }
      if (deviceLabel && existingDevice.deviceLabel !== deviceLabel) {
        existingDevice.deviceLabel = deviceLabel;
        writeLicenseStore(licenseStore);
      }
    } else {
      const boundDevicesCount = Object.keys(record.deviceActivations).length;
      if (boundDevicesCount >= maxDevices) {
        return res.status(403).json({
          errorCode: 'DEVICE_LIMIT_REACHED',
          error: `Mã Key này đã kích hoạt đủ ${maxDevices} thiết bị cho phép. Vui lòng liên hệ Admin để gỡ thiết bị cũ hoặc mua Key mới.`,
        });
      }

      let deviceExpiresAt: string | null = null;
      if (isSharedTrialKey) {
        deviceExpiresAt =
          record.durationDays && record.durationDays > 0
            ? new Date(nowMs + record.durationDays * 86400000).toISOString()
            : null;
        if (!record.activatedAt) {
          record.activatedAt = nowIso;
        }
        record.status = 'active';
      } else {
        if (record.status === 'unused' || !record.activatedAt) {
          record.activatedAt = nowIso;
          if (record.durationDays && record.durationDays > 0) {
            record.expiresAt = new Date(nowMs + record.durationDays * 86400000).toISOString();
          } else {
            record.expiresAt = null;
          }
          record.status = 'active';
        }
        deviceExpiresAt = record.expiresAt ?? null;
      }

      record.deviceActivations[deviceId] = {
        deviceId,
        deviceLabel: deviceLabel || undefined,
        activatedAt: nowIso,
        expiresAt: deviceExpiresAt,
      };
      writeLicenseStore(licenseStore);
    }

    const effectiveExpiresAt = isSharedTrialKey
      ? record.deviceActivations[deviceId]?.expiresAt ?? null
      : record.expiresAt ?? null;
    const signature = signLicenseReceipt(record.id, 'customer', effectiveExpiresAt, deviceId);

    return res.json({
      ok: true,
      license: {
        activated: true,
        role: 'customer',
        planId: record.planId,
        planLabel: record.planLabel,
        keyMask: maskLicenseKey(record.key),
        keyId: record.id,
        holderName: record.holderName,
        deviceId,
        activatedAt: record.deviceActivations[deviceId]?.activatedAt || record.activatedAt || nowIso,
        expiresAt: effectiveExpiresAt,
        allowedFeatures: record.allowedFeatures.length > 0 ? record.allowedFeatures : ['all'],
        signature,
      },
    });
  });

  app.post('/api/license/verify', (req, res) => {
    const keyId = typeof req.body?.keyId === 'string' ? req.body.keyId.trim() : '';
    const signature = typeof req.body?.signature === 'string' ? req.body.signature.trim() : '';
    const deviceId = sanitizeDeviceId(req.body?.deviceId) || 'DEFAULT-DEVICE';

    if (!keyId) {
      return res.json({ valid: false, errorCode: 'MISSING_KEY', reason: 'Thiếu thông tin bản quyền.' });
    }

    if (keyId === 'admin') {
      const expectedWithDevice = signLicenseReceipt('admin', 'admin', null, deviceId);
      const expectedLegacy = signLicenseReceipt('admin', 'admin', null);
      if (signature && (signature === expectedWithDevice || signature === expectedLegacy)) {
        return res.json({ valid: true, role: 'admin' });
      }
      if (requireAdminSession(req)) {
        return res.json({ valid: true, role: 'admin' });
      }
      return res.json({ valid: false, reason: 'Phiên bản quyền Admin cần xác thực lại Key.' });
    }

    const record = licenseStore.issuedKeys.find((k) => k.id === keyId);
    if (!record) {
      return res.json({
        valid: false,
        errorCode: 'INVALID_KEY',
        reason: 'Mã Key không còn tồn tại trên hệ thống. Vui lòng liên hệ mua Key mới.',
      });
    }
    if (record.status === 'revoked') {
      return res.json({
        valid: false,
        errorCode: 'LICENSE_REVOKED',
        reason: 'Mã Key này đã bị Admin thu hồi / khóa. Vui lòng liên hệ Admin.',
      });
    }

    const nowMs = Date.now();
    const isSharedTrialKey = record.id === 'lic_trial_09101990' || (record.maxDevices ?? 1) > 100;
    const expiredMessage =
      record.planId === 'trial_7d'
        ? 'Key dùng thử 7 ngày đã hết hạn sử dụng. Vui lòng liên hệ mua Key Full để tiếp tục vào hệ thống!'
        : 'Key bản quyền đã hết hạn sử dụng. Vui lòng liên hệ gia hạn hoặc mua Key Full!';
    const expiredCode = record.planId === 'trial_7d' ? 'TRIAL_EXPIRED' : 'LICENSE_EXPIRED';

    if (record.status === 'expired' || (record.expiresAt && new Date(record.expiresAt).getTime() < nowMs)) {
      record.status = 'expired';
      writeLicenseStore(licenseStore);
      return res.json({
        valid: false,
        expired: true,
        errorCode: expiredCode,
        reason: expiredMessage,
      });
    }

    if (record.status === 'unused') {
      return res.json({
        valid: false,
        errorCode: 'KEY_RESET',
        reason: 'Mã Key này vừa được đặt lại bởi Admin. Vui lòng nhập lại Key để kích hoạt.',
      });
    }

    const deviceEntry = record.deviceActivations?.[deviceId];
    if (!deviceEntry) {
      if (isSharedTrialKey) {
        const nextDeviceExp =
          record.expiresAt ??
          (record.durationDays && record.durationDays > 0
            ? new Date(nowMs + record.durationDays * 86400000).toISOString()
            : null);
        if (!record.deviceActivations) record.deviceActivations = {};
        record.deviceActivations[deviceId] = {
          deviceId,
          activatedAt: record.activatedAt || new Date(nowMs).toISOString(),
          expiresAt: nextDeviceExp,
        };
        writeLicenseStore(licenseStore);
      } else if (record.deviceActivations && Object.keys(record.deviceActivations).length > 0) {
        return res.json({
          valid: false,
          errorCode: 'DEVICE_UNLINKED',
          reason: 'Thiết bị này đã được gỡ liên kết khỏi mã Key. Vui lòng nhập lại Key kích hoạt.',
        });
      }
    }

    const activeDeviceEntry = record.deviceActivations?.[deviceId];
    if (activeDeviceEntry?.expiresAt && new Date(activeDeviceEntry.expiresAt).getTime() < nowMs) {
      return res.json({
        valid: false,
        expired: true,
        errorCode: expiredCode,
        reason: expiredMessage,
      });
    }

    const expiresAt = isSharedTrialKey
      ? activeDeviceEntry?.expiresAt ?? record.expiresAt ?? null
      : record.expiresAt ?? null;
    const nextSig = signLicenseReceipt(record.id, 'customer', expiresAt, deviceId);
    return res.json({
      valid: true,
      license: {
        activated: true,
        role: 'customer',
        planId: record.planId,
        planLabel: record.planLabel,
        keyMask: maskLicenseKey(record.key),
        keyId: record.id,
        holderName: record.holderName,
        deviceId,
        activatedAt: activeDeviceEntry?.activatedAt || record.activatedAt || record.createdAt,
        expiresAt,
        allowedFeatures: record.allowedFeatures.length > 0 ? record.allowedFeatures : ['all'],
        signature: nextSig,
      },
    });
  });

  app.post('/api/license/admin/login', (req, res) => {
    const rawKey = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    if (!verifyAdminKeyMatch(rawKey)) {
      return res.status(401).json({ error: 'Key Admin không chính xác.' });
    }
    const adminToken = createAdminSessionToken();
    return res.json({ ok: true, adminToken });
  });

  app.get('/api/license/admin/keys', (req, res) => {
    if (!requireAdminSession(req)) {
      return res.status(401).json({ error: 'Vui lòng nhập Key Admin để quản lý danh sách Key bán App.' });
    }
    let changed = false;
    const now = Date.now();
    for (const k of licenseStore.issuedKeys) {
      if (k.status === 'active' && k.expiresAt && new Date(k.expiresAt).getTime() < now) {
        k.status = 'expired';
        changed = true;
      }
    }
    if (changed) writeLicenseStore(licenseStore);

    return res.json({
      keys: licenseStore.issuedKeys,
      hasEnvAdminKey: Boolean((process.env.ADMIN_LICENSE_KEY || '').trim()),
      usingCustomAdminKey: Boolean(licenseStore.adminKeyHash),
    });
  });

  app.post('/api/license/admin/keys', (req, res) => {
    if (!requireAdminSession(req)) {
      return res.status(401).json({ error: 'Cần xác thực Key Admin để tạo Key bán App.' });
    }
    const holderName =
      typeof req.body?.holderName === 'string' ? req.body.holderName.trim().slice(0, 100) : '';
    const holderPhone =
      typeof req.body?.holderPhone === 'string' ? req.body.holderPhone.trim().slice(0, 30) : '';
    const planId = req.body?.planId as ServerLicensePlanId;
    const customDays =
      typeof req.body?.customDays === 'number' && Number.isFinite(req.body.customDays)
        ? Math.min(Math.max(Math.floor(req.body.customDays), 1), 3650)
        : undefined;
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : '';
    const customKeyRaw =
      typeof req.body?.customKey === 'string' ? req.body.customKey.trim().toUpperCase() : '';
    const maxDevicesRaw =
      typeof req.body?.maxDevices === 'number' && Number.isFinite(req.body.maxDevices)
        ? Math.min(Math.max(Math.floor(req.body.maxDevices), 1), 9999)
        : undefined;
    const rawFeatures = Array.isArray(req.body?.allowedFeatures) ? req.body.allowedFeatures : ['all'];

    if (!holderName) {
      return res.status(400).json({ error: 'Vui lòng nhập tên khách hàng hoặc tên cửa hàng mua App.' });
    }
    if (!planId || !PLAN_META[planId]) {
      return res.status(400).json({ error: 'Gói bản quyền không hợp lệ.' });
    }

    const allowedFeatures = rawFeatures.filter(
      (s: unknown): s is ServerLicenseScope => typeof s === 'string' && VALID_LICENSE_SCOPES.has(s as ServerLicenseScope)
    );
    const finalFeatures: ServerLicenseScope[] = allowedFeatures.length > 0 ? allowedFeatures : ['all'];

    const meta = PLAN_META[planId];
    const durationDays = customDays ?? meta.days;
    const planLabel = customDays ? `Gói tùy chỉnh ${customDays} ngày` : meta.label;
    const maxDevices = maxDevicesRaw ?? 1;

    let generatedKey: string;
    if (customKeyRaw) {
      if (!/^[A-Z0-9_-]{4,64}$/.test(customKeyRaw)) {
        return res.status(400).json({
          error: 'Mã Key tự đặt phải dài 4–64 ký tự (chỉ gồm chữ không dấu, số, - hoặc _).',
        });
      }
      if (verifyAdminKeyMatch(customKeyRaw)) {
        return res.status(400).json({
          error: 'Không thể đặt Key khách hàng trùng với Key Admin.',
        });
      }
      if (licenseStore.issuedKeys.some((k) => k.key.toUpperCase() === customKeyRaw)) {
        return res.status(409).json({
          error: `Mã Key "${customKeyRaw}" đã tồn tại. Vui lòng chọn mã khác.`,
        });
      }
      generatedKey = customKeyRaw;
    } else {
      generatedKey = generateCustomerLicenseKey(planId);
      while (licenseStore.issuedKeys.some((k) => k.key === generatedKey)) {
        generatedKey = generateCustomerLicenseKey(planId);
      }
    }

    const record: ServerIssuedLicenseRecord = {
      id: `lic_${crypto.randomBytes(6).toString('hex')}`,
      key: generatedKey,
      holderName,
      holderPhone: holderPhone || undefined,
      planId,
      planLabel,
      durationDays,
      maxDevices,
      deviceActivations: {},
      allowedFeatures: finalFeatures,
      status: 'unused',
      createdAt: new Date().toISOString(),
      expiresAt: null,
      note: note || undefined,
    };

    licenseStore.issuedKeys.unshift(record);
    writeLicenseStore(licenseStore);
    return res.status(201).json({ keyRecord: record });
  });

  app.patch('/api/license/admin/keys/:id', (req, res) => {
    if (!requireAdminSession(req)) {
      return res.status(401).json({ error: 'Cần xác thực Key Admin.' });
    }
    const id = req.params.id;
    const record = licenseStore.issuedKeys.find((k) => k.id === id);
    if (!record) {
      return res.status(404).json({ error: 'Không tìm thấy mã Key.' });
    }

    const action = req.body?.action as string;
    if (action === 'revoke') {
      record.status = 'revoked';
    } else if (action === 'restore') {
      const expired = Boolean(record.expiresAt && new Date(record.expiresAt).getTime() < Date.now());
      record.status = expired ? 'expired' : record.activatedAt ? 'active' : 'unused';
    } else if (action === 'expire_now') {
      const pastIso = new Date(Date.now() - 60000).toISOString();
      record.status = 'expired';
      record.expiresAt = pastIso;
      if (record.deviceActivations) {
        for (const dKey of Object.keys(record.deviceActivations)) {
          record.deviceActivations[dKey].expiresAt = pastIso;
        }
      }
    } else if (action === 'reset_devices') {
      record.deviceActivations = {};
      if (record.status === 'expired' || record.status === 'active') {
        record.status = 'unused';
        record.activatedAt = undefined;
        record.expiresAt = null;
      }
    } else if (action === 'extend') {
      const addDays =
        typeof req.body?.days === 'number' && Number.isFinite(req.body.days)
          ? Math.min(Math.max(Math.floor(req.body.days), 1), 3650)
          : 30;
      const baseTime =
        record.expiresAt && new Date(record.expiresAt).getTime() > Date.now()
          ? new Date(record.expiresAt).getTime()
          : Date.now();
      const nextExp = new Date(baseTime + addDays * 86400000).toISOString();
      record.expiresAt = nextExp;
      if (record.deviceActivations) {
        for (const dKey of Object.keys(record.deviceActivations)) {
          const devBase =
            record.deviceActivations[dKey].expiresAt &&
            new Date(record.deviceActivations[dKey].expiresAt!).getTime() > Date.now()
              ? new Date(record.deviceActivations[dKey].expiresAt!).getTime()
              : Date.now();
          record.deviceActivations[dKey].expiresAt = new Date(devBase + addDays * 86400000).toISOString();
        }
      }
      if (record.status === 'expired') {
        record.status = record.activatedAt ? 'active' : 'unused';
      }
    } else if (action === 'updateFeatures') {
      const rawFeatures = Array.isArray(req.body?.allowedFeatures) ? req.body.allowedFeatures : [];
      const nextFeatures = rawFeatures.filter(
        (s: unknown): s is ServerLicenseScope => typeof s === 'string' && VALID_LICENSE_SCOPES.has(s as ServerLicenseScope)
      );
      if (nextFeatures.length > 0) {
        record.allowedFeatures = nextFeatures;
      }
      if (typeof req.body?.note === 'string') {
        record.note = req.body.note.trim().slice(0, 200) || undefined;
      }
    } else {
      return res.status(400).json({ error: 'Hành động cập nhật không hợp lệ.' });
    }

    writeLicenseStore(licenseStore);
    return res.json({ keyRecord: record });
  });

  app.delete('/api/license/admin/keys/:id', (req, res) => {
    if (!requireAdminSession(req)) {
      return res.status(401).json({ error: 'Cần xác thực Key Admin.' });
    }
    const before = licenseStore.issuedKeys.length;
    licenseStore.issuedKeys = licenseStore.issuedKeys.filter((k) => k.id !== req.params.id);
    if (licenseStore.issuedKeys.length === before) {
      return res.status(404).json({ error: 'Không tìm thấy mã Key.' });
    }
    writeLicenseStore(licenseStore);
    return res.json({ ok: true });
  });

  app.post('/api/license/admin/change-key', (req, res) => {
    if (!requireAdminSession(req)) {
      return res.status(401).json({ error: 'Cần xác thực Key Admin.' });
    }
    if ((process.env.ADMIN_LICENSE_KEY || '').trim()) {
      return res.status(400).json({
        error: 'Hệ thống đang dùng biến môi trường ADMIN_LICENSE_KEY. Hãy đổi trực tiếp trong phần Secrets.',
      });
    }
    if (req.body?.resetToDefault === true) {
      delete licenseStore.adminKeySalt;
      delete licenseStore.adminKeyHash;
      writeLicenseStore(licenseStore);
      return res.json({ ok: true, usingCustomAdminKey: false });
    }
    const newKey = typeof req.body?.newKey === 'string' ? req.body.newKey.trim() : '';
    if (newKey.length < 6 || newKey.length > 64) {
      return res.status(400).json({ error: 'Key Admin mới phải từ 6 đến 64 ký tự.' });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(newKey, salt, 64).toString('hex');
    licenseStore.adminKeySalt = salt;
    licenseStore.adminKeyHash = hash;
    writeLicenseStore(licenseStore);
    return res.json({ ok: true, usingCustomAdminKey: true });
  });

  // ---------------------------------------------------------------------------
  // APK Release Hosting & Customer Distribution Endpoints
  // ---------------------------------------------------------------------------
  interface ServerApkMeta {
    source: 'uploaded' | 'external' | 'none';
    fileName?: string;
    version?: string;
    notes?: string;
    sizeBytes?: number;
    uploadedAt?: string;
    externalUrl?: string;
    publicAppUrl?: string;
  }

  const apkMetaPath = path.resolve(catalogDataDir, 'apk-meta.json');
  const apkBinaryPath = path.resolve(catalogDataDir, 'app-release.apk');
  const apkTempPath = path.resolve(catalogDataDir, 'app-release.apk.tmp');
  if (
    !apkMetaPath.startsWith(catalogDataDir + path.sep) ||
    !apkBinaryPath.startsWith(catalogDataDir + path.sep) ||
    !apkTempPath.startsWith(catalogDataDir + path.sep)
  ) {
    throw new Error('Invalid APK storage path.');
  }

  const sanitizeApkFileName = (raw: unknown): string => {
    const base = typeof raw === 'string' ? path.basename(raw.trim()) : '';
    const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
    if (!cleaned || cleaned.length < 5) return 'DienMayPro.apk';
    return cleaned.toLowerCase().endsWith('.apk') ? cleaned.slice(0, 80) : `${cleaned.slice(0, 75)}.apk`;
  };

  const validateSafeHttpUrl = (raw: unknown): { ok: true; url: string } | { ok: false; error: string } => {
    if (typeof raw !== 'string') {
      return { ok: false, error: 'Đường dẫn URL không hợp lệ.' };
    }
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 500) {
      return { ok: false, error: 'URL phải từ 1 đến 500 ký tự.' };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, error: 'Chỉ hỗ trợ đường dẫn http:// hoặc https://.' };
      }
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host === '0.0.0.0' ||
        host === '169.254.169.254' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
      ) {
        return { ok: false, error: 'Không chấp nhận địa chỉ mạng nội bộ hoặc localhost.' };
      }
      return { ok: true, url: parsed.toString() };
    } catch {
      return { ok: false, error: 'Định dạng URL không đúng chuẩn.' };
    }
  };

  const readApkMeta = (): ServerApkMeta => {
    try {
      if (fs.existsSync(apkMetaPath)) {
        const parsed = JSON.parse(fs.readFileSync(apkMetaPath, 'utf-8')) as Partial<ServerApkMeta>;
        return {
          source:
            parsed.source === 'uploaded' || parsed.source === 'external' ? parsed.source : 'none',
          fileName: typeof parsed.fileName === 'string' ? parsed.fileName : undefined,
          version: typeof parsed.version === 'string' ? parsed.version : undefined,
          notes: typeof parsed.notes === 'string' ? parsed.notes : undefined,
          sizeBytes: typeof parsed.sizeBytes === 'number' ? parsed.sizeBytes : undefined,
          uploadedAt: typeof parsed.uploadedAt === 'string' ? parsed.uploadedAt : undefined,
          externalUrl: typeof parsed.externalUrl === 'string' ? parsed.externalUrl : undefined,
          publicAppUrl: typeof parsed.publicAppUrl === 'string' ? parsed.publicAppUrl : undefined,
        };
      }
    } catch {
      // ignore corrupted meta
    }
    return { source: 'none' };
  };

  const writeApkMeta = (meta: ServerApkMeta) => {
    if (!fs.existsSync(catalogDataDir)) {
      fs.mkdirSync(catalogDataDir, { recursive: true });
    }
    fs.writeFileSync(apkMetaPath, JSON.stringify(meta, null, 2), 'utf-8');
  };

  app.get('/api/app/apk-info', (_req, res) => {
    const meta = readApkMeta();
    const envAppUrl = (process.env.APP_URL || '').trim();
    const publicAppUrl =
      meta.publicAppUrl || (envAppUrl && envAppUrl !== 'MY_APP_URL' ? envAppUrl.replace(/\/+$/, '') : undefined);

    if (meta.source === 'uploaded' && fs.existsSync(apkBinaryPath)) {
      const stat = fs.statSync(apkBinaryPath);
      return res.json({
        available: true,
        source: 'uploaded',
        fileName: meta.fileName || 'DienMayPro.apk',
        version: meta.version || 'v4.5',
        notes: meta.notes,
        sizeBytes: stat.size,
        uploadedAt: meta.uploadedAt,
        downloadUrl: '/download/app.apk',
        publicAppUrl,
      });
    }

    if (meta.source === 'external' && meta.externalUrl) {
      return res.json({
        available: true,
        source: 'external',
        fileName: meta.fileName || 'DienMayPro.apk',
        version: meta.version || 'v4.5',
        notes: meta.notes,
        uploadedAt: meta.uploadedAt,
        downloadUrl: meta.externalUrl,
        externalUrl: meta.externalUrl,
        publicAppUrl,
      });
    }

    return res.json({
      available: false,
      source: 'none',
      publicAppUrl,
    });
  });

  app.get('/download/app.apk', (_req, res) => {
    const meta = readApkMeta();
    if (meta.source !== 'uploaded' || !fs.existsSync(apkBinaryPath)) {
      return res.status(404).json({
        error: 'Chưa có file .apk được Admin tải lên máy chủ.',
      });
    }
    const safeName = sanitizeApkFileName(meta.fileName || 'DienMayPro.apk');
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(apkBinaryPath);
  });

  app.post('/api/license/admin/apk', (req, res) => {
    if (!requireAdminSession(req)) {
      return res.status(401).json({ error: 'Cần xác thực Key Admin trước khi tải lên file .APK.' });
    }
    const MAX_APK_BYTES = 150 * 1024 * 1024;
    const rawFilenameHeader = req.headers['x-apk-filename'];
    const rawVersionHeader = req.headers['x-apk-version'];
    const rawNotesHeader = req.headers['x-apk-notes'];
    const decodeHeader = (val: unknown): string => {
      if (typeof val !== 'string') return '';
      try {
        return decodeURIComponent(val).trim();
      } catch {
        return val.trim();
      }
    };

    const fileName = sanitizeApkFileName(decodeHeader(rawFilenameHeader));
    const version = decodeHeader(rawVersionHeader).slice(0, 32) || 'v4.5';
    const notes = decodeHeader(rawNotesHeader).slice(0, 200) || undefined;

    if (!fs.existsSync(catalogDataDir)) {
      fs.mkdirSync(catalogDataDir, { recursive: true });
    }

    const writeStream = fs.createWriteStream(apkTempPath);
    let totalBytes = 0;
    let firstBytes = Buffer.alloc(0);
    let aborted = false;

    const cleanupTemp = () => {
      try {
        if (fs.existsSync(apkTempPath)) fs.unlinkSync(apkTempPath);
      } catch {
        // ignore cleanup error
      }
    };

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (firstBytes.length < 4) {
        const needed = 4 - firstBytes.length;
        firstBytes = Buffer.concat([firstBytes, chunk.subarray(0, needed)]);
      }
      if (totalBytes > MAX_APK_BYTES) {
        aborted = true;
        writeStream.destroy();
        cleanupTemp();
        if (!res.headersSent) {
          res.status(413).json({ error: 'File .apk vượt quá giới hạn tối đa 150MB.' });
        }
        req.destroy();
        return;
      }
      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => req.resume());
      }
    });

    req.on('error', () => {
      aborted = true;
      writeStream.destroy();
      cleanupTemp();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Lỗi khi truyền tải file .apk lên máy chủ.' });
      }
    });

    req.on('end', () => {
      if (aborted) return;
      writeStream.end(() => {
        // Verify APK/ZIP magic header PK\x03\x04
        const isZipSignature =
          firstBytes.length === 4 &&
          firstBytes[0] === 0x50 &&
          firstBytes[1] === 0x4b &&
          firstBytes[2] === 0x03 &&
          firstBytes[3] === 0x04;

        if (!isZipSignature || totalBytes < 1024) {
          cleanupTemp();
          if (!res.headersSent) {
            res.status(400).json({
              error: 'File không đúng định dạng .apk hợp lệ (chữ ký gói Android không khớp).',
            });
          }
          return;
        }

        try {
          fs.renameSync(apkTempPath, apkBinaryPath);
          const prev = readApkMeta();
          const nextMeta: ServerApkMeta = {
            source: 'uploaded',
            fileName,
            version,
            notes,
            sizeBytes: totalBytes,
            uploadedAt: new Date().toISOString(),
            publicAppUrl: prev.publicAppUrl,
          };
          writeApkMeta(nextMeta);
          return res.json({
            ok: true,
            apkInfo: {
              available: true,
              source: 'uploaded',
              fileName: nextMeta.fileName,
              version: nextMeta.version,
              notes: nextMeta.notes,
              sizeBytes: nextMeta.sizeBytes,
              uploadedAt: nextMeta.uploadedAt,
              downloadUrl: '/download/app.apk',
              publicAppUrl: nextMeta.publicAppUrl,
            },
          });
        } catch {
          cleanupTemp();
          return res.status(500).json({ error: 'Không lưu được file .apk vào bộ nhớ máy chủ.' });
        }
      });
    });
  });

  app.post('/api/license/admin/apk-link', (req, res) => {
    if (!requireAdminSession(req)) {
      return res.status(401).json({ error: 'Cần xác thực Key Admin.' });
    }
    const prev = readApkMeta();
    const rawExternal = typeof req.body?.externalUrl === 'string' ? req.body.externalUrl.trim() : '';
    const rawPublicAppUrl = typeof req.body?.publicAppUrl === 'string' ? req.body.publicAppUrl.trim() : '';
    const version = typeof req.body?.version === 'string' ? req.body.version.trim().slice(0, 32) : prev.version || 'v4.5';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 200) : undefined;
    const fileName = sanitizeApkFileName(req.body?.fileName || prev.fileName || 'DienMayPro.apk');

    let validatedPublicAppUrl = prev.publicAppUrl;
    if (rawPublicAppUrl) {
      const checkAppUrl = validateSafeHttpUrl(rawPublicAppUrl);
      if (!checkAppUrl.ok) {
        return res.status(400).json({ error: `Link App chia sẻ không hợp lệ: ${checkAppUrl.error}` });
      }
      validatedPublicAppUrl = checkAppUrl.url.replace(/\/+$/, '');
    }

    if (rawExternal) {
      const check = validateSafeHttpUrl(rawExternal);
      if (!check.ok) {
        return res.status(400).json({ error: check.error });
      }
      if (fs.existsSync(apkBinaryPath)) {
        try {
          fs.unlinkSync(apkBinaryPath);
        } catch {
          // ignore
        }
      }
      const nextMeta: ServerApkMeta = {
        source: 'external',
        fileName,
        version,
        notes,
        uploadedAt: new Date().toISOString(),
        externalUrl: check.url,
        publicAppUrl: validatedPublicAppUrl,
      };
      writeApkMeta(nextMeta);
      return res.json({
        ok: true,
        apkInfo: {
          available: true,
          source: 'external',
          fileName: nextMeta.fileName,
          version: nextMeta.version,
          notes: nextMeta.notes,
          uploadedAt: nextMeta.uploadedAt,
          downloadUrl: nextMeta.externalUrl,
          externalUrl: nextMeta.externalUrl,
          publicAppUrl: nextMeta.publicAppUrl,
        },
      });
    }

    const nextMeta: ServerApkMeta = {
      ...prev,
      publicAppUrl: validatedPublicAppUrl,
    };
    writeApkMeta(nextMeta);
    return res.json({ ok: true });
  });

  app.delete('/api/license/admin/apk', (req, res) => {
    if (!requireAdminSession(req)) {
      return res.status(401).json({ error: 'Cần xác thực Key Admin.' });
    }
    const prev = readApkMeta();
    if (fs.existsSync(apkBinaryPath)) {
      try {
        fs.unlinkSync(apkBinaryPath);
      } catch {
        // ignore
      }
    }
    writeApkMeta({ source: 'none', publicAppUrl: prev.publicAppUrl });
    return res.json({ ok: true });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (req, res, next) => {
      try {
        const result = await vite.transformRequest(req.originalUrl);
        if (!result) return next();
        const patched = result.code.replace(
          'const createWebSocketModuleRunnerTransport = (options) => {',
          'const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, async disconnect() {}, send() {} }); const _unusedCreateWebSocketModuleRunnerTransport = (options) => {'
        );
        res.status(200).type('application/javascript').send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
