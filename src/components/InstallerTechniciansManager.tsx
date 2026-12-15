import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { InstallerTechnician } from '../types/inventory';
import { generateId } from '../utils/format';

interface InstallerTechniciansManagerProps {
  technicians: InstallerTechnician[];
  onSaveTechnicians: (list: InstallerTechnician[]) => Promise<void>;
}

export const InstallerTechniciansManager: React.FC<InstallerTechniciansManagerProps> = ({
  technicians,
  onSaveTechnicians,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [specialty, setSpecialty] = useState('Lắp đặt máy lạnh & vật tư');
  const [note, setNote] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isDefaultOnBill, setIsDefaultOnBill] = useState(true);
  const [formError, setFormError] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setArea('');
    setSpecialty('Lắp đặt máy lạnh & vật tư');
    setNote('');
    setIsActive(true);
    setIsDefaultOnBill(true);
    setFormError('');
    setShowForm(false);
  };

  const openNewForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (tech: InstallerTechnician) => {
    setEditingId(tech.id);
    setName(tech.name);
    setPhone(tech.phone);
    setArea(tech.area || '');
    setSpecialty(tech.specialty || 'Lắp đặt máy lạnh & vật tư');
    setNote(tech.note || '');
    setIsActive(tech.isActive);
    setIsDefaultOnBill(tech.isDefaultOnBill !== false);
    setFormError('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!name.trim()) {
      setFormError('Vui lòng nhập tên thợ hoặc đội lắp đặt cộng tác viên.');
      return;
    }
    if (!phone.trim()) {
      setFormError('Vui lòng nhập số điện thoại liên hệ của thợ.');
      return;
    }

    const record: InstallerTechnician = {
      id: editingId || generateId('ctv'),
      name: name.trim(),
      phone: phone.trim(),
      area: area.trim() || undefined,
      specialty: specialty.trim() || 'Lắp đặt máy lạnh & vật tư',
      note: note.trim() || undefined,
      isActive,
      isDefaultOnBill,
      updatedAt: new Date().toISOString(),
    };

    const nextList = editingId
      ? technicians.map((t) => (t.id === editingId ? record : t))
      : [record, ...technicians];

    await onSaveTechnicians(nextList);
    resetForm();
  };

  const handleToggleBillDefault = async (tech: InstallerTechnician) => {
    const next = technicians.map((t) =>
      t.id === tech.id
        ? {
            ...t,
            isDefaultOnBill: !(t.isDefaultOnBill !== false),
            updatedAt: new Date().toISOString(),
          }
        : t
    );
    await onSaveTechnicians(next);
  };

  const handleToggleActive = async (tech: InstallerTechnician) => {
    const next = technicians.map((t) =>
      t.id === tech.id
        ? {
            ...t,
            isActive: !t.isActive,
            updatedAt: new Date().toISOString(),
          }
        : t
    );
    await onSaveTechnicians(next);
  };

  const handleDelete = async (id: string) => {
    await onSaveTechnicians(technicians.filter((t) => t.id !== id));
    setConfirmDeleteId(null);
    if (editingId === id) resetForm();
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return technicians;
    return technicians.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q) ||
        (t.area && t.area.toLowerCase().includes(q)) ||
        (t.specialty && t.specialty.toLowerCase().includes(q)) ||
        (t.note && t.note.toLowerCase().includes(q))
    );
  }, [technicians, searchQuery]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4">
        <div>
          <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
            <span>Thông tin cộng tác viên lắp đặt</span>
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            Lưu danh sách thợ cộng tác viên lắp đặt máy lạnh. Các thợ bật &ldquo;In trên bill máy lạnh&rdquo; sẽ tự động hiện cùng lưu ý công lắp &amp; vật tư phát sinh khi xuất hóa đơn hoặc báo giá.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs font-extrabold text-zinc-950 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Thêm cộng tác viên</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-white dark:bg-[#141418] border border-amber-500/60 dark:border-[#FACC15]/50 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-amber-700 dark:text-[#FACC15]">
              {editingId ? 'Chỉnh sửa thông tin thợ cộng tác viên' : 'Thêm thợ cộng tác viên lắp đặt mới'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Tên thợ / Đội lắp đặt *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Anh Tuấn Điện Lạnh"
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Số điện thoại / Zalo *
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="VD: 0909 123 456"
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm font-bold text-amber-700 dark:text-[#FACC15] tabular-nums placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Khu vực nhận lắp đặt
              </label>
              <input
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="VD: Quận 8, Quận 6, Bình Tân, Bình Chánh"
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Chuyên môn lắp đặt
              </label>
              <input
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="Lắp đặt máy lạnh & vật tư"
                className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Ghi chú / Đơn giá công lắp &amp; vật tư tham khảo
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Công lắp tiêu chuẩn 250.000đ - 300.000đ, ống đồng & dây điện tính theo mét thực tế."
              className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setIsActive((v) => !v)}
              className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-bold border transition ${
                isActive
                  ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                  : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
              }`}
            >
              {isActive ? 'Đang nhận việc (Hoạt động)' : 'Đang tạm nghỉ'}
            </button>
            <button
              type="button"
              onClick={() => setIsDefaultOnBill((v) => !v)}
              className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-bold border transition ${
                isDefaultOnBill
                  ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                  : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
              }`}
            >
              {isDefaultOnBill
                ? 'Tự động in trên bill máy lạnh: BẬT'
                : 'Tự động in trên bill máy lạnh: TẮT'}
            </button>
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
              <span>Lưu Cộng Tác Viên</span>
            </button>
          </div>
        </form>
      )}

      {technicians.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm thợ cộng tác viên theo tên, SĐT, khu vực..."
            className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-2">
          <Wrench className="w-9 h-9 text-zinc-400 dark:text-zinc-600 mx-auto" />
          <p className="text-sm font-bold text-zinc-900 dark:text-white">
            {technicians.length === 0
              ? 'Chưa lưu thông tin cộng tác viên lắp đặt nào'
              : 'Không tìm thấy thợ cộng tác viên phù hợp'}
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
            Bấm &ldquo;Thêm cộng tác viên&rdquo; để lưu SĐT và khu vực thợ lắp máy lạnh. Thông tin thợ sẽ được tự động gợi ý và in kèm trên bill máy lạnh cho khách liên hệ.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((tech) => {
            const billOn = tech.isDefaultOnBill !== false;
            return (
              <div
                key={tech.id}
                className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-extrabold text-zinc-900 dark:text-white truncate">{tech.name}</h3>
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                        <span className={tech.isActive ? 'text-emerald-700 dark:text-emerald-300 font-semibold' : 'text-zinc-500 font-semibold'}>
                          {tech.isActive ? 'Đang nhận việc' : 'Tạm nghỉ'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={billOn ? 'text-amber-700 dark:text-[#FACC15] font-semibold' : 'text-zinc-500'}>
                          {billOn ? 'In trên bill máy lạnh' : 'Không tự in bill'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(tech)}
                        className="p-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] text-zinc-800 dark:text-zinc-200"
                        aria-label={`Sửa ${tech.name}`}
                      >
                        <Edit3 className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                      </button>
                      {confirmDeleteId === tech.id ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(tech.id)}
                          className="min-h-[36px] rounded-xl bg-red-600 px-2.5 text-xs font-bold text-white"
                        >
                          Xác nhận xóa
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(tech.id)}
                          className="p-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 hover:border-red-500 text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400"
                          aria-label={`Xóa ${tech.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <a
                    href={`tel:${tech.phone.replace(/\D/g, '')}`}
                    className="inline-flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-[#FACC15] hover:underline tabular-nums pt-0.5"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>{tech.phone}</span>
                  </a>

                  {tech.specialty && (
                    <div className="text-xs text-zinc-700 dark:text-zinc-300">Chuyên môn: {tech.specialty}</div>
                  )}

                  {tech.area && (
                    <div className="flex items-start gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-zinc-600 dark:text-zinc-400" />
                      <span>Khu vực: {tech.area}</span>
                    </div>
                  )}

                  {tech.note && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed pt-1.5 border-t border-zinc-200/80 dark:border-zinc-800/80">
                      {tech.note}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(tech)}
                    className="min-h-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                  >
                    {tech.isActive ? 'Đánh dấu tạm nghỉ' : 'Bật lại nhận việc'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleBillDefault(tech)}
                    className="min-h-[36px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-[#FACC15]"
                  >
                    {billOn ? 'Tắt in trên bill' : 'Bật in trên bill'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
