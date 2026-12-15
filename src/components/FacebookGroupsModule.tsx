import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Facebook,
  Link2,
  Loader2,
  LogOut,
  Plus,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { getFacebookGroups, saveFacebookGroups } from '../db/storage';
import {
  FacebookGroupLink,
  FacebookOAuthTarget,
  FacebookOAuthUser,
  ProductItem,
  SecuritySettings,
  getProductConditionLabel,
} from '../types/inventory';
import { formatVND, generateId } from '../utils/format';
import { PromoPresetSelector } from './PromoPresetSelector';

interface FacebookGroupsModuleProps {
  products: ProductItem[];
  settings: SecuritySettings;
}

const QUICK_KEYWORDS = ['Máy giặt', 'Tivi', 'Tủ lạnh', 'Máy lạnh', 'Gia dụng', 'Tất cả'];

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function isValidFacebookUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return (
      (u.protocol === 'https:' || u.protocol === 'http:') &&
      (u.hostname.includes('facebook.com') || u.hostname.includes('fb.com'))
    );
  } catch {
    return false;
  }
}

function buildBatchPostDraft(
  items: ProductItem[],
  keyword: string,
  promoNote: string,
  settings: SecuritySettings,
  postStyle: 'simple' | 'detailed'
): string {
  if (postStyle === 'simple') {
    const lines = items.map(
      (p, idx) =>
        `${idx + 1}. Model: ${p.model} | Tình trạng: ${getProductConditionLabel(p.condition)} | Giá: ${formatVND(p.intendedPrice)}`
    );
    const addr = (settings.storeAddress || '').trim() || settings.storeName;
    lines.push('', `📍 Địa chỉ: ${addr}`);
    return lines.join('\n');
  }

  const titleKeyword =
    keyword.trim() && normalizeText(keyword) !== 'tat ca'
      ? keyword.trim().toUpperCase()
      : 'ĐIỆN MÁY CHÍNH HÃNG';

  const lines = [
    `🔥 XẢ KHO ${items.length} MẪU ${titleKeyword} GIÁ TẠI KHO — ${settings.storeName.toUpperCase()} 🔥`,
    ``,
  ];

  items.forEach((p, idx) => {
    const firstSpec = p.description
      .split('\n')
      .map((l) => l.replace(/^[•\-*\d.]+\s*/, '').trim())
      .find((l) => l.length > 4);
    lines.push(
      `${idx + 1}. ✅ ${p.model} (${getProductConditionLabel(p.condition)})`,
      `   💰 Giá chỉ: ${formatVND(p.intendedPrice)} · Bảo hành ${p.warrantyMonths} tháng${
        firstSpec ? `\n   ⚡ ${firstSpec.slice(0, 85)}` : ''
      }`
    );
  });

  lines.push(``);
  if (promoNote.trim()) {
    lines.push(`🎁 ${promoNote.trim()}`);
  }
  lines.push(
    `📍 Kho hàng: ${settings.storeAddress}`,
    `📞 Hotline / Zalo đặt hàng: ${settings.storePhone}`,
    settings.ownerName ? `👤 Tư vấn: ${settings.ownerName}` : '',
    `💬 Nhắn tin hoặc gọi ngay để giữ máy giá tốt hôm nay!`
  );

  return lines.filter(Boolean).join('\n');
}

