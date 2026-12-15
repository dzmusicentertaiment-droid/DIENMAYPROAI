import React, { useEffect, useState } from 'react';
import { Check, Gift, Plus, Trash2 } from 'lucide-react';
import { getPromoPresets, savePromoPresets } from '../db/storage';
import { PromoPreset } from '../types/inventory';
import { generateId } from '../utils/format';

interface PromoPresetSelectorProps {
  value: string;
  onChange: (nextPromoNote: string) => void;
}

export const PromoPresetSelector: React.FC<PromoPresetSelectorProps> = ({
  value,
  onChange,
}) => {
  const [presets, setPresets] = useState<PromoPreset[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customExtra, setCustomExtra] = useState('');
  const [newPresetText, setNewPresetText] = useState('');
  const [showAddRow, setShowAddRow] = useState(false);

  useEffect(() => {
    getPromoPresets()
      .then((list) => {
        setPresets(list);
        // Pre-select first 2 defaults on first mount if value matches default or is empty
        if (list.length > 0 && selectedIds.length === 0) {
          const initialIds = list.slice(0, 2).map((p) => p.id);
          setSelectedIds(initialIds);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncValue = (nextIds: string[], nextExtra: string, list: PromoPreset[]) => {
    const pickedLabels = list
      .filter((p) => nextIds.includes(p.id))
      .map((p) => p.label);
    const parts = [...pickedLabels];
    if (nextExtra.trim()) parts.push(nextExtra.trim());
    onChange(parts.join(' · '));
  };

  const togglePreset = (id: string) => {
    const nextIds = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : [...selectedIds, id];
    setSelectedIds(nextIds);
    syncValue(nextIds, customExtra, presets);
  };

  const handleAddPreset = async () => {
    const clean = newPresetText.trim();
    if (!clean) return;
    const item: PromoPreset = {
      id: generateId('promo'),
      label: clean,
      isDefault: false,
    };
    const nextList = [item, ...presets];
    const nextIds = [...selectedIds, item.id];
    setPresets(nextList);
    setSelectedIds(nextIds);
    setNewPresetText('');
    setShowAddRow(false);
    await savePromoPresets(nextList);
    syncValue(nextIds, customExtra, nextList);
  };

  const handleDeletePreset = async (id: string) => {
    const nextList = presets.filter((p) => p.id !== id);
    const nextIds = selectedIds.filter((x) => x !== id);
    setPresets(nextList);
    setSelectedIds(nextIds);
    await savePromoPresets(nextList);
    syncValue(nextIds, customExtra, nextList);
  };

  return (
    <div className="space-y-2 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
          <Gift className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
          <span>Chọn ưu đãi / quà tặng kèm bài ({selectedIds.length} đã chọn)</span>
        </span>
        <button
          type="button"
          onClick={() => setShowAddRow((v) => !v)}
          className="text-[11px] font-bold text-amber-700 dark:text-[#FACC15] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
        >
          <Plus className="w-3 h-3" />
          <span>{showAddRow ? 'Đóng' : 'Thêm mẫu ưu đãi'}</span>
        </button>
      </div>

      {showAddRow && (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newPresetText}
            onChange={(e) => setNewPresetText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddPreset();
              }
            }}
            placeholder="VD: Tặng phiếu vệ sinh máy lạnh 150k..."
            className="flex-1 min-h-[38px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddPreset}
            className="min-h-[38px] rounded-lg bg-[#FACC15] px-3 text-xs font-extrabold text-zinc-950 whitespace-nowrap"
          >
            Lưu mẫu
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
        {presets.map((preset) => {
          const checked = selectedIds.includes(preset.id);
          return (
            <div
              key={preset.id}
              className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 transition ${
                checked
                  ? 'border-[#FACC15] bg-amber-50 dark:bg-yellow-500/10 text-zinc-900 dark:text-white'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-700'
              }`}
            >
              <button
                type="button"
                onClick={() => togglePreset(preset.id)}
                className="flex-1 min-w-0 flex items-center gap-2 text-left"
              >
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                    checked ? 'bg-[#FACC15] text-zinc-950' : 'border border-zinc-300 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-900'
                  }`}
                >
                  {checked && <Check className="w-3 h-3 stroke-[2.8]" />}
                </span>
                <span className="text-[11px] font-medium leading-snug line-clamp-2">
                  {preset.label}
                </span>
              </button>
              {!preset.isDefault && (
                <button
                  type="button"
                  onClick={() => handleDeletePreset(preset.id)}
                  className="p-1 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                  aria-label="Xóa mẫu ưu đãi"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <input
        type="text"
        value={customExtra}
        onChange={(e) => {
          const val = e.target.value;
          setCustomExtra(val);
          syncValue(selectedIds, val, presets);
        }}
        placeholder="Ghi chú ưu đãi thêm nếu cần (tùy chọn)..."
        className="w-full min-h-[38px] rounded-lg bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
      />

      {value && (
        <div className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2">
          <span className="text-amber-700 dark:text-[#FACC15] font-semibold">Đang chèn: </span>
          {value}
        </div>
      )}
    </div>
  );
};
