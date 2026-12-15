import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import { ProductItem } from '../types/inventory';

export interface CategoryActionResult {
  ok: boolean;
  error?: string;
  updatedCount?: number;
  movedCount?: number;
}

interface CategoryManagerPanelProps {
  categories: string[];
  products: ProductItem[];
  onAddCategory: (name: string) => Promise<CategoryActionResult>;
  onRenameCategory: (oldName: string, newName: string) => Promise<CategoryActionResult>;
  onDeleteCategory: (catName: string, moveToCategory?: string) => Promise<CategoryActionResult>;
  onCategoryRenamed?: (oldName: string, newName: string) => void;
  onCategoryDeleted?: (deletedName: string, movedTo?: string) => void;
  onCategoryAdded?: (newName: string) => void;
}

export const CategoryManagerPanel: React.FC<CategoryManagerPanelProps> = ({
  categories,
  products,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onCategoryRenamed,
  onCategoryDeleted,
  onCategoryAdded,
}) => {
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [deletingCat, setDeletingCat] = useState<string | null>(null);
  const [moveTargetCat, setMoveTargetCat] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const productCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.category, (map.get(p.category) || 0) + 1);
    }
    return map;
  }, [products]);

  const handleAdd = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    const clean = newCategoryName.trim();
    if (!clean) {
      setErrorMsg('Vui lòng nhập tên danh mục mới.');
      return;
    }
    setBusy(true);
    try {
      const res = await onAddCategory(clean);
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể thêm danh mục.');
        return;
      }
      setNewCategoryName('');
      setSuccessMsg(`Đã thêm danh mục "${clean}". Các danh mục khác giữ nguyên.`);
      onCategoryAdded?.(clean);
    } finally {
      setBusy(false);
    }
  };

  const startRename = (cat: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    setDeletingCat(null);
    setEditingCat(cat);
    setEditingValue(cat);
  };

  const handleConfirmRename = async () => {
    if (!editingCat) return;
    setErrorMsg('');
    setSuccessMsg('');
    const cleanNew = editingValue.trim();
    if (!cleanNew) {
      setErrorMsg('Tên danh mục mới không được để trống.');
      return;
    }
    if (cleanNew === editingCat) {
      setEditingCat(null);
      return;
    }
    setBusy(true);
    try {
      const oldName = editingCat;
      const res = await onRenameCategory(oldName, cleanNew);
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể đổi tên danh mục.');
        return;
      }
      setEditingCat(null);
      setEditingValue('');
      const updatedCount = res.updatedCount || 0;
      setSuccessMsg(
        updatedCount > 0
          ? `Đã đổi tên "${oldName}" → "${cleanNew}" và cập nhật ${updatedCount} sản phẩm. Các danh mục khác giữ nguyên.`
          : `Đã đổi tên "${oldName}" → "${cleanNew}". Các danh mục khác giữ nguyên.`
      );
      onCategoryRenamed?.(oldName, cleanNew);
    } finally {
      setBusy(false);
    }
  };

  const startDelete = (cat: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    setEditingCat(null);
    if (categories.length <= 1) {
      setErrorMsg('Phải giữ lại ít nhất 1 danh mục hàng hóa.');
      return;
    }
    const others = categories.filter((c) => c !== cat);
    setDeletingCat(cat);
    setMoveTargetCat(others[0] || '');
  };

  const handleConfirmDelete = async (cat: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    const inUseCount = productCountByCategory.get(cat) || 0;
    if (inUseCount > 0 && (!moveTargetCat || moveTargetCat === cat)) {
      setErrorMsg('Vui lòng chọn danh mục khác để chuyển sản phẩm sang trước khi xóa.');
      return;
    }
    setBusy(true);
    try {
      const res = await onDeleteCategory(cat, inUseCount > 0 ? moveTargetCat : undefined);
      if (!res.ok) {
        setErrorMsg(res.error || 'Không thể xóa danh mục.');
        return;
      }
      setDeletingCat(null);
      setSuccessMsg(
        inUseCount > 0
          ? `Đã chuyển ${res.movedCount || inUseCount} sản phẩm sang "${moveTargetCat}" và xóa danh mục "${cat}". Các danh mục khác giữ nguyên.`
          : `Đã xóa danh mục "${cat}". Các danh mục khác giữ nguyên.`
      );
      onCategoryDeleted?.(cat, inUseCount > 0 ? moveTargetCat : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={newCategoryName}
          onChange={(e) => setNewCategoryName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder="Thêm danh mục mới (VD: Tivi 2, Quạt hơi nước)"
          className="flex-1 min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
        />
        <button
          type="button"
          disabled={busy}
          onClick={handleAdd}
          className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 px-4 text-xs font-extrabold text-zinc-950 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Thêm mục</span>
        </button>
      </div>

      <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
        Bấm biểu tượng <strong className="text-zinc-800 dark:text-zinc-200">bút chì</strong> để sửa / đổi tên danh mục (VD: <span className="text-amber-700 dark:text-[#FACC15]">Tivi 1 → Tivi 2</span>). Chỉ cập nhật sản phẩm thuộc đúng mục đó, không ảnh hưởng các danh mục khác.
      </p>

      {errorMsg && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700/60 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
          {successMsg}
        </div>
      )}

      <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
        {categories.map((cat) => {
          const count = productCountByCategory.get(cat) || 0;
          const isEditing = editingCat === cat;
          const isDeleting = deletingCat === cat;
          const otherCategories = categories.filter((c) => c !== cat);

          return (
            <div
              key={cat}
              className={`rounded-xl border px-3 py-2.5 transition ${
                isEditing
                  ? 'bg-zinc-50 dark:bg-[#1C1C22] border-[#FACC15]'
                  : isDeleting
                  ? 'bg-red-50 dark:bg-red-950/25 border-red-200 dark:border-red-800/70'
                  : 'bg-zinc-50 dark:bg-[#1C1C22] border-zinc-200 dark:border-zinc-800'
              }`}
            >
              {isEditing ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={editingValue}
                    onChange={(e) => setEditingValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmRename();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingCat(null);
                      }
                    }}
                    aria-label={`Đổi tên danh mục ${cat}`}
                    className="flex-1 min-h-[42px] rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-[#FACC15] px-3 py-1.5 text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleConfirmRename}
                      className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 px-3.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Lưu tên</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(null);
                        setEditingValue('');
                      }}
                      className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 px-3 text-xs font-semibold text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Hủy</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-baseline gap-2">
                    <span className="text-sm font-bold text-zinc-900 dark:text-white truncate">{cat}</span>
                    <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 tabular-nums shrink-0">
                      {count > 0 ? `${count} sản phẩm` : 'Chưa có SP'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => startRename(cat)}
                      className="min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] hover:text-amber-700 dark:hover:text-[#FACC15] px-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1"
                      aria-label={`Sửa tên danh mục ${cat}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => startDelete(cat)}
                        className="min-h-[38px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-red-500 hover:text-red-600 dark:hover:text-red-400 px-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1"
                        aria-label={`Xóa danh mục ${cat}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {isDeleting && (
                <div className="mt-2.5 pt-2.5 border-t border-red-200 dark:border-red-900/50 space-y-2">
                  {count > 0 ? (
                    <>
                      <div className="text-xs text-amber-800 dark:text-amber-200 flex items-start gap-1.5">
                        <ArrowRightLeft className="w-4 h-4 text-amber-700 dark:text-[#FACC15] shrink-0 mt-0.5" />
                        <span>
                          Danh mục <strong>"{cat}"</strong> đang có <strong>{count} sản phẩm</strong>. Chọn danh mục để chuyển {count} sản phẩm này sang trước khi xóa:
                        </span>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={moveTargetCat}
                          onChange={(e) => setMoveTargetCat(e.target.value)}
                          aria-label="Chọn danh mục đích để chuyển sản phẩm"
                          className="flex-1 min-h-[40px] rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                        >
                          {otherCategories.map((other) => (
                            <option key={other} value={other}>
                              Chuyển sang: {other}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleConfirmDelete(cat)}
                            className="min-h-[40px] rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 px-3.5 text-xs font-bold text-white whitespace-nowrap"
                          >
                            Chuyển &amp; Xóa
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingCat(null)}
                            className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 px-3 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                          >
                            Hủy
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-red-700 dark:text-red-200">
                        Xác nhận xóa danh mục <strong>"{cat}"</strong>?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleConfirmDelete(cat)}
                          className="min-h-[38px] rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 px-3.5 text-xs font-bold text-white"
                        >
                          Xác nhận xóa
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingCat(null)}
                          className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 px-3 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                        >
                          Hủy
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
