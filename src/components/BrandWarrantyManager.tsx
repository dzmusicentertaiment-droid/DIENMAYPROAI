import React, { useMemo, useState } from 'react';
import { Award, Check, Edit3, MapPin, Phone, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { DEFAULT_BRAND_WARRANTIES } from '../db/storage';
import { BrandWarrantyPolicy } from '../types/inventory';
import { generateId, normalizeVietnameseText } from '../utils/format';

interface BrandWarrantyManagerProps {
  brandWarranties: BrandWarrantyPolicy[];
  onSaveBrandWarranties: (list: BrandWarrantyPolicy[]) => Promise<void>;
}

export const BrandWarrantyManager: React.FC<BrandWarrantyManagerProps> = ({
  brandWarranties,
  onSaveBrandWarranties,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [brandName, setBrandName] = useState('');
  const [hotline, setHotline] = useState('');
  const [defaultMonths, setDefaultMonths] = useState(24);
  const [warrantyType, setWarrantyType] = useState<'electronic' | 'address'>('electronic');
  const [warrantyAddress, setWarrantyAddress] = useState('');
  const [rules, setRules] = useState('');
  const [formError, setFormError] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setBrandName('');
    setHotline('');
    setDefaultMonths(24);
    setWarrantyType('electronic');
    setWarrantyAddress('');
    setRules('');
    setFormError('');
    setShowForm(false);
  };

  const openNewForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (bw: BrandWarrantyPolicy) => {
    setEditingId(bw.id);
    setBrandName(bw.brandName);
    setHotline(bw.hotline);
    setDefaultMonths(bw.defaultMonths);
    setWarrantyType(bw.warrantyType);
    setWarrantyAddress(bw.warrantyAddress);
    setRules(bw.rules);
    setFormError('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!brandName.trim()) {
      setFormError('Vui lòng nhập tên hãng (VD: Samsung, LG, Toshiba...).');
      return;
    }
    if (!hotline.trim()) {
      setFormError('Vui lòng nhập SĐT Hotline bảo hành.');
      return;
    }
    if (warrantyType === 'address' && !warrantyAddress.trim()) {
      setFormError('Vui lòng nhập địa chỉ hoặc đơn vị tiếp nhận bảo hành.');
      return;
    }

    const now = new Date().toISOString();
    const record: BrandWarrantyPolicy = {
      id: editingId || generateId('bw'),
      brandName: brandName.trim(),
      hotline: hotline.trim(),
      defaultMonths: Math.max(0, Number(defaultMonths) || 0),
      warrantyType,
      warrantyAddress:
        warrantyType === 'electronic'
          ? warrantyAddress.trim() || `Bảo hành điện tử chính hãng ${brandName.trim()}`
          : warrantyAddress.trim(),
      rules:
        rules.trim() ||
        'Bảo hành theo quy định chính hãng. Không bảo hành rơi vỡ, vô nước, cháy nổ nguồn.',
      updatedAt: now,
    };

    const nextList = editingId
      ? brandWarranties.map((item) => (item.id === editingId ? record : item))
      : [record, ...brandWarranties];

    await onSaveBrandWarranties(nextList);
    resetForm();
  };

  const handleDelete = async (id: string) => {
    await onSaveBrandWarranties(brandWarranties.filter((item) => item.id !== id));
    if (editingId === id) resetForm();
  };

  const missingDefaultsCount = useMemo(() => {
    const existing = new Set(brandWarranties.map((b) => b.brandName.trim().toLowerCase()));
    return DEFAULT_BRAND_WARRANTIES.filter(
      (d) => !existing.has(d.brandName.trim().toLowerCase())
    ).length;
  }, [brandWarranties]);

  const handleMergeMissingDefaults = async () => {
    const existing = new Set(brandWarranties.map((b) => b.brandName.trim().toLowerCase()));
    const missing = DEFAULT_BRAND_WARRANTIES.filter(
      (d) => !existing.has(d.brandName.trim().toLowerCase())
    );
    if (missing.length === 0) return;
    await onSaveBrandWarranties([...brandWarranties, ...missing]);
  };

  const filteredWarranties = useMemo(() => {
    const q = normalizeVietnameseText(searchQuery.trim());
    if (!q) return brandWarranties;
    return brandWarranties.filter((bw) =>
      normalizeVietnameseText(`${bw.brandName} ${bw.hotline} ${bw.warrantyAddress} ${bw.rules}`).includes(q)
    );
  }, [brandWarranties, searchQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>Tổng đài &amp; Bảo hành các hãng ({brandWarranties.length} hãng)</span>
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Khi bán hàng (VD: Tivi Samsung, Máy giặt Electrolux, Điều hòa Casper...), hệ thống tự chèn dòng Hotline, hình thức và quy định bảo hành hãng vào cuối hóa đơn.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {missingDefaultsCount > 0 && (
              <button
                type="button"
                onClick={handleMergeMissingDefaults}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/70 dark:border-[#FACC15]/60 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-amber-700 dark:text-[#FACC15] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Bổ sung {missingDefaultsCount} tổng đài thiếu</span>
              </button>
            )}
            <button
              type="button"
              onClick={openNewForm}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs font-extrabold text-zinc-950 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm bảo hành hãng</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm nhanh hãng hoặc số tổng đài (VD: Electrolux, Casper, Karofi, 1800...)"
            className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-10 pr-10 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Xóa từ khóa tìm tổng đài"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-white dark:bg-[#141418] border border-amber-500/60 dark:border-[#FACC15]/50 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-amber-700 dark:text-[#FACC15]">
              {editingId ? 'Chỉnh sửa thông tin bảo hành hãng' : 'Thêm hãng bảo hành mới'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Tên hãng *
              </label>
              <input
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="VD: Samsung, Casper, Aqua..."
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                SĐT Hotline bảo hành *
              </label>
              <input
                type="tel"
                value={hotline}
                onChange={(e) => setHotline(e.target.value)}
                placeholder="VD: 1800 588 889"
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Thời hạn bảo hành (tháng)
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={defaultMonths}
                onChange={(e) => setDefaultMonths(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-bold text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Hình thức bảo hành
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setWarrantyType('electronic')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-bold border transition ${
                  warrantyType === 'electronic'
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                Bảo hành điện tử (Kích hoạt online / Serial)
              </button>
              <button
                type="button"
                onClick={() => setWarrantyType('address')}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-bold border transition ${
                  warrantyType === 'address'
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                Bảo hành tại đơn vị / địa chỉ cụ thể
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              {warrantyType === 'address'
                ? 'Địa chỉ / Đơn vị tiếp nhận bảo hành *'
                : 'Địa chỉ trung tâm bảo hành hãng (không bắt buộc)'}
            </label>
            <input
              type="text"
              value={warrantyAddress}
              onChange={(e) => setWarrantyAddress(e.target.value)}
              placeholder={
                warrantyType === 'address'
                  ? 'VD: Trạm BH Nguyễn Văn Linh Q7 hoặc Gửi về Điện Máy Siêu Rẻ'
                  : 'VD: Trung tâm bảo hành hãng toàn quốc'
              }
              className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Quy định bảo hành
            </label>
            <textarea
              rows={2}
              value={rules}
              onChange={(e) => setRules(e.target.value)}
              placeholder="VD: Bảo hành tại nhà theo Serial/IMEI. Không bảo hành rơi vỡ, vô nước, cháy nổ nguồn."
              className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
            />
          </div>

          {formError && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-200">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-4 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>Lưu Bảo Hành Hãng</span>
            </button>
          </div>
        </form>
      )}

      {/* List of Brand Warranty Policies */}
      {filteredWarranties.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center text-xs text-zinc-600 dark:text-zinc-400">
          Không tìm thấy hãng hoặc số tổng đài nào khớp với &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredWarranties.map((bw) => {
            const telDigits = bw.hotline.replace(/[^\d+]/g, '');
            return (
              <div
                key={bw.id}
                className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-zinc-900 dark:text-white">{bw.brandName}</h3>
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">
                        Thời hạn: <strong className="text-zinc-900 dark:text-white">{bw.defaultMonths} tháng</strong> ·{' '}
                        <span className="text-amber-700 dark:text-[#FACC15] font-semibold">
                          {bw.warrantyType === 'electronic'
                            ? 'Bảo hành điện tử'
                            : 'Bảo hành tại đơn vị/địa chỉ'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(bw)}
                        className="p-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] text-zinc-800 dark:text-zinc-200"
                        aria-label={`Sửa bảo hành ${bw.brandName}`}
                      >
                        <Edit3 className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(bw.id)}
                        className="p-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-red-500 text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400"
                        aria-label={`Xóa bảo hành ${bw.brandName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums">
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>Tổng đài: {bw.hotline}</span>
                    </div>
                    {telDigits && (
                      <a
                        href={`tel:${telDigits}`}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 shrink-0"
                      >
                        <Phone className="w-3 h-3" />
                        <span>Gọi ngay</span>
                      </a>
                    )}
                  </div>

                  {bw.warrantyAddress && (
                    <div className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-zinc-600 dark:text-zinc-400" />
                      <span>{bw.warrantyAddress}</span>
                    </div>
                  )}

                  {bw.rules && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed pt-1 border-t border-zinc-200/80 dark:border-zinc-800/80">
                      Quy định: {bw.rules}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
