import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Search,
  Share2,
  Sparkles,
  Store,
  Users,
} from 'lucide-react';
import { getProductConditionLabel, ProductItem, SecuritySettings } from '../types/inventory';
import { formatVND, normalizeVietnameseText } from '../utils/format';
import { FacebookGroupsModule } from './FacebookGroupsModule';
import { PromoPresetSelector } from './PromoPresetSelector';

interface SocialMarketingViewProps {
  products: ProductItem[];
  settings: SecuritySettings;
  onGoToStoreSettings: () => void;
}

export const SocialMarketingView: React.FC<SocialMarketingViewProps> = ({
  products,
  settings,
  onGoToStoreSettings,
}) => {
  const [marketingMode, setMarketingMode] = useState<'groups' | 'single'>('groups');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Tất cả');
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(products[0] || null);
  const [customModel, setCustomModel] = useState('');
  const [customCondition, setCustomCondition] = useState('Mới 100%');
  const [customPrice, setCustomPrice] = useState('');
  const [customAddress, setCustomAddress] = useState(settings.storeAddress || '');
  const [useCustomMode, setUseCustomMode] = useState(products.length === 0);

  const [postStyle, setPostStyle] = useState<'simple' | 'detailed'>('simple');
  const [platform, setPlatform] = useState<'facebook' | 'zalo'>('facebook');
  const [promoNote, setPromoNote] = useState(
    'Miễn phí giao hàng nhanh nội thành TP.HCM · Kiểm tra máy chạy êm, test kỹ trước khi thanh toán'
  );
  const [generatedPost, setGeneratedPost] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareHint, setShareHint] = useState('');

  const allGoods = useMemo(
    () =>
      products
        .filter((p) => p.assetType === 'hang_hoa' || p.assetType === 'hang_doi_tac')
        .sort((a, b) => {
          if (a.quantity > 0 && b.quantity === 0) return -1;
          if (a.quantity === 0 && b.quantity > 0) return 1;
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [products]
  );

  const productCategories = useMemo(() => {
    const set = new Set<string>();
    allGoods.forEach((p) => set.add(p.category));
    return ['Tất cả', ...Array.from(set)];
  }, [allGoods]);

  const filteredProducts = useMemo(() => {
    const q = normalizeVietnameseText(searchQuery.trim());
    return allGoods.filter((p) => {
      if (categoryFilter !== 'Tất cả' && p.category !== categoryFilter) return false;
      if (!q) return true;
      const hay = normalizeVietnameseText(
        `${p.model} ${p.category} ${p.supplier} ${p.partnerName || ''} ${p.description} ${p.serials
          .map((s) => s.serial)
          .join(' ')}`
      );
      return hay.includes(q);
    });
  }, [allGoods, categoryFilter, searchQuery]);

  const handleGeneratePost = async () => {
    setErrorMsg('');
    setShareHint('');
    setCopied(false);

    const modelName = useCustomMode ? customModel.trim() : selectedProduct?.model || '';
    if (!modelName) {
      setErrorMsg('Vui lòng tìm chọn sản phẩm trong kho hoặc nhập tên sản phẩm.');
      return;
    }

    const priceFormatted = useCustomMode
      ? customPrice.trim() || 'Giá siêu tốt — Liên hệ'
      : selectedProduct
      ? formatVND(selectedProduct.intendedPrice)
      : '';

    const conditionLabel = useCustomMode
      ? customCondition.trim() || 'Mới 100%'
      : customCondition.trim() || getProductConditionLabel(selectedProduct?.condition);

    const effectiveAddress = (customAddress || settings.storeAddress || settings.storeName || '').trim();

    setLoading(true);
    try {
      const res = await fetch('/api/ai/generate-social-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelName,
          category: useCustomMode ? 'Điện máy' : selectedProduct?.category,
          conditionLabel,
          priceFormatted,
          description: postStyle === 'simple' || useCustomMode ? '' : selectedProduct?.description,
          warrantyMonths: useCustomMode ? 24 : selectedProduct?.warrantyMonths,
          platform,
          postStyle,
          promoNote: postStyle === 'simple' ? '' : promoNote.trim(),
          storeName: settings.storeName,
          ownerName: settings.ownerName,
          storePhone: settings.storePhone,
          storeAddress: effectiveAddress,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Không tạo được bài viết AI.');
        return;
      }
      setGeneratedPost(data.postText || '');
    } catch {
      setErrorMsg('Không kết nối được máy chủ AI. Kiểm tra mạng và thử lại.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPost = async () => {
    if (!generatedPost.trim()) return;
    try {
      await navigator.clipboard.writeText(generatedPost);
      setCopied(true);
      setShareHint('Đã sao chép bài viết — sẵn sàng dán lên Zalo hoặc Facebook!');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setShareHint('Vui lòng bôi đen nội dung trong ô và chọn Sao chép.');
    }
  };

  const handleNativeShare = async () => {
    if (!generatedPost.trim()) return;
    setShareHint('');

    // Copy to clipboard automatically as a fallback helper because Facebook/Zalo Android sometimes strip share text
    try {
      await navigator.clipboard.writeText(generatedPost);
    } catch {
      // ignore clipboard errors inside non-focused frames
    }

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        const shareData: ShareData = {
          title: selectedProduct?.model || settings.storeName,
          text: generatedPost,
        };

        // Try attaching primary product photo if available
        const primaryPhoto = !useCustomMode ? selectedProduct?.photos[0] : undefined;
        if (primaryPhoto && navigator.canShare) {
          try {
            const resp = await fetch(primaryPhoto);
            const blob = await resp.blob();
            const ext = blob.type.includes('png') ? 'png' : 'jpg';
            const file = new File([blob], `san-pham.${ext}`, { type: blob.type || 'image/jpeg' });
            if (navigator.canShare({ files: [file] })) {
              shareData.files = [file];
            }
          } catch {
            // fallback to text-only share
          }
        }

        await navigator.share(shareData);
        setShareHint('Đã mở bảng chia sẻ hệ thống (Zalo, Facebook, Messenger...).');
        return;
      } catch (err: unknown) {
        const e = err as { name?: string };
        if (e?.name === 'AbortError') return;
      }
    }

    setShareHint('Đã copy sẵn bài viết! Bạn bấm nút Mở Facebook hoặc Mở Zalo bên dưới rồi Dán để đăng.');
  };

  const handleOpenTargetApp = async (target: 'facebook' | 'zalo') => {
    if (generatedPost.trim()) {
      try {
        await navigator.clipboard.writeText(generatedPost);
        setCopied(true);
      } catch {
        // ignore
      }
    }
    const url = target === 'facebook' ? 'https://www.facebook.com/' : 'https://zalo.me/';
    window.open(url, '_blank', 'noopener,noreferrer');
    setShareHint(
      `Đã copy nội dung bài viết và mở ${target === 'facebook' ? 'Facebook' : 'Zalo'} — bạn chỉ cần bấm Dán (Paste) để đăng bài!`
    );
  };

  const handleDownloadPhoto = (src: string, idx: number) => {
    const a = document.createElement('a');
    a.href = src;
    a.download = `${(selectedProduct?.model || 'san-pham').replace(/\s+/g, '_')}_anh${idx + 1}.jpg`;
    a.click();
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Mode Switcher: Batch Facebook Groups (10 SP) vs Single AI Post (Zalo/FB) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMarketingMode('groups')}
          className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold border transition whitespace-nowrap ${
            marketingMode === 'groups'
              ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
              : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Kết nối &amp; Đăng Nhóm Facebook (Chọn SP kho)</span>
        </button>
        <button
          type="button"
          onClick={() => setMarketingMode('single')}
          className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold border transition whitespace-nowrap ${
            marketingMode === 'single'
              ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
              : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>AI Viết Bài Lẻ (Zalo / Facebook)</span>
        </button>
      </div>

      {marketingMode === 'groups' ? (
        <FacebookGroupsModule products={products} settings={settings} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Product Search & Settings */}
          <div className="lg:col-span-5 space-y-5">
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">1. Tìm sản phẩm để đăng bán</h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Chọn sản phẩm trong kho hoặc nhập tên máy bất kỳ
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUseCustomMode((v) => !v)}
              className="rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-amber-600 dark:text-yellow-400 whitespace-nowrap"
            >
              {useCustomMode ? 'Chọn từ kho' : 'Nhập tay SP'}
            </button>
          </div>

          {!useCustomMode ? (
            <>
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Gõ tên Tivi, Máy giặt, Model, Serial cần đăng..."
                    className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                  />
                </div>

                {productCategories.length > 1 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {productCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-bold border transition whitespace-nowrap shrink-0 ${
                          categoryFilter === cat
                            ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                            : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}

                <div className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                  Hiển thị <strong className="text-amber-700 dark:text-[#FACC15]">{filteredProducts.length}</strong> / {allGoods.length} sản phẩm trong kho
                </div>
              </div>

              <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                {filteredProducts.length === 0 ? (
                  <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-4 text-center text-xs text-zinc-600 dark:text-zinc-400">
                    Không tìm thấy sản phẩm nào khớp trong kho.
                  </div>
                ) : (
                  filteredProducts.map((p) => {
                    const active = selectedProduct?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedProduct(p);
                          setCustomCondition(getProductConditionLabel(p.condition));
                        }}
                        className={`w-full text-left rounded-xl border p-2.5 flex items-center gap-3 transition min-h-[68px] ${
                          active
                            ? 'border-[#FACC15] bg-amber-50 dark:bg-yellow-500/10'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22] hover:border-zinc-400 dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="w-14 h-12 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-hidden shrink-0">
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
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">
                            {getProductConditionLabel(p.condition)} · Tồn {p.quantity} · BH {p.warrantyMonths}T
                          </div>
                          <div className="text-xs font-bold text-amber-700 dark:text-[#FACC15] mt-0.5 tabular-nums">
                            {formatVND(p.intendedPrice)}
                          </div>
                        </div>
                        {active && (
                          <div className="w-5 h-5 rounded-full bg-[#FACC15] text-zinc-950 flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Tên / Model sản phẩm
                </label>
                <input
                  type="text"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="VD: Tivi Sony 55 inch 4K KD-55X75K"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Giá bán (VNĐ)
                </label>
                <input
                  type="text"
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                  placeholder="VD: 10.900.000đ"
                  className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-amber-700 dark:text-[#FACC15] font-semibold placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Tình trạng & Địa chỉ gọn (luôn chỉnh nhanh được) */}
          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Tình trạng máy
              </label>
              <div className="flex flex-wrap gap-1.5 mb-1.5">
                {['Mới 100%', 'Hàng trưng bày', 'Hàng lướt 99%', 'Hàng cũ'].map((cond) => (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => setCustomCondition(cond)}
                    className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold border transition ${
                      customCondition === cond
                        ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                        : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                    }`}
                  >
                    {cond}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={customCondition}
                onChange={(e) => setCustomCondition(e.target.value)}
                placeholder="VD: Mới 100% nguyên thùng / Đã qua sử dụng 95%"
                className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Địa chỉ đăng bài
              </label>
              <input
                type="text"
                value={customAddress}
                onChange={(e) => setCustomAddress(e.target.value)}
                placeholder="VD: 334 Phú Định, P. Phú Định, HCM"
                className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* Platform, Style & Store Contact Preview */}
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
          <h2 className="text-base font-bold text-zinc-900 dark:text-white">2. Kiểu bài đăng &amp; Nền tảng</h2>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPostStyle('simple')}
              className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-extrabold border transition ${
                postStyle === 'simple'
                  ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                  : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              Đơn giản (4 dòng)
            </button>
            <button
              type="button"
              onClick={() => setPostStyle('detailed')}
              className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-bold border transition ${
                postStyle === 'detailed'
                  ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                  : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              Quảng cáo chi tiết
            </button>
          </div>

          {postStyle === 'simple' ? (
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              AI chỉ tạo đúng 4 thông tin gọn: <strong>Model · Tình trạng · Giá · Địa chỉ</strong>, không viết dài dòng.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPlatform('facebook')}
                  className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-bold border transition ${
                    platform === 'facebook'
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  Bài đăng Facebook
                </button>
                <button
                  type="button"
                  onClick={() => setPlatform('zalo')}
                  className={`min-h-[42px] rounded-xl px-3 py-2 text-xs font-bold border transition ${
                    platform === 'zalo'
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-600'
                  }`}
                >
                  Bài đăng Zalo
                </button>
              </div>

              <PromoPresetSelector value={promoNote} onChange={setPromoNote} />

              <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-amber-600 dark:text-yellow-400 flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5" />
                    Thông tin chèn cuối bài:
                  </span>
                  <button
                    type="button"
                    onClick={onGoToStoreSettings}
                    className="text-[11px] font-semibold text-amber-700 dark:text-yellow-300 hover:underline"
                  >
                    Sửa liên hệ
                  </button>
                </div>
                <div className="text-zinc-800 dark:text-zinc-200 font-semibold">{settings.storeName}</div>
                {settings.ownerName && (
                  <div className="text-zinc-600 dark:text-zinc-400">Chủ shop: {settings.ownerName}</div>
                )}
                <div className="text-zinc-700 dark:text-zinc-300 tabular-nums">SĐT / Zalo: {settings.storePhone}</div>
                <div className="text-zinc-600 dark:text-zinc-400">{settings.storeAddress}</div>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={handleGeneratePost}
            disabled={loading}
            className="w-full min-h-[50px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 text-sm font-extrabold flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI đang tạo bài...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>{postStyle === 'simple' ? 'AI Tạo Bài Đơn Giản Ngay' : 'AI Tạo Bài Quảng Cáo Ngay'}</span>
              </>
            )}
          </button>

          {errorMsg && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-200">
              {errorMsg}
            </div>
          )}
        </section>
      </div>

      {/* Right: Generated Post, Copy & Share to Zalo/FB */}
      <div className="lg:col-span-7 space-y-5">
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">3. Nội dung bài đăng &amp; Chia sẻ</h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                Chỉnh sửa trực tiếp nếu muốn rồi bấm Copy hoặc Chia sẻ lên Zalo / Facebook
              </p>
            </div>
            <button
              type="button"
              onClick={handleNativeShare}
              disabled={!generatedPost.trim()}
              title="Chia sẻ nhanh"
              aria-label="Chia sẻ bài viết"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] text-amber-700 dark:text-[#FACC15] flex items-center justify-center disabled:opacity-40"
            >
              <Share2 className="w-5 h-5" />
            </button>
          </div>

          <textarea
            rows={13}
            value={generatedPost}
            onChange={(e) => setGeneratedPost(e.target.value)}
            placeholder="Bấm 'AI Tạo Bài Quảng Cáo Ngay' ở bên cạnh để AI tự viết bài đăng bán hàng kèm thông số, giá bán và thông tin liên hệ Điện Máy Siêu Rẻ..."
            className="w-full rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 px-4 py-3 text-sm text-zinc-900 dark:text-zinc-100 leading-relaxed placeholder:text-zinc-600 focus:border-[#FACC15] focus:outline-none"
          />

          {shareHint && (
            <div className="rounded-xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/30 px-3.5 py-2 text-xs font-medium text-amber-700 dark:text-yellow-300">
              {shareHint}
            </div>
          )}

          {/* Copy + Share Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopyPost}
              disabled={!generatedPost.trim()}
              className="min-h-[48px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-40 transition active:scale-[0.98]"
            >
              {copied ? <Check className="w-4 h-4 stroke-[2.5]" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Đã Copy Bài Viết!' : 'Copy Bài Đăng'}</span>
            </button>

            <button
              type="button"
              onClick={handleNativeShare}
              disabled={!generatedPost.trim()}
              className="min-h-[48px] rounded-xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40 transition active:scale-[0.98]"
            >
              <Share2 className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>Chia sẻ qua App (Zalo / FB)</span>
            </button>
          </div>

          {/* Direct App Links */}
          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleOpenTargetApp('facebook')}
              className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-yellow-500/50 px-3 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>Mở Facebook để dán đăng</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenTargetApp('zalo')}
              className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-yellow-500/50 px-3 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>Mở Zalo để dán đăng</span>
            </button>
          </div>

          {/* Product Photos Ready to Save for Posting */}
          {!useCustomMode && selectedProduct && selectedProduct.photos.length > 0 && (
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                Ảnh sản phẩm đính kèm (chạm để tải ảnh về đăng kèm bài):
              </div>
              <div className="grid grid-cols-5 gap-2">
                {selectedProduct.photos.map((photo, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleDownloadPhoto(photo, idx)}
                    className="group relative aspect-square rounded-xl overflow-hidden border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900"
                    title="Tải ảnh này"
                  >
                    <img src={photo} alt="" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                      <Download className="w-4 h-4 text-[#FACC15]" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
      )}
    </div>
  );
};
