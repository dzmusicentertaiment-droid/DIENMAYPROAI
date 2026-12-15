import React, { useMemo, useState } from 'react';
import {
  Check,
  KeyRound,
  Lock,
  Moon,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import {
  ActiveTab,
  APP_VERSION,
  DealerQuoteFile,
  InventorySubTab,
  LicenseFeatureScope,
  ProductItem,
  SaleInvoice,
  SecuritySettings,
} from '../types/inventory';
import { normalizeVietnameseText } from '../utils/format';
import { getRemainingDaysCeil } from '../utils/deviceId';
import {
  APP_MENU_ENTRIES,
  DEFAULT_PINNED_NAV_IDS,
  MENU_GROUPS,
  resolvePinnedMenuEntries,
} from '../utils/menuCatalog';

interface MenuHubViewProps {
  products: ProductItem[];
  invoices: SaleInvoice[];
  quotes: DealerQuoteFile[];
  settings: SecuritySettings;
  onNavigate: (tab: ActiveTab, subTab?: InventorySubTab) => void;
  onUpdateSettings: (updated: SecuritySettings) => Promise<void>;
  onOpenLicenseManager?: () => void;
  onLockApp: () => void;
}

export const MenuHubView: React.FC<MenuHubViewProps> = ({
  products,
  invoices,
  quotes,
  settings,
  onNavigate,
  onUpdateSettings,
  onLockApp,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingNav, setEditingNav] = useState(false);
  const [draftPinnedIds, setDraftPinnedIds] = useState<string[]>(() =>
    resolvePinnedMenuEntries(settings.pinnedNavIds).map((e) => e.id)
  );
  const [savingNav, setSavingNav] = useState(false);

  const badgeById = useMemo(() => {
    const storeQty = products
      .filter((p) => p.assetType === 'hang_hoa')
      .reduce((sum, p) => sum + p.quantity, 0);
    const partnerQty = products
      .filter((p) => p.assetType === 'hang_doi_tac')
      .reduce((sum, p) => sum + p.quantity, 0);
    const assetCount = products.filter((p) => p.assetType === 'tai_san').length;
    const activeOrders = invoices.filter(
      (inv) => inv.documentType !== 'quote' && inv.status !== 'cancelled'
    ).length;

    const map: Record<string, string> = {};
    if (storeQty > 0) map.hang_hoa = `${storeQty} máy`;
    if (partnerQty > 0) map.hang_doi_tac = `${partnerQty} máy`;
    if (assetCount > 0) map.tai_san = `${assetCount} món`;
    if (activeOrders > 0) map.lich_su = `${activeOrders} đơn`;
    if (quotes.length > 0) map.quotes = `${quotes.length} file`;
    return map;
  }, [products, invoices, quotes]);

  const filteredEntriesByGroup = useMemo(() => {
    const q = normalizeVietnameseText(searchQuery.trim());
    return MENU_GROUPS.map((group) => {
      const entries = APP_MENU_ENTRIES.filter((entry) => {
        if (entry.group !== group.id) return false;
        if (!q) return true;
        return normalizeVietnameseText(
          `${entry.label} ${entry.shortLabel} ${entry.keywords} ${group.title}`
        ).includes(q);
      });
      return { ...group, entries };
    }).filter((g) => g.entries.length > 0);
  }, [searchQuery]);

  const openNavEditor = () => {
    setDraftPinnedIds(resolvePinnedMenuEntries(settings.pinnedNavIds).map((e) => e.id));
    setEditingNav(true);
  };

  const toggleDraftPin = (id: string) => {
    setDraftPinnedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const handleSavePinnedNav = async () => {
    if (draftPinnedIds.length !== 4) return;
    setSavingNav(true);
    try {
      await onUpdateSettings({
        ...settings,
        pinnedNavIds: draftPinnedIds,
      });
      setEditingNav(false);
    } finally {
      setSavingNav(false);
    }
  };

  const currentPinned = resolvePinnedMenuEntries(settings.pinnedNavIds);

  const isScopeAllowed = (scope?: LicenseFeatureScope): boolean => {
    const lic = settings.license;
    if (!lic?.activated) return false;
    if (lic.role === 'admin' || lic.allowedFeatures.includes('all') || !scope) return true;
    return lic.allowedFeatures.includes(scope);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Top Search & Quick Header (inspired by App Launcher / Kho ứng dụng) */}
      <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4 space-y-3 shadow-sm dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-white">
              Kho chức năng · {settings.storeName || 'Điện máy siêu rẽ'}
            </div>
            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{APP_VERSION}</span>
              {settings.license?.activated && (() => {
                const daysLeft = getRemainingDaysCeil(settings.license.expiresAt);
                const isTrial = settings.license.planId === 'trial_7d';
                return (
                  <span
                    className={`font-semibold inline-flex items-center gap-1 ${
                      isTrial && daysLeft !== null && daysLeft <= 2
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>
                      {settings.license.planLabel}
                      {daysLeft !== null ? ` (còn ${daysLeft} ngày)` : ''}
                    </span>
                  </span>
                );
              })()}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  themeMode: settings.themeMode === 'light' ? 'dark' : 'light',
                })
              }
              className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 text-xs font-bold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 transition"
              title="Chuyển giao diện Sáng / Tối"
            >
              {settings.themeMode === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15]" />
                  <span>Nền Tối</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15]" />
                  <span>Nền Sáng</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inventory', 'quan_tri_key')}
              className="min-h-[38px] rounded-xl border border-amber-500/60 dark:border-[#FACC15]/50 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 text-xs font-bold text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1.5"
              title="Mở trang Quản trị Key & Bản quyền (dùng được cả khi đang chạy Key 7 ngày)"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Quản trị Key &amp; Bán App</span>
            </button>
            {settings.lockEnabled && (
              <button
                type="button"
                onClick={onLockApp}
                className="min-h-[38px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 text-xs font-bold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15]" />
                <span>Khóa màn hình</span>
              </button>
            )}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm nhanh chức năng (VD: doanh thu, hàng đối tác, bảo hành, excel, logo...)"
            className="w-full min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 pl-10 pr-10 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Grouped App Icon Grid */}
      {filteredEntriesByGroup.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-2">
          <Search className="w-8 h-8 text-zinc-400 dark:text-zinc-600 mx-auto" />
          <div className="text-sm font-bold text-zinc-900 dark:text-white">Không tìm thấy chức năng phù hợp</div>
          <div className="text-xs text-zinc-600 dark:text-zinc-400">
            Hãy thử tìm bằng từ khóa khác hoặc bấm xóa ô tìm kiếm để hiện tất cả biểu tượng.
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredEntriesByGroup.map((group) => (
            <section key={group.id} className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  {group.title}
                </h2>
                <span className="text-[11px] text-zinc-500 tabular-nums">
                  {group.entries.length} mục
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3">
                {group.entries.map((entry) => {
                  const Icon = entry.icon;
                  const countText = badgeById[entry.id];
                  const allowed = isScopeAllowed(entry.requiredScope);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => onNavigate(entry.tab, entry.subTab)}
                      className={`group rounded-2xl bg-white dark:bg-[#141418] hover:bg-zinc-50 dark:hover:bg-[#1C1C22] border px-2.5 py-3.5 flex flex-col items-center justify-start text-center gap-2 min-h-[104px] transition active:scale-[0.97] shadow-sm dark:shadow-none ${
                        allowed
                          ? 'border-zinc-200 dark:border-zinc-800 hover:border-amber-500/70 dark:hover:border-[#FACC15]/70'
                          : 'border-zinc-200/70 dark:border-zinc-800/70 opacity-65'
                      }`}
                    >
                      <div
                        className={`relative w-12 h-12 rounded-2xl border flex items-center justify-center transition-transform group-hover:scale-105 ${entry.iconBoxClass}`}
                      >
                        <Icon className="w-6 h-6" />
                        {!allowed && (
                          <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-amber-600 dark:text-[#FACC15]">
                            <Lock className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <div className="space-y-0.5 w-full">
                        <div className="text-[11px] sm:text-xs font-bold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-2">
                          {entry.label}
                        </div>
                        {!allowed ? (
                          <div className="text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                            Cần nâng cấp gói
                          </div>
                        ) : (
                          countText && (
                            <div className="text-[10px] font-semibold text-amber-700 dark:text-[#FACC15] tabular-nums">
                              {countText}
                            </div>
                          )
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Bottom Action: Customize Bottom Navigation Bar (like "Sửa thanh điều hướng" in screenshot) */}
      <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm dark:shadow-none">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-bold text-zinc-900 dark:text-white">
            Thanh điều hướng nhanh bên dưới (đang ghim 4 nút cạnh nút Menu):
          </div>
          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
            {currentPinned.map((e) => e.shortLabel).join(' · ')}
          </div>
        </div>
        <button
          type="button"
          onClick={openNavEditor}
          className="min-h-[44px] rounded-xl border border-amber-500/70 dark:border-[#FACC15]/60 bg-zinc-50 dark:bg-[#1C1C22] hover:bg-[#FACC15] hover:text-zinc-950 px-4 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Sửa thanh điều hướng</span>
        </button>
      </div>

      {/* Customize Pinned Bottom Bar Modal */}
      {editingNav && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingNav(false)}
        >
          <div
            className="w-full sm:max-w-xl max-h-[88vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-amber-700 dark:text-[#FACC15]">
                  Sửa thanh điều hướng nhanh
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">
                  Chọn đúng 4 chức năng bạn hay dùng nhất để ghim bên dưới ({draftPinnedIds.length}/4 đã chọn)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingNav(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 flex items-center justify-center"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {APP_MENU_ENTRIES.map((entry) => {
                const Icon = entry.icon;
                const selectedIdx = draftPinnedIds.indexOf(entry.id);
                const selected = selectedIdx !== -1;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => toggleDraftPin(entry.id)}
                    className={`rounded-xl border p-2.5 flex items-center gap-2.5 text-left transition min-h-[54px] ${
                      selected
                        ? 'bg-[#FACC15]/20 dark:bg-[#FACC15]/15 border-amber-500 dark:border-[#FACC15] text-zinc-900 dark:text-white'
                        : 'bg-zinc-50 dark:bg-[#1C1C22] border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${entry.iconBoxClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{entry.shortLabel}</div>
                      <div className="text-[10px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                        {selected ? `Vị trí #${selectedIdx + 1}` : 'Chạm để ghim'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDraftPinnedIds(DEFAULT_PINNED_NAV_IDS)}
                className="min-h-[42px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#1C1C22] px-3.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
              >
                Khôi phục mặc định
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNav(false)}
                  className="min-h-[42px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 text-xs font-bold text-zinc-700 dark:text-zinc-300"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={savingNav || draftPinnedIds.length !== 4}
                  onClick={handleSavePinnedNav}
                  className="min-h-[42px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-50 px-4 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingNav ? 'Đang lưu...' : 'Lưu thanh điều hướng'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
