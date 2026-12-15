import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  getProductConditionLabel,
  PublicCatalogItem,
  PublicCatalogPayload,
  STORE_LOGO_PATH,
} from '../types/inventory';
import { formatVND } from '../utils/format';

interface PublicCatalogViewProps {
  previewCatalog?: PublicCatalogPayload | null;
  onClosePreview?: () => void;
}

export const PublicCatalogView: React.FC<PublicCatalogViewProps> = ({
  previewCatalog,
  onClosePreview,
}) => {
  const [catalog, setCatalog] = useState<PublicCatalogPayload | null>(previewCatalog ?? null);
  const [loading, setLoading] = useState(!previewCatalog);
  const [selectedCategory, setSelectedCategory] = useState<string>('Tất cả');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeItem, setActiveItem] = useState<PublicCatalogItem | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  useEffect(() => {
    if (previewCatalog) {
      setCatalog(previewCatalog);
      setLoading(false);
      return;
    }

    let cancelled = false;
    fetch('/api/public-catalog')
      .then((res) => res.json())
      .then((data: { catalog?: PublicCatalogPayload | null }) => {
        if (!cancelled) {
          setCatalog(data.catalog || null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCatalog(null);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [previewCatalog]);

  const categories = useMemo(() => {
    if (!catalog) return [];
    return Array.from(new Set(catalog.items.map((i) => i.category).filter(Boolean)));
  }, [catalog]);

  const filteredItems = useMemo(() => {
    if (!catalog) return [];
    const q = searchQuery.trim().toLowerCase();
    return catalog.items.filter((item) => {
      if (selectedCategory !== 'Tất cả' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.model.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [catalog, selectedCategory, searchQuery]);

  const primaryPhoneDigits = useMemo(() => {
    const phone = catalog?.storePhone || '09.33333.253';
    const first = phone.split('-')[0] || phone;
    return first.replace(/\D/g, '');
  }, [catalog?.storePhone]);

  const isAirConditioner = (item: PublicCatalogItem) =>
    /máy lạnh|may lanh|điều hòa|dieu hoa/i.test(`${item.category} ${item.model}`);

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-50 text-zinc-900 flex items-center justify-center p-6">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-zinc-700">
          <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
          <span>Đang tải danh mục sản phẩm...</span>
        </div>
      </div>
    );
  }

  if (!catalog || catalog.items.length === 0) {
    return (
      <div className="min-h-screen bg-zinc-50 text-zinc-900 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-zinc-200 p-6 text-center space-y-3 shadow-sm">
          <Package className="w-10 h-10 text-zinc-400 mx-auto" />
          <h1 className="text-lg font-extrabold text-zinc-900">
            Cửa hàng đang cập nhật bảng giá
          </h1>
          <p className="text-sm text-zinc-600">
            Chủ cửa hàng chưa xuất bản sản phẩm lên trang công khai hoặc hiện đang cập nhật hàng mới.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-2">
            <a
              href="tel:0933333253"
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-zinc-950 text-[#FACC15] px-4 py-2 text-xs font-extrabold"
            >
              <Phone className="w-4 h-4" />
              <span>Gọi Hotline 09.33333.253</span>
            </a>
            {onClosePreview && (
              <button
                type="button"
                onClick={onClosePreview}
                className="min-h-[42px] rounded-xl border border-zinc-300 px-4 py-2 text-xs font-bold text-zinc-700"
              >
                Quay lại quản lý
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Storefront Header (3-zone Top Bar) */}
      <header className="sticky top-0 z-30 bg-zinc-950 text-white border-b border-zinc-800 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto h-16 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <img
              src={catalog.storeLogo || STORE_LOGO_PATH}
              alt={catalog.storeName}
              className="w-8 h-8 rounded-full object-cover border border-[#FACC15]"
              referrerPolicy="no-referrer"
            />
            <span className="text-base sm:text-lg font-extrabold tracking-tight text-[#FACC15]">
              {catalog.storeName}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-5 text-xs font-semibold text-zinc-300 overflow-x-auto">
            {['Tất cả', ...categories.slice(0, 4)].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`py-2 border-b-2 transition whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'border-[#FACC15] text-[#FACC15]'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {onClosePreview && (
              <button
                type="button"
                onClick={onClosePreview}
                className="min-h-[38px] rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-[#FACC15] whitespace-nowrap"
              >
                Đóng xem trước
              </button>
            )}
            {primaryPhoneDigits && (
              <a
                href={`tel:${primaryPhoneDigits}`}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3.5 py-1.5 text-xs font-extrabold text-zinc-950 whitespace-nowrap tabular-nums"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{catalog.storePhone.split('-')[0].trim()}</span>
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Storefront Hero Banner */}
        <section className="rounded-2xl bg-zinc-950 text-white p-5 sm:p-7 border border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-white text-balance">
              {catalog.headline}
            </h1>
            {catalog.introText && (
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                {catalog.introText}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#FACC15]" />
                {catalog.storeAddress}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Phone className="w-3.5 h-3.5 text-[#FACC15]" />
                {catalog.storePhone}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {primaryPhoneDigits && (
              <a
                href={`https://zalo.me/${primaryPhoneDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs sm:text-sm font-extrabold text-zinc-950 whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Nhắn Zalo tư vấn ngay</span>
              </a>
            )}
            {catalog.googleSiteUrl && !onClosePreview && (
              <a
                href={catalog.googleSiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:border-[#FACC15] px-4 py-2 text-xs font-bold text-zinc-200 whitespace-nowrap"
              >
                <span>Google Site cửa hàng</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </section>

        {/* Search & Category Filter */}
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên máy, hãng, công suất..."
                className="w-full min-h-[44px] rounded-xl bg-white border border-slate-200 pl-10 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="text-xs font-semibold text-slate-500 tabular-nums">
              Hiển thị {filteredItems.length} / {catalog.items.length} sản phẩm
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {['Tất cả', ...categories].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-zinc-950 text-[#FACC15] border-zinc-950'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </section>

        {/* Uniform Product Grid */}
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-700">
              Không tìm thấy sản phẩm khớp với từ khóa "{searchQuery}".
            </p>
            <p className="text-xs text-slate-500">
              Liên hệ trực tiếp {catalog.storePhone} để cửa hàng kiểm tra kho và báo giá nhanh.
            </p>
          </div>
        ) : (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredItems.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl bg-white border border-slate-200 overflow-hidden flex flex-col hover:shadow-md transition"
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveItem(item);
                    setActivePhotoIndex(0);
                  }}
                  className="aspect-[4/3] w-full bg-slate-100 overflow-hidden relative text-left"
                >
                  {item.photos[0] ? (
                    <img
                      src={item.photos[0]}
                      alt={item.model}
                      className="w-full h-full object-cover hover:scale-[1.02] transition duration-200"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-400 px-4 text-center">
                      <Package className="w-8 h-8" />
                      <span className="text-xs font-semibold text-slate-500">{item.category}</span>
                    </div>
                  )}
                </button>

                <div className="p-4 flex-1 flex flex-col gap-2">
                  <div className="text-xs text-slate-500 font-medium truncate">
                    {item.category} · {getProductConditionLabel(item.condition)} · BH{' '}
                    {item.warrantyMonths} tháng
                    {item.quantity > 0 ? ' · Còn hàng' : ' · Đặt hàng'}
                  </div>

                  <h2 className="text-base font-bold text-slate-900 line-clamp-2 leading-snug">
                    {item.model}
                  </h2>

                  {item.description && (
                    <p className="text-xs text-slate-600 line-clamp-3 whitespace-pre-line">
                      {item.description}
                    </p>
                  )}

                  <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="text-base font-extrabold text-amber-700 tabular-nums">
                      {catalog.showPrices && item.intendedPrice > 0
                        ? formatVND(item.intendedPrice)
                        : 'Liên hệ báo giá'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveItem(item);
                        setActivePhotoIndex(0);
                      }}
                      className="min-h-[38px] rounded-xl bg-zinc-950 hover:bg-zinc-800 px-3.5 py-1.5 text-xs font-bold text-[#FACC15] whitespace-nowrap"
                    >
                      Xem chi tiết
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 px-4 sm:px-6 py-5 mt-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            <strong className="text-slate-800">{catalog.storeName}</strong> · {catalog.storeAddress}
          </div>
          <div className="tabular-nums">
            Hotline / Zalo: <strong className="text-slate-800">{catalog.storePhone}</strong>
          </div>
        </div>
      </footer>

      {/* Product Detail Modal */}
      {activeItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setActiveItem(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] bg-white rounded-t-3xl sm:rounded-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 shrink-0">
              <div className="text-xs font-bold text-slate-500 truncate">
                {activeItem.category} · {getProductConditionLabel(activeItem.condition)}
              </div>
              <button
                type="button"
                onClick={() => setActiveItem(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {activeItem.photos.length > 0 && (
                <div className="space-y-2">
                  <div className="aspect-[16/10] w-full rounded-xl bg-slate-100 overflow-hidden relative">
                    <img
                      src={activeItem.photos[activePhotoIndex] || activeItem.photos[0]}
                      alt={activeItem.model}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                    {activeItem.photos.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setActivePhotoIndex((idx) =>
                              idx <= 0 ? activeItem.photos.length - 1 : idx - 1
                            )
                          }
                          className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActivePhotoIndex((idx) =>
                              idx >= activeItem.photos.length - 1 ? 0 : idx + 1
                            )
                          }
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </>
                    )}
                  </div>
                  {activeItem.photos.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto">
                      {activeItem.photos.map((src, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setActivePhotoIndex(i)}
                          className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 ${
                            i === activePhotoIndex ? 'border-amber-500' : 'border-slate-200'
                          }`}
                        >
                          <img
                            src={src}
                            alt={`Ảnh ${i + 1}`}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  {activeItem.model}
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="text-xl font-extrabold text-amber-700 tabular-nums">
                    {catalog.showPrices && activeItem.intendedPrice > 0
                      ? formatVND(activeItem.intendedPrice)
                      : 'Liên hệ báo giá tốt nhất'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <ShieldCheck className="w-4 h-4" />
                    Bảo hành {activeItem.warrantyMonths} tháng
                  </span>
                </div>
              </div>

              {isAirConditioner(activeItem) && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                  Lưu ý: Giá máy chưa bao gồm công lắp đặt và vật tư phát sinh (ống đồng, CB, giá đỡ...). Cửa hàng có hỗ trợ giới thiệu thợ lắp đặt cộng tác viên nếu quý khách có nhu cầu.
                </div>
              )}

              {activeItem.description && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs sm:text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                  {activeItem.description}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap gap-2.5 shrink-0">
              {primaryPhoneDigits && (
                <>
                  <a
                    href={`tel:${primaryPhoneDigits}`}
                    className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-950 text-[#FACC15] px-4 py-2 text-xs sm:text-sm font-extrabold whitespace-nowrap"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Gọi chốt đơn ngay</span>
                  </a>
                  <a
                    href={`https://zalo.me/${primaryPhoneDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 px-4 py-2 text-xs sm:text-sm font-extrabold whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Nhắn Zalo cửa hàng</span>
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