function buildSingleItemDraft(
  p: ProductItem,
  promoNote: string,
  settings: SecuritySettings,
  postStyle: 'simple' | 'detailed'
): string {
  const condLabel = getProductConditionLabel(p.condition);
  if (postStyle === 'simple') {
    const addr = (settings.storeAddress || '').trim() || settings.storeName;
    return [
      `📦 Model: ${p.model}`,
      `✨ Tình trạng: ${condLabel}`,
      `💰 Giá: ${formatVND(p.intendedPrice)}`,
      `📍 Địa chỉ: ${addr}`,
    ].join('\n');
  }

  const specs = p.description
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 4)
    .join('\n');

  return [
    `🔥 ${p.category.toUpperCase()}: ${p.model} (${condLabel})`,
    `💰 Giá bán siêu rẽ: ${formatVND(p.intendedPrice)}`,
    `🛡️ Bảo hành chính hãng: ${p.warrantyMonths} tháng`,
    specs ? `\n${specs}` : '',
    promoNote.trim() ? `\n🎁 ${promoNote.trim()}` : '',
    `\n🏪 ${settings.storeName}`,
    `📍 Kho hàng: ${settings.storeAddress}`,
    `📞 Hotline / Zalo: ${settings.storePhone}`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function toBase64DataUrl(src: string): Promise<string | null> {
  if (src.startsWith('data:image/')) return src;
  try {
    const res = await fetch(src);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export const FacebookGroupsModule: React.FC<FacebookGroupsModuleProps> = ({
  products,
  settings,
}) => {
  // Facebook OAuth session state (stored in React memory only)
  const [fbConfigured, setFbConfigured] = useState<boolean | null>(null);
  const [fbCallbackUrl, setFbCallbackUrl] = useState('');
  const [fbSessionToken, setFbSessionToken] = useState('');
  const [fbUser, setFbUser] = useState<FacebookOAuthUser | null>(null);
  const [oauthTargets, setOauthTargets] = useState<FacebookOAuthTarget[]>([]);
  const [selectedOauthIds, setSelectedOauthIds] = useState<string[]>([]);
  const [fbStatusMsg, setFbStatusMsg] = useState('');
  const [fbConnecting, setFbConnecting] = useState(false);

  // Saved local Facebook Group links (IndexedDB)
  const [savedGroups, setSavedGroups] = useState<FacebookGroupLink[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupUrl, setNewGroupUrl] = useState('');
  const [groupFormError, setGroupFormError] = useState('');

  // Product search & unlimited pick
  const [searchKeyword, setSearchKeyword] = useState('Tất cả');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [postFormat, setPostFormat] = useState<'batch_10' | 'single_step'>('batch_10');
  const [postStyle, setPostStyle] = useState<'simple' | 'detailed'>('simple');
  const [singleIndex, setSingleIndex] = useState(0);
  const [promoNote, setPromoNote] = useState(
    'Miễn phí giao hàng nhanh nội thành TP.HCM · Kiểm tra máy chạy êm, test kỹ trước khi thanh toán'
  );
  const [postText, setPostText] = useState('');
  const [aiPolishing, setAiPolishing] = useState(false);

  // Publishing state
  const [publishingApi, setPublishingApi] = useState(false);
  const [publishResults, setPublishResults] = useState<
    Array<{ id: string; name: string; ok: boolean; message: string; postUrl?: string }>
  >([]);
  const [actionHint, setActionHint] = useState('');

  // Load saved groups & Facebook OAuth configuration status
  useEffect(() => {
    getFacebookGroups().then(setSavedGroups).catch(() => setSavedGroups([]));
    fetch('/api/facebook/status')
      .then((r) => r.json())
      .then((data) => {
        setFbConfigured(Boolean(data.configured));
        setFbCallbackUrl(data.callbackUrl || '');
      })
      .catch(() => setFbConfigured(false));
  }, []);

  const fetchOauthTargets = useCallback(async (token: string) => {
    try {
      const res = await fetch('/api/facebook/targets', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.targets)) {
        setOauthTargets(data.targets);
        setSelectedOauthIds(
          data.targets.filter((t: FacebookOAuthTarget) => t.canPublishDirect).map((t: FacebookOAuthTarget) => t.id)
        );
      }
    } catch {
      // ignore
    }
  }, []);

  // Listen for Facebook OAuth popup result
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'FACEBOOK_OAUTH_SUCCESS' && event.data.sessionToken) {
        setFbConnecting(false);
        setFbSessionToken(event.data.sessionToken);
        setFbUser(event.data.user || null);
        setFbStatusMsg(`Đã kết nối tài khoản Facebook: ${event.data.user?.name || ''}`);
        fetchOauthTargets(event.data.sessionToken);
      } else if (event.data?.type === 'FACEBOOK_OAUTH_ERROR') {
        setFbConnecting(false);
        setFbStatusMsg(event.data.error || 'Không thể kết nối Facebook.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [fetchOauthTargets]);

  const handleConnectFacebook = async () => {
    setFbStatusMsg('');
    setFbConnecting(true);
    try {
      const res = await fetch('/api/facebook/auth-url');
      const data = await res.json();
      if (!res.ok || !data.url) {
        setFbConnecting(false);
        if (data.callbackUrl) setFbCallbackUrl(data.callbackUrl);
        setFbStatusMsg(
          data.error ||
            'Chưa cấu hình FACEBOOK_APP_ID / FACEBOOK_APP_SECRET trong Settings > Secrets.'
        );
        return;
      }
      const popup = window.open(data.url, 'fb_oauth_popup', 'width=620,height=740');
      if (!popup) {
        setFbConnecting(false);
        setFbStatusMsg('Trình duyệt đang chặn cửa sổ bật lên (popup). Vui lòng cho phép popup rồi thử lại.');
      }
    } catch {
      setFbConnecting(false);
      setFbStatusMsg('Lỗi kết nối máy chủ OAuth Facebook.');
    }
  };

  const handleDisconnectFacebook = async () => {
    if (fbSessionToken) {
      await fetch('/api/facebook/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fbSessionToken}` },
      }).catch(() => {});
    }
    setFbSessionToken('');
    setFbUser(null);
    setOauthTargets([]);
    setSelectedOauthIds([]);
    setFbStatusMsg('Đã ngắt kết nối tài khoản Facebook.');
  };

  const handleAddGroupLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupFormError('');
    const cleanName = newGroupName.trim();
    let cleanUrl = newGroupUrl.trim();
    if (!cleanName) {
      setGroupFormError('Vui lòng nhập tên Nhóm hoặc Trang bán hàng Facebook.');
      return;
    }
    if (!cleanUrl) {
      setGroupFormError('Vui lòng dán đường link Nhóm Facebook (VD: https://www.facebook.com/groups/...).');
      return;
    }
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = `https://${cleanUrl}`;
    }
    if (!isValidFacebookUrl(cleanUrl)) {
      setGroupFormError('Link phải là đường dẫn Facebook hợp lệ (facebook.com hoặc fb.com).');
      return;
    }

    const newItem: FacebookGroupLink = {
      id: generateId('fbgrp'),
      name: cleanName,
      url: cleanUrl,
      targetType: cleanUrl.includes('/groups/') ? 'group' : 'page',
      selected: true,
    };
    const next = [newItem, ...savedGroups];
    setSavedGroups(next);
    await saveFacebookGroups(next);
    setNewGroupName('');
    setNewGroupUrl('');
  };

  const toggleGroupSelected = async (id: string) => {
    const next = savedGroups.map((g) => (g.id === id ? { ...g, selected: !g.selected } : g));
    setSavedGroups(next);
    await saveFacebookGroups(next);
  };

  const removeSavedGroup = async (id: string) => {
    const next = savedGroups.filter((g) => g.id !== id);
    setSavedGroups(next);
    await saveFacebookGroups(next);
  };

  // Search products matching keyword (prioritize in-stock items)
  const matchingProducts = useMemo(() => {
    const goods = products.filter(
      (p) => p.assetType === 'hang_hoa' || p.assetType === 'hang_doi_tac'
    );
    const q = normalizeText(searchKeyword.trim());
    const sorted = [...goods].sort((a, b) => {
      if (a.quantity > 0 && b.quantity === 0) return -1;
      if (a.quantity === 0 && b.quantity > 0) return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
    if (!q || q === 'tat ca') return sorted;
    return sorted.filter((p) => {
      const hay = normalizeText(
        `${p.category} ${p.model} ${p.description} ${p.supplier} ${p.partnerName || ''}`
      );
      return hay.includes(q);
    });
  }, [products, searchKeyword]);

  // Auto-select top 10 matching products whenever searchKeyword or products change
  const autoPickTop10 = useCallback(
    (kw: string) => {
      const goods = products.filter(
        (p) => p.assetType === 'hang_hoa' || p.assetType === 'hang_doi_tac'
      );
      const q = normalizeText(kw.trim());
      const sorted = [...goods].sort((a, b) => {
        if (a.quantity > 0 && b.quantity === 0) return -1;
        if (a.quantity === 0 && b.quantity > 0) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
      const matches =
        !q || q === 'tat ca'
          ? sorted
          : sorted.filter((p) =>
              normalizeText(
                `${p.category} ${p.model} ${p.description} ${p.supplier} ${p.partnerName || ''}`
              ).includes(q)
            );
      setSelectedProductIds(matches.slice(0, 10).map((p) => p.id));
      setSingleIndex(0);
    },
    [products]
  );

  useEffect(() => {
    autoPickTop10(searchKeyword);
  }, [searchKeyword, autoPickTop10]);

  const selectedProducts = useMemo(() => {
    const idSet = new Set(selectedProductIds);
    return matchingProducts.filter((p) => idSet.has(p.id));
  }, [matchingProducts, selectedProductIds]);

  const toggleProductPick = (id: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Auto-build ready-to-post draft whenever selection/mode/promo changes
  useEffect(() => {
    if (selectedProducts.length === 0) {
      setPostText('');
      return;
    }
    if (postFormat === 'batch_10') {
      setPostText(buildBatchPostDraft(selectedProducts, searchKeyword, promoNote, settings, postStyle));
    } else {
      const safeIdx = Math.min(singleIndex, selectedProducts.length - 1);
      setPostText(buildSingleItemDraft(selectedProducts[safeIdx], promoNote, settings, postStyle));
    }
  }, [selectedProducts, postFormat, postStyle, singleIndex, searchKeyword, promoNote, settings]);

  const handlePolishWithAI = async () => {
    if (selectedProducts.length === 0) return;
    setAiPolishing(true);
    setActionHint('');
    try {
      const targetItems =
        postFormat === 'single_step'
          ? [selectedProducts[Math.min(singleIndex, selectedProducts.length - 1)]].filter(Boolean)
          : selectedProducts;

      const res = await fetch('/api/ai/generate-batch-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: searchKeyword,
          postStyle,
          items: targetItems.map((p) => ({
            model: p.model,
            conditionLabel: getProductConditionLabel(p.condition),
            priceFormatted: formatVND(p.intendedPrice),
            warrantyMonths: p.warrantyMonths,
          })),
          promoNote: postStyle === 'detailed' ? promoNote : '',
          storeName: settings.storeName,
          ownerName: settings.ownerName,
          storePhone: settings.storePhone,
          storeAddress: settings.storeAddress,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionHint(data.error || 'AI tạm thời quá tải — bạn dùng ngay bài viết mẫu sẵn có bên dưới nhé.');
        return;
      }
      if (data.postText) {
        setPostText(data.postText);
        setActionHint(
          postStyle === 'simple'
            ? `AI đã soạn bài đơn giản (Model, Tình trạng, Giá, Địa chỉ) cho ${targetItems.length} sản phẩm!`
            : `AI đã viết lại nội dung bài đăng cho ${targetItems.length} sản phẩm mượt hơn!`
        );
      }
    } catch {
      setActionHint('Không kết nối được AI — bạn vẫn có thể copy & đăng bài mẫu sẵn bên dưới.');
    } finally {
      setAiPolishing(false);
    }
  };

  const activePhotos = useMemo(() => {
    if (postFormat === 'single_step') {
      const cur = selectedProducts[Math.min(singleIndex, Math.max(0, selectedProducts.length - 1))];
      return cur ? cur.photos.slice(0, 5) : [];
    }
    return selectedProducts
      .map((p) => p.photos[0])
      .filter((src): src is string => Boolean(src))
      .slice(0, 10);
  }, [selectedProducts, postFormat, singleIndex]);

  const handlePublishDirectToFacebook = async () => {
    if (!fbSessionToken || selectedOauthIds.length === 0 || !postText.trim()) return;
    setPublishingApi(true);
    setPublishResults([]);
    setActionHint('');

    try {
      const encodedImages: string[] = [];
      for (const src of activePhotos.slice(0, 10)) {
        const b64 = await toBase64DataUrl(src);
        if (b64) encodedImages.push(b64);
      }

      const results: Array<{ id: string; name: string; ok: boolean; message: string; postUrl?: string }> = [];
      for (const targetId of selectedOauthIds) {
        const target = oauthTargets.find((t) => t.id === targetId);
        try {
          const resp = await fetch('/api/facebook/publish', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${fbSessionToken}`,
            },
            body: JSON.stringify({
              targetId,
              message: postText,
              imageDataUrls: encodedImages,
            }),
          });
          const data = await resp.json();
          if (resp.ok && data.ok) {
            results.push({
              id: targetId,
              name: target?.name || targetId,
              ok: true,
              message: 'Đã đăng thành công lên Facebook!',
              postUrl: data.postUrl,
            });
          } else {
            results.push({
              id: targetId,
              name: target?.name || targetId,
              ok: false,
              message: data.error || 'Không đăng trực tiếp được vào mục này.',
            });
          }
        } catch {
          results.push({
            id: targetId,
            name: target?.name || targetId,
            ok: false,
            message: 'Lỗi kết nối mạng khi gửi bài.',
          });
        }
      }
      setPublishResults(results);
    } finally {
      setPublishingApi(false);
    }
  };

  const handleCopyAndOpenGroup = async (group: FacebookGroupLink) => {
    if (!postText.trim()) return;
    try {
      await navigator.clipboard.writeText(postText);
    } catch {
      // ignore clipboard restrictions
    }
    window.open(group.url, '_blank', 'noopener,noreferrer');
    const nowTime = new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const next = savedGroups.map((g) =>
      g.id === group.id ? { ...g, lastPostedAt: nowTime } : g
    );
    setSavedGroups(next);
    await saveFacebookGroups(next);
    setActionHint(`Đã copy bài ${selectedProducts.length} sản phẩm & mở nhóm "${group.name}" — bạn chỉ cần bấm Dán (Paste) và Đăng!`);
  };

  const handleNativeShareToFacebook = async () => {
    if (!postText.trim()) return;
    try {
      await navigator.clipboard.writeText(postText);
    } catch {
      // ignore
    }

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        const shareData: ShareData = {
          title: `${settings.storeName} — ${searchKeyword}`,
          text: postText,
        };
        if (activePhotos.length > 0 && navigator.canShare) {
          const files: File[] = [];
          for (let i = 0; i < Math.min(activePhotos.length, 6); i++) {
            try {
              const resp = await fetch(activePhotos[i]);
              const blob = await resp.blob();
              const ext = blob.type.includes('png') ? 'png' : 'jpg';
              files.push(new File([blob], `dien-may-${i + 1}.${ext}`, { type: blob.type || 'image/jpeg' }));
            } catch {
              // ignore individual image fetch failure
            }
          }
          if (files.length > 0 && navigator.canShare({ files })) {
            shareData.files = files;
          }
        }
        await navigator.share(shareData);
        setActionHint('Đã mở bảng chia sẻ Android (chọn Facebook -> Nhóm của bạn, nội dung chữ đã copy sẵn).');
        return;
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }

    window.open('https://www.facebook.com/groups/', '_blank', 'noopener,noreferrer');
    setActionHint('Đã copy sẵn nội dung & mở danh sách Nhóm Facebook của bạn để dán đăng.');
  };

  const handleDownloadAllPhotos = () => {
    activePhotos.forEach((src, i) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = src;
        a.download = `sp_${i + 1}.jpg`;
        a.click();
      }, i * 180);
    });
    setActionHint(`Đang tải ${activePhotos.length} ảnh sản phẩm về máy để bạn đính kèm khi đăng nhóm Facebook.`);
  };

  const selectedSavedGroups = savedGroups.filter((g) => g.selected);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Step 1: Connect Facebook Account + Linked Sales Groups */}
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Facebook className="w-5 h-5 text-amber-700 dark:text-[#FACC15]" />
              <span>1. Kết nối ứng dụng Facebook &amp; Các nhóm bán hàng liên kết</span>
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Đăng nhập tài khoản Facebook (OAuth) hoặc lưu sẵn danh sách Nhóm bán hàng để đẩy 10 máy nhanh chóng
            </p>
          </div>

          {fbUser ? (
            <div className="flex items-center gap-2.5 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-amber-500/50 dark:border-[#FACC15]/40 px-3 py-2 shrink-0">
              {fbUser.avatarUrl && (
                <img
                  src={fbUser.avatarUrl}
                  alt={fbUser.name}
                  className="w-7 h-7 rounded-full object-cover"
                />
              )}
              <div className="text-xs">
                <div className="font-bold text-zinc-900 dark:text-white">{fbUser.name}</div>
                <div className="text-[11px] text-amber-700 dark:text-[#FACC15]">Đã kết nối Facebook</div>
              </div>
              <button
                type="button"
                onClick={handleDisconnectFacebook}
                className="ml-1 p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400"
                title="Ngắt kết nối Facebook"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConnectFacebook}
              disabled={fbConnecting}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs font-extrabold text-zinc-950 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {fbConnecting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Facebook className="w-4 h-4" />
              )}
              <span>{fbConnecting ? 'Đang kết nối...' : 'Kết nối Facebook'}</span>
            </button>
          )}
        </div>

        {fbStatusMsg && (
          <div className="rounded-xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-yellow-200 space-y-1">
            <div>{fbStatusMsg}</div>
            {!fbConfigured && fbCallbackUrl && (
              <div className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono break-all">
                Callback URL cho Meta App: {fbCallbackUrl}
              </div>
            )}
          </div>
        )}

        {/* OAuth Fetched Pages / Groups */}
        {oauthTargets.length > 0 && (
          <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-amber-700 dark:text-[#FACC15]">
              Trang / Nhóm đồng bộ từ tài khoản Facebook ({oauthTargets.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {oauthTargets.map((t) => {
                const checked = selectedOauthIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setSelectedOauthIds((prev) =>
                        prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                      )
                    }
                    className={`min-h-[46px] text-left rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition ${
                      checked
                        ? 'border-[#FACC15] bg-amber-50 dark:bg-yellow-500/10 text-zinc-900 dark:text-white'
                        : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{t.name}</div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                        {t.targetType === 'page' ? 'Fanpage · Đăng API trực tiếp' : 'Nhóm FB'}
                      </div>
                    </div>
                    <div
                      className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                        checked ? 'bg-[#FACC15] text-zinc-950' : 'border border-zinc-300 dark:border-zinc-600'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Saved Facebook Sales Groups Manager */}
        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>Danh sách Nhóm bán hàng Facebook đã liên kết ({savedGroups.length})</span>
            </div>
            {savedGroups.length > 0 && (
              <span className="text-[11px] text-amber-700 dark:text-[#FACC15] font-semibold">
                Đã chọn {selectedSavedGroups.length}/{savedGroups.length} nhóm
              </span>
            )}
          </div>

          <form onSubmit={handleAddGroupLink} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Tên nhóm (VD: Chợ Điện Máy HCM)"
              className="sm:col-span-4 min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
            />
            <div className="sm:col-span-6 relative">
              <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={newGroupUrl}
                onChange={(e) => setNewGroupUrl(e.target.value)}
                placeholder="Dán link nhóm: https://www.facebook.com/groups/..."
                className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-8 pr-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="sm:col-span-2 min-h-[42px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3 text-xs font-extrabold text-zinc-950 inline-flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Lưu nhóm</span>
            </button>
          </form>

          {groupFormError && (
            <div className="text-xs text-red-600 dark:text-red-400 font-medium">{groupFormError}</div>
          )}

          {savedGroups.length === 0 ? (
            <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-dashed border-zinc-300 dark:border-zinc-700 p-3.5 text-xs text-zinc-600 dark:text-zinc-400">
              Chưa có nhóm bán hàng nào được lưu. Dán link các nhóm Facebook bạn hay đăng (VD: Chợ đồ cũ, Hội điện máy khu vực...) vào ô trên để lưu cố định trên máy.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {savedGroups.map((grp) => (
                <div
                  key={grp.id}
                  className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${
                    grp.selected
                      ? 'border-[#FACC15] bg-amber-50 dark:bg-yellow-500/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleGroupSelected(grp.id)}
                    className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                  >
                    <div
                      className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                        grp.selected
                          ? 'bg-[#FACC15] text-zinc-950'
                          : 'border border-zinc-300 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-900'
                      }`}
                    >
                      {grp.selected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{grp.name}</div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                        {grp.lastPostedAt ? `✓ Đã mở đăng lúc ${grp.lastPostedAt}` : grp.url}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSavedGroup(grp.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                    aria-label={`Xóa nhóm ${grp.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Step 2 & Step 3: Auto-Search 10 Products + Compose & Publish */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Auto-Search Top 10 Products */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                2. Tìm &amp; chọn sản phẩm trong kho
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Hiển thị tất cả sản phẩm khớp ({matchingProducts.length} SP) — chọn bao nhiêu máy tùy thích
              </p>
            </div>
            <span className="text-xs font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums whitespace-nowrap">
              Đã chọn {selectedProducts.length}/{matchingProducts.length}
            </span>
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder="VD: máy giặt, tivi samsung, tủ lạnh..."
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-10 pr-3 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => autoPickTop10(searchKeyword)}
              className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3 text-xs font-extrabold text-zinc-950 whitespace-nowrap shrink-0"
            >
              Lấy 10 SP
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {QUICK_KEYWORDS.map((kw) => {
                const active = normalizeText(searchKeyword) === normalizeText(kw);
                return (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => setSearchKeyword(kw)}
                    className={`min-h-[34px] rounded-xl px-3 py-1 text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                        : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    {kw}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedProductIds(matchingProducts.map((p) => p.id))}
                className="text-[11px] font-bold text-amber-700 dark:text-[#FACC15] hover:underline"
              >
                Chọn hết ({matchingProducts.length})
              </button>
              <span className="text-zinc-700">|</span>
              <button
                type="button"
                onClick={() => setSelectedProductIds([])}
                className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                Bỏ chọn
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
            {matchingProducts.length === 0 ? (
              <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-5 text-center text-xs text-zinc-600 dark:text-zinc-400">
                Không tìm thấy sản phẩm nào khớp từ khóa "{searchKeyword}" trong kho.
              </div>
            ) : (
              matchingProducts.map((p) => {
                const isPicked = selectedProductIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProductPick(p.id)}
                    className={`w-full text-left rounded-xl border p-2.5 flex items-center gap-3 transition min-h-[68px] ${
                      isPicked
                        ? 'border-[#FACC15] bg-amber-50 dark:bg-yellow-500/10'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22] hover:border-zinc-400 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 overflow-hidden shrink-0">
                      {p.photos[0] ? (
                        <img
                          src={p.photos[0]}
                          alt={p.model}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : null}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{p.model}</div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                        Tồn: {p.quantity} · BH {p.warrantyMonths}T
                      </div>
                      <div className="text-xs font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums">
                        {formatVND(p.intendedPrice)}
                      </div>
                    </div>
                    <div
                      className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                        isPicked
                          ? 'bg-[#FACC15] text-zinc-950'
                          : 'border border-zinc-300 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-900'
                      }`}
                    >
                      {isPicked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Post Preview, AI Polish, Photos & Batch Group Posting */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                3. Bài đăng nhóm Facebook ({selectedProducts.length} máy)
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Tự động gom danh sách máy + giá + liên hệ {settings.storeName} sẵn sàng đăng
              </p>
            </div>
            <button
              type="button"
              onClick={handlePolishWithAI}
              disabled={aiPolishing || selectedProducts.length === 0}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/60 dark:border-[#FACC15]/50 bg-zinc-50 dark:bg-[#1C1C22] hover:bg-zinc-200 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-[#FACC15] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {aiPolishing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{aiPolishing ? 'AI đang viết...' : 'Viết hay hơn bằng AI'}</span>
            </button>
          </div>

          {/* Format switcher + style + promo */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5 bg-zinc-100 dark:bg-[#09090B] p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setPostStyle('simple')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                  postStyle === 'simple' ? 'bg-[#FACC15] text-zinc-950' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Đơn giản (4 dòng)
              </button>
              <button
                type="button"
                onClick={() => setPostStyle('detailed')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                  postStyle === 'detailed' ? 'bg-[#FACC15] text-zinc-950' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Quảng cáo chi tiết
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-zinc-100 dark:bg-[#09090B] p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setPostFormat('batch_10')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                  postFormat === 'batch_10' ? 'bg-[#FACC15] text-zinc-950' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Gom 1 bài ({selectedProducts.length} máy)
              </button>
              <button
                type="button"
                onClick={() => setPostFormat('single_step')}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
                  postFormat === 'single_step' ? 'bg-[#FACC15] text-zinc-950' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Đăng từng máy lẻ
              </button>
            </div>

            {postStyle === 'detailed' && (
              <PromoPresetSelector value={promoNote} onChange={setPromoNote} />
            )}
          </div>

          {postFormat === 'single_step' && selectedProducts.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 px-3 py-2">
              <button
                type="button"
                onClick={() => setSingleIndex((i) => Math.max(0, i - 1))}
                disabled={singleIndex <= 0}
                className="min-h-[36px] px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 text-xs font-bold text-zinc-900 dark:text-white disabled:opacity-40 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" />
                Máy trước
              </button>
              <span className="text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums truncate">
                Máy {Math.min(singleIndex + 1, selectedProducts.length)}/{selectedProducts.length}:{' '}
                {selectedProducts[Math.min(singleIndex, selectedProducts.length - 1)]?.model}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSingleIndex((i) => Math.min(selectedProducts.length - 1, i + 1))
                }
                disabled={singleIndex >= selectedProducts.length - 1}
                className="min-h-[36px] px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 text-xs font-bold text-zinc-900 dark:text-white disabled:opacity-40 inline-flex items-center gap-1"
              >
                Máy tiếp
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <textarea
            rows={10}
            value={postText}
            onChange={(e) => setPostText(e.target.value)}
            placeholder="Chọn sản phẩm bên trái để hệ thống tự tạo nội dung đăng nhóm Facebook..."
            className="w-full rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 px-3.5 py-3 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 leading-relaxed focus:border-[#FACC15] focus:outline-none"
          />

          {/* Photos preview strip */}
          {activePhotos.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Ảnh đính kèm ({activePhotos.length} ảnh đại diện sản phẩm)</span>
                <button
                  type="button"
                  onClick={handleDownloadAllPhotos}
                  className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-[#FACC15] hover:underline"
                >
                  <Download className="w-3.5 h-3.5" />
                  Tải {activePhotos.length} ảnh về máy
                </button>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {activePhotos.map((src, idx) => (
                  <div
                    key={idx}
                    className="aspect-square rounded-lg overflow-hidden border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900"
                  >
                    <img src={src} alt="" className="w-full h-full object-cover" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {actionHint && (
            <div className="rounded-xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/30 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:text-yellow-200">
              {actionHint}
            </div>
          )}

          {/* Direct Graph API Publish Button (when Facebook OAuth connected & Page selected) */}
          {fbSessionToken && selectedOauthIds.length > 0 && (
            <button
              type="button"
              onClick={handlePublishDirectToFacebook}
              disabled={publishingApi || !postText.trim()}
              className="w-full min-h-[48px] rounded-xl bg-[#1877F2] hover:bg-blue-600 text-white text-sm font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {publishingApi ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>
                {publishingApi
                  ? 'Đang đăng trực tiếp lên Facebook...'
                  : `Đăng ngay lên ${selectedOauthIds.length} Trang/Nhóm đã kết nối Facebook`}
              </span>
            </button>
          )}

          {publishResults.length > 0 && (
            <div className="space-y-1.5">
              {publishResults.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                    r.ok
                      ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                      : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-200'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      <strong>{r.name}:</strong> {r.message}
                    </span>
                  </span>
                  {r.postUrl && (
                    <a
                      href={r.postUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-amber-700 dark:text-[#FACC15] font-bold hover:underline shrink-0"
                    >
                      Xem bài
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Android App Share + Copy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={async () => {
                if (!postText.trim()) return;
                await navigator.clipboard.writeText(postText).catch(() => {});
                setActionHint('Đã copy toàn bộ bài đăng ' + selectedProducts.length + ' sản phẩm!');
              }}
              disabled={!postText.trim()}
              className="min-h-[46px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] text-zinc-900 dark:text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Copy className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>Copy Bài ({selectedProducts.length} SP)</span>
            </button>

            <button
              type="button"
              onClick={handleNativeShareToFacebook}
              disabled={!postText.trim()}
              className="min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 text-xs font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Share2 className="w-4 h-4" />
              <span>Chia sẻ sang App Facebook (Kèm ảnh)</span>
            </button>
          </div>

          {/* 1-Tap Queue for Selected Linked Facebook Groups */}
          {selectedSavedGroups.length > 0 && (
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                Bấm từng nhóm bên dưới để tự Copy bài &amp; Mở thẳng vào Nhóm trên Facebook:
              </div>
              <div className="space-y-2">
                {selectedSavedGroups.map((grp) => (
                  <div
                    key={grp.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{grp.name}</div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                        {grp.lastPostedAt ? `✓ Đã mở đăng lúc ${grp.lastPostedAt}` : 'Chưa đăng lượt này'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyAndOpenGroup(grp)}
                      disabled={!postText.trim()}
                      className="min-h-[38px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3 py-1.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-40"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Copy &amp; Mở Nhóm</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
