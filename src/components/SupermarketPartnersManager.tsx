import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Edit3,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { SupermarketPartnerStaff } from '../types/inventory';
import { generateId, normalizeVietnameseText } from '../utils/format';

interface SupermarketPartnersManagerProps {
  partners: SupermarketPartnerStaff[];
  onSavePartners: (list: SupermarketPartnerStaff[]) => Promise<void>;
}

const SUPERMARKET_CHAINS = [
  'Điện Máy Xanh',
  'Nguyễn Kim',
  'Điện Máy Chợ Lớn',
  'MediaMart',
  'Pico',
  'Siêu thị khác',
];

export const SupermarketPartnersManager: React.FC<SupermarketPartnersManagerProps> = ({
  partners,
  onSavePartners,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [chainFilter, setChainFilter] = useState<string>('Tất cả');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [supermarketName, setSupermarketName] = useState('Điện Máy Xanh');
  const [branch, setBranch] = useState('');
  const [staffName, setStaffName] = useState('');
  const [phone, setPhone] = useState('');
  const [position, setPosition] = useState('');
  const [note, setNote] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setSupermarketName('Điện Máy Xanh');
    setBranch('');
    setStaffName('');
    setPhone('');
    setPosition('');
    setNote('');
    setIsActive(true);
    setFormError('');
  };

  const handleEdit = (item: SupermarketPartnerStaff) => {
    setEditingId(item.id);
    setSupermarketName(item.supermarketName);
    setBranch(item.branch);
    setStaffName(item.staffName);
    setPhone(item.phone);
    setPosition(item.position || '');
    setNote(item.note || '');
    setIsActive(item.isActive);
    setFormError('');
    setSavedNotice('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSavedNotice('');

    if (!supermarketName.trim()) {
      setFormError('Vui lòng nhập tên siêu thị / hệ thống.');
      return;
    }
    if (!staffName.trim()) {
      setFormError('Vui lòng nhập họ tên nhân viên đối tác.');
      return;
    }
    if (!phone.trim()) {
      setFormError('Vui lòng nhập số điện thoại / Zalo nhân viên đối tác.');
      return;
    }

    const now = new Date().toISOString();
    if (editingId) {
      const next = partners.map((p) =>
        p.id === editingId
          ? {
              ...p,
              supermarketName: supermarketName.trim(),
              branch: branch.trim(),
              staffName: staffName.trim(),
              phone: phone.trim(),
              position: position.trim() || undefined,
              note: note.trim() || undefined,
              isActive,
              updatedAt: now,
            }
          : p
      );
      await onSavePartners(next);
      setSavedNotice(`Đã cập nhật đối tác ${staffName.trim()} (${supermarketName.trim()}).`);
      resetForm();
    } else {
      const created: SupermarketPartnerStaff = {
        id: generateId('sm_staff'),
        supermarketName: supermarketName.trim(),
        branch: branch.trim(),
        staffName: staffName.trim(),
        phone: phone.trim(),
        position: position.trim() || undefined,
        note: note.trim() || undefined,
        isActive,
        updatedAt: now,
      };
      await onSavePartners([created, ...partners]);
      setSavedNotice(`Đã thêm nhân viên đối tác ${created.staffName} (${created.supermarketName}).`);
      resetForm();
    }
  };

  const handleDelete = async (id: string) => {
    const next = partners.filter((p) => p.id !== id);
    await onSavePartners(next);
    setConfirmDeleteId(null);
    if (editingId === id) resetForm();
  };

  const handleToggleActive = async (id: string) => {
    const next = partners.map((p) =>
      p.id === id ? { ...p, isActive: !p.isActive, updatedAt: new Date().toISOString() } : p
    );
    await onSavePartners(next);
  };

  const chainsPresent = useMemo(() => {
    const set = new Set<string>(['Tất cả']);
    partners.forEach((p) => {
      if (p.supermarketName) set.add(p.supermarketName);
    });
    return Array.from(set);
  }, [partners]);

  const filteredPartners = useMemo(() => {
    const q = normalizeVietnameseText(searchQuery.trim());
    return partners.filter((p) => {
      if (chainFilter !== 'Tất cả' && p.supermarketName !== chainFilter) return false;
      if (!q) return true;
      const hay = normalizeVietnameseText(
        `${p.supermarketName} ${p.branch} ${p.staffName} ${p.phone} ${p.position || ''} ${p.note || ''}`
      );
      return hay.includes(q);
    });
  }, [partners, chainFilter, searchQuery]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5 h-fit"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
              <span>
                {editingId ? 'Sửa nhân viên đối tác siêu thị' : 'Thêm nhân viên đối tác siêu thị'}
              </span>
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Lưu liên hệ nhân viên các siêu thị điện máy để trao đổi nguồn hàng, đẩy đơn &amp; bảo hành
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Hủy
            </button>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
            Hệ thống siêu thị *
          </label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {SUPERMARKET_CHAINS.map((chain) => (
              <button
                key={chain}
                type="button"
                onClick={() => setSupermarketName(chain)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-bold border transition ${
                  supermarketName === chain
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                {chain}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={supermarketName}
            onChange={(e) => setSupermarketName(e.target.value)}
            placeholder="Tên siêu thị / hệ thống"
            className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
            Chi nhánh / Cửa hàng
          </label>
          <input
            type="text"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="VD: Quận 8 - Phạm Hùng / Bình Tân"
            className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Tên nhân viên *
            </label>
            <input
              type="text"
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="VD: Anh Minh"
              className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              SĐT / Zalo *
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09xx xxx xxx"
              className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white tabular-nums placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
            Chức vụ / Ngành hàng phụ trách
          </label>
          <input
            type="text"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            placeholder="VD: Quản lý quầy Máy lạnh / Sale Tivi"
            className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
            Ghi chú hợp tác / Chiết khấu
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Chuyên báo hàng trưng bày giá tốt, hỗ trợ đẩy đơn khu vực..."
            className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => setIsActive((v) => !v)}
          className={`w-full min-h-[40px] rounded-xl border px-3 py-2 text-xs font-bold flex items-center justify-between ${
            isActive
              ? 'border-amber-500/60 dark:border-[#FACC15]/50 bg-amber-50 dark:bg-yellow-500/10 text-amber-700 dark:text-[#FACC15]'
              : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] text-zinc-600 dark:text-zinc-400'
          }`}
        >
          <span>Trạng thái hợp tác</span>
          <span>{isActive ? 'Đang liên kết' : 'Tạm ngưng'}</span>
        </button>

        {formError && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-200">
            {formError}
          </div>
        )}
        {savedNotice && (
          <div className="rounded-xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/30 px-3 py-2 text-xs text-amber-800 dark:text-yellow-200">
            {savedNotice}
          </div>
        )}

        <button
          type="submit"
          className="w-full min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-sm font-extrabold text-zinc-950 flex items-center justify-center gap-2"
        >
          {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{editingId ? 'Lưu cập nhật đối tác' : 'Lưu nhân viên đối tác'}</span>
        </button>
      </form>

      {/* Right: Directory List */}
      <div className="lg:col-span-7 space-y-3.5">
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên nhân viên, SĐT, chi nhánh, siêu thị..."
              className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {chainsPresent.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChainFilter(ch)}
                className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-bold border whitespace-nowrap shrink-0 ${
                  chainFilter === ch
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>

        {filteredPartners.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-2">
            <Users className="w-8 h-8 text-zinc-400 dark:text-zinc-600 mx-auto" />
            <p className="text-sm font-bold text-zinc-900 dark:text-white">
              {partners.length === 0
                ? 'Chưa lưu nhân viên đối tác siêu thị nào'
                : 'Không tìm thấy đối tác khớp từ khóa'}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Thêm thông tin nhân viên đối tác ở cột bên cạnh để tiện liên hệ nguồn hàng và phối hợp giao nhận.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPartners.map((item) => {
              const phoneDigits = item.phone.replace(/\D/g, '');
              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="font-bold text-amber-700 dark:text-[#FACC15]">{item.supermarketName}</span>
                      {item.branch && (
                        <>
                          <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>
                          <span className="text-zinc-700 dark:text-zinc-300">{item.branch}</span>
                        </>
                      )}
                      <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>
                      <span className={item.isActive ? 'text-emerald-700 dark:text-emerald-300 font-semibold' : 'text-zinc-500'}>
                        {item.isActive ? 'Đang hợp tác' : 'Tạm ngưng'}
                      </span>
                    </div>

                    <div className="text-sm font-extrabold text-zinc-900 dark:text-white">
                      {item.staffName}
                      {item.position ? ` — ${item.position}` : ''}
                    </div>

                    <div className="text-xs font-mono font-bold text-zinc-800 dark:text-zinc-200 tabular-nums">
                      SĐT / Zalo: {item.phone}
                    </div>

                    {item.note && (
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">{item.note}</div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {phoneDigits && (
                      <>
                        <a
                          href={`tel:${phoneDigits}`}
                          className="min-h-[38px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3 py-1.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>Gọi</span>
                        </a>
                        <a
                          href={`https://zalo.me/${phoneDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                          <span>Zalo</span>
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleActive(item.id)}
                      className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-zinc-400 dark:hover:border-zinc-500 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                    >
                      {item.isActive ? 'Tạm ngưng' : 'Kích hoạt'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(item)}
                      className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-2.5 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                      <span>Sửa</span>
                    </button>
                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="min-h-[38px] rounded-xl bg-red-600 px-2.5 text-xs font-bold text-white"
                        >
                          Xóa
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[38px] rounded-xl bg-zinc-200 dark:bg-zinc-800 px-2 text-xs text-zinc-700 dark:text-zinc-300"
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="min-h-[38px] min-w-[38px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22] hover:bg-red-100 dark:hover:bg-red-950/60 text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 flex items-center justify-center"
                        aria-label="Xóa đối tác"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
