import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Maximize2,
  MessageCircle,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { compressImageFile } from '../db/storage';
import { DealerQuoteFile, DealerQuoteSheet, SecuritySettings } from '../types/inventory';
import { formatDateVN, formatVND, generateId } from '../utils/format';

interface DealerQuotesViewProps {
  quotes: DealerQuoteFile[];
  settings?: SecuritySettings;
  onSaveQuote: (quote: DealerQuoteFile) => Promise<void>;
  onDeleteQuote: (id: string) => Promise<void>;
}

interface ExtractedExcelItem {
  name: string;
  costPrice: number;
  retailPrice: number;
  retailPriceFormatted: string;
  specsNote: string;
}

export const DealerQuotesView: React.FC<DealerQuotesViewProps> = ({
  quotes,
  settings,
  onSaveQuote,
  onDeleteQuote,
}) => {
  const [activeQuoteId, setActiveQuoteId] = useState<string>(quotes[0]?.id || '');
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [imageZoomed, setImageZoomed] = useState(false);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [supplierNameInput, setSupplierNameInput] = useState('');
  const [marginPercent, setMarginPercent] = useState<number>(10);
  const [aiPostStyle, setAiPostStyle] = useState<'simple' | 'detailed'>('simple');
  const [autoAiOnExcelUpload, setAutoAiOnExcelUpload] = useState<boolean>(true);
  const [uploadError, setUploadError] = useState('');

  // Row selection & AI Facebook/Zalo post generation state
  const [selectedRowIndices, setSelectedRowIndices] = useState<number[]>([]);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<{
    marginPercent: number;
    sheetName: string;
    supplierName: string;
    itemCount: number;
    facebookPost: string;
    zaloPost: string;
  } | null>(null);
  const [copiedPlatform, setCopiedPlatform] = useState<'facebook' | 'zalo' | null>(null);
  const [shareHint, setShareHint] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageUploadInputRef = useRef<HTMLInputElement | null>(null);
  const imageCameraInputRef = useRef<HTMLInputElement | null>(null);
  const appendImageInputRef = useRef<HTMLInputElement | null>(null);
  const aiPanelRef = useRef<HTMLDivElement | null>(null);

  const activeQuote = useMemo(
    () => quotes.find((q) => q.id === activeQuoteId) || quotes[0] || null,
    [quotes, activeQuoteId]
  );

  const isImageQuote = Boolean(
    activeQuote &&
      (activeQuote.fileType === 'image' ||
        (activeQuote.images && activeQuote.images.length > 0 && activeQuote.sheets.length === 0))
  );

  const activeSheet: DealerQuoteSheet | null = useMemo(() => {
    if (!activeQuote || isImageQuote) return null;
    return activeQuote.sheets[activeSheetIdx] || activeQuote.sheets[0] || null;
  }, [activeQuote, activeSheetIdx, isImageQuote]);

  const parsePriceNumber = (cell: string): number | null => {
    const trimmed = cell.trim();
    if (!trimmed) return null;
    const cleaned = trimmed.replace(/[.,\s₫đVND]/gi, '');
    if (!/^\d{5,11}$/.test(cleaned)) return null;
    const val = Number(cleaned);
    return val >= 10000 ? val : null;
  };

  const extractExcelProductsForAI = (
    sheet: DealerQuoteSheet,
    pct: number,
    explicitRowIndices?: number[]
  ): ExtractedExcelItem[] => {
    const headersLower = sheet.headers.map((h) => h.toLowerCase());
    const priceColCandidates = headersLower
      .map((h, idx) => ({ h, idx }))
      .filter(({ h }) => /giá|gia|price|đơn giá|nhập|sỉ|cost|tiền|vnđ|vnd/.test(h))
      .map((x) => x.idx);

    const sttColIdx = headersLower.findIndex((h) => /^(stt|tt|no\.?|#)$/.test(h.trim()));

    const targetRows =
      explicitRowIndices && explicitRowIndices.length > 0
        ? explicitRowIndices.map((idx) => sheet.rows[idx]).filter(Boolean)
        : sheet.rows;

    const extracted: ExtractedExcelItem[] = [];

    for (const row of targetRows) {
      let costPrice: number | null = null;
      let priceColUsed = -1;

      for (const pIdx of priceColCandidates) {
        if (pIdx >= 0 && pIdx < row.length) {
          const parsed = parsePriceNumber(row[pIdx] || '');
          if (parsed) {
            costPrice = parsed;
            priceColUsed = pIdx;
            break;
          }
        }
      }

      if (!costPrice) {
        for (let cIdx = 0; cIdx < row.length; cIdx++) {
          if (cIdx === sttColIdx) continue;
          const parsed = parsePriceNumber(row[cIdx] || '');
          if (parsed) {
            costPrice = parsed;
            priceColUsed = cIdx;
            break;
          }
        }
      }

      if (!costPrice) continue;

      const retailPrice = Math.round((costPrice * (1 + pct / 100)) / 10000) * 10000;
      const textParts: string[] = [];
      for (let cIdx = 0; cIdx < row.length; cIdx++) {
        if (cIdx === priceColUsed || cIdx === sttColIdx) continue;
        const val = (row[cIdx] || '').trim();
        if (!val) continue;
        if (parsePriceNumber(val) !== null) continue;
        textParts.push(val);
      }

      const name = textParts.slice(0, 3).join(' · ').trim();
      if (!name) continue;
      const specsNote = textParts.slice(3).join(' · ').trim();

      extracted.push({
        name,
        costPrice,
        retailPrice,
        retailPriceFormatted: formatVND(retailPrice),
        specsNote,
      });

      if (extracted.length >= 35) break;
    }

    return extracted;
  };

  const handleGenerateAiPosts = async (
    targetSheet: DealerQuoteSheet,
    pct: number,
    supplierName: string,
    rowIndicesToUse?: number[],
    styleOverride?: 'simple' | 'detailed'
  ) => {
    const resolvedPct = pct > 0 ? pct : 10;
    const styleToUse = styleOverride ?? aiPostStyle;
    setMarginPercent(resolvedPct);
    setAiError('');
    setShareHint('');
    setCopiedPlatform(null);

    const extractedItems = extractExcelProductsForAI(targetSheet, resolvedPct, rowIndicesToUse);
    if (extractedItems.length === 0) {
      setAiError(
        'Không tìm thấy dòng sản phẩm nào có giá hợp lệ (>= 10.000 ₫) trong sheet này để AI tạo bài.'
      );
      return;
    }

    setAiGenerating(true);
    setTimeout(() => {
      aiPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);

    try {
      const resp = await fetch('/api/ai/generate-excel-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierName,
          sheetName: targetSheet.name,
          marginPercent: resolvedPct,
          postStyle: styleToUse,
          items: extractedItems.map((it) => ({
            name: it.name,
            retailPriceFormatted: it.retailPriceFormatted,
            specsNote: it.specsNote,
          })),
          storeName: settings?.storeName || 'Điện máy siêu rẽ',
          ownerName: settings?.ownerName || '',
          storePhone: settings?.storePhone || '09.33333.253 - 09.33333.493',
          storeAddress: settings?.storeAddress || '334 Phú Định P.Phú Định HCM',
        }),
      });
      const data = (await resp.json()) as {
        facebookPost?: string;
        zaloPost?: string;
        error?: string;
      };
      if (!resp.ok || (!data.facebookPost && !data.zaloPost)) {
        throw new Error(data.error || 'AI chưa tạo được bài đăng bán hàng.');
      }

      setAiResult({
        marginPercent: resolvedPct,
        sheetName: targetSheet.name,
        supplierName,
        itemCount: extractedItems.length,
        facebookPost: data.facebookPost || data.zaloPost || '',
        zaloPost: data.zaloPost || data.facebookPost || '',
      });
    } catch (err: unknown) {
      const msg =
        (err as { message?: string })?.message ||
        'Lỗi kết nối AI tạo bài đăng từ bảng giá Excel.';
      setAiError(msg);
    } finally {
      setAiGenerating(false);
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setAiError('');

    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      const sheets: DealerQuoteSheet[] = [];

      for (const sheetName of workbook.SheetNames) {
        const ws = workbook.Sheets[sheetName];
        const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          defval: '',
          raw: false,
        });

        const nonEmptyRows = rawRows
          .map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? '').trim()) : []))
          .filter((r) => r.some((cell) => cell !== ''));

        if (nonEmptyRows.length === 0) continue;

        let headerRowIdx = nonEmptyRows.findIndex(
          (r) => r.filter((c) => c !== '').length >= 2
        );
        if (headerRowIdx < 0) headerRowIdx = 0;

        const headers = nonEmptyRows[headerRowIdx];
        const maxCols = Math.max(
          headers.length,
          ...nonEmptyRows.slice(headerRowIdx + 1).map((r) => r.length)
        );
        const normalizedHeaders = Array.from({ length: maxCols }, (_, i) => headers[i] || `Cột ${i + 1}`);
        const rows = nonEmptyRows.slice(headerRowIdx + 1).map((r) =>
          Array.from({ length: maxCols }, (_, i) => r[i] || '')
        );

        sheets.push({
          name: sheetName,
          headers: normalizedHeaders,
          rows,
        });
      }

      if (sheets.length === 0) {
        setUploadError('File Excel không có dữ liệu bảng giá.');
        return;
      }

      const newQuote: DealerQuoteFile = {
        id: generateId('quote'),
        fileType: 'excel',
        fileName: file.name,
        supplierName:
          supplierNameInput.trim() || file.name.replace(/\.(xlsx|xls|csv)$/i, ''),
        uploadedAt: new Date().toISOString(),
        sheets,
      };

      await onSaveQuote(newQuote);
      setActiveQuoteId(newQuote.id);
      setActiveSheetIdx(0);
      setSelectedRowIndices([]);
      setSupplierNameInput('');

      if (autoAiOnExcelUpload) {
        const pct = marginPercent > 0 ? marginPercent : 10;
        await handleGenerateAiPosts(sheets[0], pct, newQuote.supplierName);
      }
    } catch {
      setUploadError('Không thể đọc file Excel này. Vui lòng chọn file .xlsx, .xls hoặc .csv hợp lệ.');
    } finally {
      e.target.value = '';
    }
  };

  const handleImageQuoteUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadError('');

    try {
      const compressedImages = await Promise.all(
        files.slice(0, 12).map((f) => compressImageFile(f, 1600, 0.85))
      );
      const firstFileName = files[0].name || 'BaoGia_Anh.jpg';
      const defaultSupplier =
        supplierNameInput.trim() ||
        firstFileName.replace(/\.(jpe?g|png|webp|heic|gif)$/i, '') ||
        'Báo giá ảnh đối tác';

      const newQuote: DealerQuoteFile = {
        id: generateId('quote'),
        fileType: 'image',
        fileName:
          files.length > 1
            ? `${files.length} ảnh (${firstFileName})`
            : firstFileName,
        supplierName: defaultSupplier,
        uploadedAt: new Date().toISOString(),
        sheets: [],
        images: compressedImages,
      };

      await onSaveQuote(newQuote);
      setActiveQuoteId(newQuote.id);
      setActiveImageIdx(0);
      setImageZoomed(false);
      setSupplierNameInput('');
    } catch {
      setUploadError('Không thể đọc file ảnh báo giá vừa chọn. Vui lòng thử lại.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAppendImagesToActiveQuote = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !activeQuote) return;
    setUploadError('');
    try {
      const compressed = await Promise.all(
        files.slice(0, 8).map((f) => compressImageFile(f, 1600, 0.85))
      );
      const currentImages = activeQuote.images || [];
      const nextImages = [...currentImages, ...compressed];
      const updated: DealerQuoteFile = {
        ...activeQuote,
        fileType: 'image',
        images: nextImages,
        fileName: `${nextImages.length} ảnh báo giá`,
      };
      await onSaveQuote(updated);
      setActiveImageIdx(currentImages.length);
    } catch {
      setUploadError('Không thể thêm ảnh vào bảng báo giá hiện tại.');
    } finally {
      e.target.value = '';
    }
  };

  const handleRemoveImageFromActiveQuote = async (idx: number) => {
    if (!activeQuote || !activeQuote.images) return;
    const nextImages = activeQuote.images.filter((_, i) => i !== idx);
    if (nextImages.length === 0) {
      await onDeleteQuote(activeQuote.id);
      return;
    }
    const updated: DealerQuoteFile = {
      ...activeQuote,
      images: nextImages,
      fileName: `${nextImages.length} ảnh báo giá`,
    };
    await onSaveQuote(updated);
    setActiveImageIdx((prev) => Math.min(prev, nextImages.length - 1));
  };

  const handleLoadSampleExcel = async () => {
    const sampleQuote: DealerQuoteFile = {
      id: generateId('quote'),
      fileType: 'excel',
      fileName: 'BaoGia_DaiLy_Thang11_2026.xlsx',
      supplierName: 'NPP Điện Máy Minh Phát (Mẫu)',
      uploadedAt: new Date().toISOString(),
      sheets: [
        {
          name: 'Tivi 4K & QLED',
          headers: ['Mã Model', 'Hãng', 'Kích thước', 'Giá nhập đại lý (VNĐ)', 'Khuyến mãi / Ghi chú'],
          rows: [
            ['QA55Q60D', 'Samsung', '55 inch', '11.200.000', 'Tặng cáp HDMI'],
            ['QA65Q60D', 'Samsung', '65 inch', '14.850.000', 'Có sẵn kho Q7'],
            ['55QNED80TSA', 'LG', '55 inch', '12.400.000', 'Bảo hành 24 tháng'],
            ['KD-55X75K', 'Sony', '55 inch', '11.950.000', 'Giao ngay trong ngày'],
            ['55P755', 'TCL', '55 inch', '8.350.000', 'Giá sỉ từ 2 cái'],
          ],
        },
        {
          name: 'Máy lạnh & Máy giặt',
          headers: ['Mã Model', 'Loại', 'Công suất', 'Giá nhập đại lý (VNĐ)', 'Ghi chú'],
          rows: [
            ['FTKB25YVMV', 'Máy lạnh Daikin', '1.0 HP Inverter', '7.450.000', 'Gas R32'],
            ['CU/CS-PU9AKH-8', 'Máy lạnh Panasonic', '1.0 HP Inverter', '8.100.000', 'Nanoe-G'],
            ['FV1410S4W1', 'Máy giặt LG', '10 kg AI DD', '8.150.000', 'Động cơ Inverter 10 năm'],
            ['WW90T634DLE/SV', 'Máy giặt Samsung', '9 kg AI EcoBubble', '7.600.000', 'Tặng nước giặt'],
          ],
        },
      ],
    };
    await onSaveQuote(sampleQuote);
    setActiveQuoteId(sampleQuote.id);
    setActiveSheetIdx(0);
    setSelectedRowIndices([]);
    if (autoAiOnExcelUpload) {
      const pct = marginPercent > 0 ? marginPercent : 10;
      await handleGenerateAiPosts(sampleQuote.sheets[0], pct, sampleQuote.supplierName);
    }
  };

  const filteredRowEntries = useMemo(() => {
    if (!activeSheet) return [] as Array<{ row: string[]; originalIndex: number }>;
    const q = searchQuery.trim().toLowerCase();
    return activeSheet.rows
      .map((row, originalIndex) => ({ row, originalIndex }))
      .filter(({ row }) => !q || row.some((cell) => cell.toLowerCase().includes(q)));
  }, [activeSheet, searchQuery]);

  const toggleRowSelection = (originalIndex: number) => {
    setSelectedRowIndices((prev) =>
      prev.includes(originalIndex)
        ? prev.filter((idx) => idx !== originalIndex)
        : [...prev, originalIndex]
    );
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredRowEntries.map((e) => e.originalIndex);
    const allSelected =
      filteredIds.length > 0 && filteredIds.every((id) => selectedRowIndices.includes(id));
    if (allSelected) {
      setSelectedRowIndices((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedRowIndices((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const handleCopyPost = async (platform: 'facebook' | 'zalo') => {
    if (!aiResult) return;
    const text = platform === 'facebook' ? aiResult.facebookPost : aiResult.zaloPost;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPlatform(platform);
      setShareHint(
        platform === 'facebook'
          ? 'Đã sao chép bài Facebook! Dán ngay vào Facebook / Nhóm bán hàng.'
          : 'Đã sao chép bài Zalo! Dán ngay vào tin nhắn hoặc Nhật ký Zalo.'
      );
      setTimeout(() => setCopiedPlatform(null), 2200);
    } catch {
      setShareHint('Trình duyệt không hỗ trợ sao chép nhanh — hãy bôi đen copy trực tiếp trong khung.');
    }
  };

  const handleShareNativeOrZalo = async (platform: 'facebook' | 'zalo') => {
    if (!aiResult) return;
    const text = platform === 'facebook' ? aiResult.facebookPost : aiResult.zaloPost;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard errors
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${settings?.storeName || 'Điện máy siêu rẽ'} — ${aiResult.sheetName}`,
          text,
        });
        return;
      } catch {
        // user cancelled or unsupported
      }
    }

    if (platform === 'facebook') {
      window.open('https://www.facebook.com/', '_blank', 'noopener,noreferrer');
      setShareHint('Đã sao chép sẵn nội dung Facebook và mở Facebook — bạn chỉ cần bấm Dán (Paste) để đăng.');
    } else {
      window.open('https://chat.zalo.me/', '_blank', 'noopener,noreferrer');
      setShareHint('Đã sao chép sẵn nội dung Zalo và mở Zalo — bạn chỉ cần bấm Dán (Paste) để gửi khách hoặc đăng.');
    }
  };

  const triggerAiForMargin = (pct: number, styleOverride?: 'simple' | 'detailed') => {
    if (!activeSheet || !activeQuote) return;
    const indicesToUse =
      selectedRowIndices.length > 0
        ? selectedRowIndices
        : filteredRowEntries.map((e) => e.originalIndex);
    handleGenerateAiPosts(activeSheet, pct, activeQuote.supplierName, indicesToUse, styleOverride);
  };

  const activeImages = activeQuote?.images || [];
  const currentImageSrc = activeImages[activeImageIdx] || activeImages[0] || '';

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-white">
              Bảng báo giá từ đại lý (Excel &amp; File Ảnh)
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Nhập file Excel (.xlsx, .xls, .csv) để tính nhanh giá cộng lời 10%–20% và tự động nhờ AI viết bài đăng Facebook / Zalo
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadSampleExcel}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0 min-h-[42px]"
          >
            <Sparkles className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
            <span>Nạp bảng giá mẫu</span>
          </button>
        </div>

        <div className="space-y-2.5">
          <input
            type="text"
            value={supplierNameInput}
            onChange={(e) => setSupplierNameInput(e.target.value)}
            placeholder="Tên đại lý / đối tác gửi báo giá (không bắt buộc)"
            className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />

          {/* Auto-AI Markup Configuration Bar */}
          <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoAiOnExcelUpload}
                onChange={(e) => setAutoAiOnExcelUpload(e.target.checked)}
                className="w-4 h-4 rounded accent-[#FACC15]"
              />
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Tự động dùng <strong className="text-amber-700 dark:text-[#FACC15]">AI</strong> tạo bài bán Facebook &amp; Zalo ngay khi nhập file Excel
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setAiPostStyle('simple')}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-extrabold border transition ${
                  aiPostStyle === 'simple'
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                }`}
              >
                Đơn giản (4 dòng)
              </button>
              <button
                type="button"
                onClick={() => setAiPostStyle('detailed')}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-extrabold border transition ${
                  aiPostStyle === 'detailed'
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                }`}
              >
                Chi tiết
              </button>
              <span className="text-[11px] text-zinc-600 dark:text-zinc-400 mx-1">Mức lời:</span>
              {[10, 15, 20].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setMarginPercent(pct)}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-extrabold border tabular-nums transition ${
                    (marginPercent || 10) === pct
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                  }`}
                >
                  +{pct}%
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-zinc-950 whitespace-nowrap"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Chọn file Excel (.xlsx / .xls)</span>
            </button>

            <button
              type="button"
              onClick={() => imageUploadInputRef.current?.click()}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-amber-400 dark:border-yellow-500/50 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 py-2.5 text-xs sm:text-sm font-extrabold text-amber-700 dark:text-[#FACC15] whitespace-nowrap"
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span>Chọn file ảnh báo giá</span>
            </button>

            <button
              type="button"
              onClick={() => imageCameraInputRef.current?.click()}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-4 py-2.5 text-xs sm:text-sm font-bold text-zinc-900 dark:text-white whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-amber-700 dark:text-[#FACC15] shrink-0" />
              <span>Chụp ảnh bảng giá</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={handleExcelUpload}
            className="hidden"
          />
          <input
            ref={imageUploadInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleImageQuoteUpload}
            className="hidden"
          />
          <input
            ref={imageCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleImageQuoteUpload}
            className="hidden"
          />
          <input
            ref={appendImageInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleAppendImagesToActiveQuote}
            className="hidden"
          />
        </div>

        {uploadError && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3.5 py-2 text-xs text-red-700 dark:text-red-200">
            {uploadError}
          </div>
        )}
      </section>

      {quotes.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {quotes.map((q) => {
            const active = activeQuote?.id === q.id;
            const qIsImage =
              q.fileType === 'image' || (q.images && q.images.length > 0 && q.sheets.length === 0);
            const countLabel = qIsImage
              ? `${q.images?.length || 0} ảnh`
              : `${q.sheets.length} trang`;

            return (
              <div
                key={q.id}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 shrink-0 ${
                  active
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveQuoteId(q.id);
                    setActiveSheetIdx(0);
                    setActiveImageIdx(0);
                    setSelectedRowIndices([]);
                    setImageZoomed(false);
                  }}
                  className="flex items-center gap-2 text-left min-h-[32px]"
                >
                  {qIsImage ? (
                    <ImageIcon className="w-4 h-4 shrink-0" />
                  ) : (
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  )}
                  <div>
                    <div className="text-xs font-extrabold whitespace-nowrap">{q.supplierName}</div>
                    <div
                      className={`text-[10px] ${active ? 'text-zinc-800' : 'text-zinc-600 dark:text-zinc-400'} tabular-nums`}
                    >
                      {formatDateVN(q.uploadedAt.split('T')[0])} · {countLabel}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteQuote(q.id)}
                  className={`p-1 rounded-lg ${
                    active ? 'text-zinc-800 hover:text-black' : 'text-zinc-500 hover:text-red-600 dark:hover:text-red-400'
                  }`}
                  aria-label="Xóa báo giá"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* AI Generated Facebook & Zalo Sales Post Panel */}
      {(aiGenerating || aiError || aiResult) && (
        <section
          ref={aiPanelRef}
          className="rounded-2xl bg-white dark:bg-[#141418] border border-amber-500/60 dark:border-[#FACC15]/50 p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-5 h-5 text-amber-700 dark:text-[#FACC15] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-white truncate">
                  {aiGenerating
                    ? `AI đang tính lời +${marginPercent > 0 ? marginPercent : 10}% và viết bài Facebook & Zalo...`
                    : aiResult
                    ? `Bài bán hàng Facebook & Zalo (Đã cộng lời +${aiResult.marginPercent}%)`
                    : 'AI Tạo bài bán hàng từ Excel'}
                </h3>
                {aiResult && !aiGenerating && (
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate tabular-nums">
                    {aiResult.supplierName} · Sheet: {aiResult.sheetName} · {aiResult.itemCount} sản phẩm (chỉ hiện giá bán lẻ đã cộng lời)
                  </p>
                )}
              </div>
            </div>

            {activeSheet && !aiGenerating && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const nextStyle = aiPostStyle === 'simple' ? 'detailed' : 'simple';
                    setAiPostStyle(nextStyle);
                    triggerAiForMargin(marginPercent || 10, nextStyle);
                  }}
                  className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 text-xs font-bold text-zinc-800 dark:text-zinc-200 whitespace-nowrap"
                >
                  {aiPostStyle === 'simple' ? 'Đổi sang Chi tiết' : 'Đổi sang Đơn giản'}
                </button>
                <button
                  type="button"
                  onClick={() => triggerAiForMargin(10)}
                  className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 text-xs font-bold text-amber-700 dark:text-[#FACC15] whitespace-nowrap"
                >
                  Tạo lại +10%
                </button>
                <button
                  type="button"
                  onClick={() => triggerAiForMargin(20)}
                  className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 text-xs font-bold text-amber-700 dark:text-[#FACC15] whitespace-nowrap"
                >
                  Tạo lại +20%
                </button>
                {aiResult && (
                  <button
                    type="button"
                    onClick={() => {
                      setAiResult(null);
                      setAiError('');
                    }}
                    className="min-h-[38px] w-9 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 flex items-center justify-center"
                    aria-label="Đóng khung bài AI"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {aiGenerating && (
            <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-amber-700 dark:text-[#FACC15]" />
              <p className="text-xs text-zinc-700 dark:text-zinc-300">
                Đang đọc giá từ file Excel, cộng thêm mức lời và soạn sẵn bài đăng Facebook &amp; Zalo...
              </p>
            </div>
          )}

          {aiError && !aiGenerating && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200">
              {aiError}
            </div>
          )}

          {shareHint && !aiGenerating && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700/60 px-3.5 py-2 text-xs text-emerald-800 dark:text-emerald-200">
              {shareHint}
            </div>
          )}

          {aiResult && !aiGenerating && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Facebook Post Box */}
              <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-amber-700 dark:text-[#FACC15] uppercase tracking-wide">
                    Nội dung đăng Facebook
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyPost('facebook')}
                      className="min-h-[36px] rounded-lg bg-[#FACC15] hover:bg-yellow-300 px-3 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                    >
                      {copiedPlatform === 'facebook' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Đã chép FB</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép FB</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareNativeOrZalo('facebook')}
                      className="min-h-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-2.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                      <span>Đăng FB</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={10}
                  value={aiResult.facebookPost}
                  onChange={(e) =>
                    setAiResult({ ...aiResult, facebookPost: e.target.value })
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 leading-relaxed focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              {/* Zalo Post Box */}
              <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-sky-700 dark:text-sky-300 uppercase tracking-wide inline-flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Nội dung đăng / gửi Zalo</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyPost('zalo')}
                      className="min-h-[36px] rounded-lg bg-sky-500 hover:bg-sky-400 px-3 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                    >
                      {copiedPlatform === 'zalo' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Đã chép Zalo</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép Zalo</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareNativeOrZalo('zalo')}
                      className="min-h-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-sky-400 px-2.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1"
                    >
                      <Share2 className="w-3.5 h-3.5 text-sky-700 dark:text-sky-300" />
                      <span>Gửi Zalo</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={10}
                  value={aiResult.zaloPost}
                  onChange={(e) =>
                    setAiResult({ ...aiResult, zaloPost: e.target.value })
                  }
                  className="w-full rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-3 py-2.5 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 leading-relaxed focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>
          )}
        </section>
      )}

      {activeQuote && isImageQuote && activeImages.length > 0 ? (
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-zinc-900 dark:text-white truncate">
                  {activeQuote.supplierName}
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
                  Ngày lưu: {formatDateVN(activeQuote.uploadedAt.split('T')[0])} · Trang{' '}
                  {activeImageIdx + 1}/{activeImages.length}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => appendImageInputRef.current?.click()}
                  className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                  <span>Thêm ảnh</span>
                </button>

                <button
                  type="button"
                  onClick={() => setImageZoomed((z) => !z)}
                  className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 ${
                    imageZoomed
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-900 dark:text-white border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15]'
                  }`}
                >
                  {imageZoomed ? (
                    <>
                      <ZoomOut className="w-3.5 h-3.5" />
                      <span>Thu vừa khung</span>
                    </>
                  ) : (
                    <>
                      <ZoomIn className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                      <span>Phóng to đọc giá</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setFullscreenImage(currentImageSrc)}
                  className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                  <span>Toàn màn hình</span>
                </button>

                <a
                  href={currentImageSrc}
                  download={`BaoGia_${activeQuote.supplierName.replace(/\s+/g, '_')}_Trang${activeImageIdx + 1}.jpg`}
                  className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3 py-1.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải ảnh</span>
                </a>
              </div>
            </div>

            {activeImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {activeImages.map((imgSrc, idx) => (
                  <div key={idx} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      className={`w-16 h-20 rounded-xl overflow-hidden border-2 transition ${
                        activeImageIdx === idx
                          ? 'border-[#FACC15]'
                          : 'border-zinc-300 dark:border-zinc-700 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={imgSrc}
                        alt={`Trang ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveImageFromActiveQuote(idx)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/90 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-red-600 flex items-center justify-center"
                      aria-label={`Xóa trang ${idx + 1}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-zinc-100 dark:bg-[#09090B] p-3 sm:p-4 overflow-auto max-h-[72vh]">
            <img
              src={currentImageSrc}
              alt={`Bảng báo giá ${activeQuote.supplierName} trang ${activeImageIdx + 1}`}
              onClick={() => setImageZoomed((z) => !z)}
              className={`mx-auto rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-zoom-in transition ${
                imageZoomed ? 'max-w-none w-[1200px]' : 'max-w-full max-h-[65vh] object-contain'
              }`}
            />
          </div>

          <div className="px-4 py-2.5 bg-zinc-100 dark:bg-[#09090B] border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
            <span>Chạm vào ảnh để phóng to / thu nhỏ · {activeQuote.fileName}</span>
            <span>
              {activeImageIdx + 1} / {activeImages.length} ảnh
            </span>
          </div>
        </section>
      ) : activeQuote && activeSheet ? (
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
            {activeQuote.sheets.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {activeQuote.sheets.map((sh, idx) => (
                  <button
                    key={sh.name}
                    type="button"
                    onClick={() => {
                      setActiveSheetIdx(idx);
                      setSelectedRowIndices([]);
                    }}
                    className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                      activeSheetIdx === idx
                        ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                        : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    {sh.name}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm mã Model, hãng hoặc giá trong file Excel..."
                  className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 whitespace-nowrap mr-1">
                  Cộng lời dự kiến:
                </span>
                {[0, 10, 15, 20].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setMarginPercent(pct)}
                    className={`min-h-[38px] rounded-lg px-2.5 py-1 text-xs font-bold border whitespace-nowrap tabular-nums ${
                      marginPercent === pct
                        ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                        : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                    }`}
                  >
                    {pct === 0 ? 'Giá gốc' : `+${pct}%`}
                  </button>
                ))}
              </div>
            </div>

            {/* AI Auto-Post Action Strip for Excel Table */}
            <div className="rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <div className="text-xs text-zinc-700 dark:text-zinc-300">
                <span className="font-bold text-zinc-900 dark:text-white">AI viết bài bán hàng Facebook &amp; Zalo</span>{' '}
                {selectedRowIndices.length > 0 ? (
                  <span className="text-amber-700 dark:text-[#FACC15] font-semibold tabular-nums">
                    (đã tích chọn {selectedRowIndices.length} dòng)
                  </span>
                ) : (
                  <span className="text-zinc-600 dark:text-zinc-400 tabular-nums">
                    (lấy {Math.min(filteredRowEntries.length, 35)} dòng đang hiển thị hoặc tích chọn từng máy bên dưới)
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={() => triggerAiForMargin(10)}
                  className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 px-3.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {aiGenerating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>AI Tạo bài FB/Zalo (+10%)</span>
                </button>
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={() => triggerAiForMargin(20)}
                  className="min-h-[40px] rounded-xl border border-[#FACC15] bg-zinc-50 dark:bg-[#1C1C22] hover:bg-[#FACC15]/15 disabled:opacity-60 px-3.5 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {aiGenerating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>AI Tạo bài FB/Zalo (+20%)</span>
                </button>
                {marginPercent > 0 && marginPercent !== 10 && marginPercent !== 20 && (
                  <button
                    type="button"
                    disabled={aiGenerating}
                    onClick={() => triggerAiForMargin(marginPercent)}
                    className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] disabled:opacity-60 px-3 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                    <span>Tạo bài (+{marginPercent}%)</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-zinc-100 dark:bg-[#09090B] border-b border-zinc-200 dark:border-zinc-800">
                  <th className="px-3 py-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredRowEntries.length > 0 &&
                        filteredRowEntries.every((e) => selectedRowIndices.includes(e.originalIndex))
                      }
                      onChange={toggleSelectAllFiltered}
                      aria-label="Chọn tất cả dòng đang hiển thị"
                      className="w-4 h-4 rounded accent-[#FACC15]"
                    />
                  </th>
                  {activeSheet.headers.map((h, i) => (
                    <th
                      key={i}
                      className="px-3.5 py-3 font-bold text-amber-700 dark:text-[#FACC15] whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {filteredRowEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeSheet.headers.length + 1}
                      className="px-4 py-8 text-center text-zinc-600 dark:text-zinc-400"
                    >
                      Không tìm thấy dòng nào khớp với từ khóa &ldquo;{searchQuery}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredRowEntries.map(({ row, originalIndex }) => {
                    const isChecked = selectedRowIndices.includes(originalIndex);
                    return (
                      <tr
                        key={originalIndex}
                        className={`hover:bg-zinc-100 dark:hover:bg-zinc-900/60 ${isChecked ? 'bg-[#FACC15]/5' : ''}`}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRowSelection(originalIndex)}
                            aria-label={`Chọn dòng ${originalIndex + 1}`}
                            className="w-4 h-4 rounded accent-[#FACC15]"
                          />
                        </td>
                        {row.map((cell, cIdx) => {
                          const numPrice = marginPercent > 0 ? parsePriceNumber(cell) : null;
                          const retailEstimate = numPrice
                            ? Math.round((numPrice * (1 + marginPercent / 100)) / 10000) * 10000
                            : null;
                          return (
                            <td
                              key={cIdx}
                              className={`px-3.5 py-2.5 whitespace-nowrap ${
                                cIdx === 0 ? 'font-bold text-zinc-900 dark:text-white' : 'text-zinc-700 dark:text-zinc-300'
                              } tabular-nums`}
                            >
                              <div>{cell || '—'}</div>
                              {retailEstimate && (
                                <div className="text-[11px] font-bold text-amber-700 dark:text-[#FACC15]">
                                  Bán (+{marginPercent}%): {formatVND(retailEstimate)}
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-zinc-100 dark:bg-[#09090B] border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 tabular-nums">
            Hiển thị {filteredRowEntries.length} / {activeSheet.rows.length} dòng · File: {activeQuote.fileName}
          </div>
        </section>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-2">
          <FileSpreadsheet className="w-10 h-10 text-zinc-400 dark:text-zinc-600 mx-auto" />
          <p className="text-sm font-bold text-zinc-900 dark:text-white">Chưa có bảng báo giá nào</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
            Chọn file Excel (.xlsx, .xls) để AI tự động cộng lời 10%–20% và tạo nội dung đăng bán Facebook / Zalo, hoặc lưu file ảnh bảng giá đối tác.
          </p>
        </div>
      )}

      {fullscreenImage && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col p-4"
          onClick={() => setFullscreenImage(null)}
        >
          <div
            className="flex items-center justify-between pb-3 border-b border-zinc-800 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-sm font-extrabold text-[#FACC15] truncate">
              {activeQuote?.supplierName || 'Ảnh báo giá đối tác'}
            </span>
            <button
              type="button"
              onClick={() => setFullscreenImage(null)}
              className="min-h-[40px] rounded-xl bg-zinc-800 hover:bg-zinc-700 px-3.5 text-xs font-bold text-white inline-flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              <span>Đóng</span>
            </button>
          </div>
          <div
            className="flex-1 min-h-0 flex items-center justify-center py-3 overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={fullscreenImage}
              alt="Ảnh báo giá toàn màn hình"
              className="max-w-full max-h-full object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
