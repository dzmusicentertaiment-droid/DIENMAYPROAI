import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  FileDown,
  Printer,
  Search,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  ProductItem,
  SaleInvoice,
  SecuritySettings,
  STORE_LOGO_PATH,
} from '../types/inventory';
import {
  formatDateVN,
  formatNumberInput,
  formatSignedNumberInput,
  formatVND,
  getTodayISO,
  normalizeVietnameseText,
  parseSignedVNDInput,
  parseVNDInput,
} from '../utils/format';
import { exportInvoiceElementToPDF, sharePDFOnMobile } from '../utils/pdfExport';

interface RevenueManagerViewProps {
  invoices: SaleInvoice[];
  products: ProductItem[];
  settings: SecuritySettings;
  hideCostPrice?: boolean;
  onUpdateInvoice: (updated: SaleInvoice, editNote?: string) => Promise<void>;
  onOpenEditInvoice?: (invoice: SaleInvoice) => void;
}

type PeriodMode = 'week' | 'month' | 'year' | 'all';

function getWeekBounds(anchorIso: string): { startIso: string; endIso: string; label: string } {
  const d = new Date((anchorIso || getTodayISO()) + 'T00:00:00');
  const day = d.getDay(); // 0 = Sun, 1 = Mon...
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setDate(d.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const toIso = (dt: Date) => {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  };
  const startIso = toIso(mon);
  const endIso = toIso(sun);
  return {
    startIso,
    endIso,
    label: `Tuần ${formatDateVN(startIso)} – ${formatDateVN(endIso)}`,
  };
}

export const RevenueManagerView: React.FC<RevenueManagerViewProps> = ({
  invoices,
  products,
  settings,
  hideCostPrice = false,
  onUpdateInvoice,
  onOpenEditInvoice,
}) => {
  const today = getTodayISO();
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [weekAnchor, setWeekAnchor] = useState<string>(today);
  const [selectedMonth, setSelectedMonth] = useState<string>(today.slice(0, 7)); // YYYY-MM
  const [selectedYear, setSelectedYear] = useState<string>(today.slice(0, 4)); // YYYY
  const [searchQuery, setSearchQuery] = useState('');
  const [verifyFilter, setVerifyFilter] = useState<'all' | 'pending' | 'verified'>('all');

  // Manual profit check modal state
  const [checkingInvoice, setCheckingInvoice] = useState<SaleInvoice | null>(null);
  const [actualRevenueInput, setActualRevenueInput] = useState('');
  const [actualShipInput, setActualShipInput] = useState('');
  const [otherCostInput, setOtherCostInput] = useState('');
  const [manualProfitInput, setManualProfitInput] = useState('');
  const [profitCheckNote, setProfitCheckNote] = useState('');
  const [savingCheck, setSavingCheck] = useState(false);
  const [inlineProfitEdits, setInlineProfitEdits] = useState<Record<string, string>>({});
  const [savingInlineId, setSavingInlineId] = useState<string | null>(null);

  // PDF Report Preview Modal
  const [showReportModal, setShowReportModal] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfMessage, setPdfMessage] = useState('');
  const [lastReportPdf, setLastReportPdf] = useState<{ blob: Blob; fileName: string } | null>(null);
  const reportSheetRef = useRef<HTMLDivElement | null>(null);

  const availableYears = useMemo(() => {
    const set = new Set<string>([today.slice(0, 4)]);
    invoices.forEach((inv) => {
      const y = inv.createdAt?.slice(0, 4);
      if (y && /^\d{4}$/.test(y)) set.add(y);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [invoices, today]);

  const weekInfo = useMemo(() => getWeekBounds(weekAnchor), [weekAnchor]);

  const periodLabel = useMemo(() => {
    if (periodMode === 'week') return weekInfo.label;
    if (periodMode === 'month') {
      const [y, m] = selectedMonth.split('-');
      return `Tháng ${m}/${y}`;
    }
    if (periodMode === 'year') return `Năm ${selectedYear}`;
    return 'Toàn bộ lịch sử';
  }, [periodMode, weekInfo, selectedMonth, selectedYear]);

  const computeInvoiceCost = (inv: SaleInvoice): number => {
    return inv.items.reduce((sum, item) => {
      if (typeof item.importPrice === 'number' && item.importPrice > 0) {
        return sum + item.importPrice * item.quantity;
      }
      if (!item.isAccessory && item.productId) {
        const matched = products.find((p) => p.id === item.productId);
        if (matched?.importPrice && matched.importPrice > 0) {
          return sum + matched.importPrice * item.quantity;
        }
      }
      return sum;
    }, 0);
  };

  const getInvoiceFinance = (inv: SaleInvoice) => {
    const grossRevenue = inv.manualRevenueOverride ?? inv.totalAmount;
    const costGoods = computeInvoiceCost(inv);
    const shipCost = inv.actualShippingCost ?? inv.deliveryFee ?? 0;
    const otherCost = inv.otherExpenseCost ?? 0;
    const estimatedProfit = grossRevenue - costGoods - shipCost - otherCost;
    const finalProfit =
      typeof inv.manualProfitCheck === 'number' ? inv.manualProfitCheck : estimatedProfit;
    return {
      grossRevenue,
      costGoods,
      shipCost,
      otherCost,
      estimatedProfit,
      finalProfit,
    };
  };

  const completedSales = useMemo(() => {
    return invoices.filter(
      (inv) => inv.documentType !== 'quote' && inv.status !== 'cancelled'
    );
  }, [invoices]);

  const periodInvoices = useMemo(() => {
    const q = normalizeVietnameseText(searchQuery.trim());
    return completedSales
      .filter((inv) => {
        const isoDay = inv.createdAt.split('T')[0];
        if (periodMode === 'week') {
          if (isoDay < weekInfo.startIso || isoDay > weekInfo.endIso) return false;
        } else if (periodMode === 'month') {
          if (!isoDay.startsWith(selectedMonth)) return false;
        } else if (periodMode === 'year') {
          if (!isoDay.startsWith(selectedYear)) return false;
        }
        if (verifyFilter === 'verified' && !inv.profitVerified) return false;
        if (verifyFilter === 'pending' && inv.profitVerified) return false;
        if (!q) return true;
        const hay = normalizeVietnameseText(
          `${inv.invoiceCode} ${inv.customerName} ${inv.customerPhone} ${inv.items
            .map((it) => `${it.name} ${it.model}`)
            .join(' ')}`
        );
        return hay.includes(q);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [completedSales, periodMode, weekInfo, selectedMonth, selectedYear, verifyFilter, searchQuery]);

  const totals = useMemo(() => {
    let grossRevenue = 0;
    let totalCost = 0;
    let totalShipAndOther = 0;
    let totalProfit = 0;
    let verifiedCount = 0;
    let totalDebt = 0;

    for (const inv of periodInvoices) {
      const f = getInvoiceFinance(inv);
      grossRevenue += f.grossRevenue;
      totalCost += f.costGoods;
      totalShipAndOther += f.shipCost + f.otherCost;
      totalProfit += f.finalProfit;
      if (inv.profitVerified) verifiedCount += 1;
      totalDebt += inv.debtAmount || 0;
    }

    return {
      count: periodInvoices.length,
      verifiedCount,
      pendingCount: periodInvoices.length - verifiedCount,
      grossRevenue,
      totalCost,
      totalShipAndOther,
      totalProfit,
      totalDebt,
    };
  }, [periodInvoices, products]);

  const periodBreakdown = useMemo(() => {
    const buckets: Array<{
      key: string;
      label: string;
      sublabel?: string;
      count: number;
      revenue: number;
      profit: number;
      onDrillDown?: () => void;
    }> = [];

    if (periodMode === 'week') {
      const dayNames = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];
      const start = new Date(weekInfo.startIso + 'T00:00:00');
      for (let i = 0; i < 7; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const iso = `${y}-${m}-${dd}`;
        const matching = completedSales.filter((inv) => inv.createdAt.split('T')[0] === iso);
        let revenue = 0;
        let profit = 0;
        for (const inv of matching) {
          const f = getInvoiceFinance(inv);
          revenue += f.grossRevenue;
          profit += f.finalProfit;
        }
        buckets.push({
          key: iso,
          label: dayNames[i],
          sublabel: `${dd}/${m}`,
          count: matching.length,
          revenue,
          profit,
        });
      }
      return buckets;
    }

    if (periodMode === 'month') {
      const weekRanges = [
        { label: 'Tuần 1', sublabel: 'Ngày 01–07', min: 1, max: 7 },
        { label: 'Tuần 2', sublabel: 'Ngày 08–14', min: 8, max: 14 },
        { label: 'Tuần 3', sublabel: 'Ngày 15–21', min: 15, max: 21 },
        { label: 'Tuần 4', sublabel: 'Ngày 22–28', min: 22, max: 28 },
        { label: 'Tuần 5', sublabel: 'Ngày 29–hết tháng', min: 29, max: 31 },
      ];
      for (const wr of weekRanges) {
        const matching = completedSales.filter((inv) => {
          const isoDay = inv.createdAt.split('T')[0];
          if (!isoDay.startsWith(selectedMonth)) return false;
          const dayNum = Number(isoDay.slice(8, 10));
          return dayNum >= wr.min && dayNum <= wr.max;
        });
        let revenue = 0;
        let profit = 0;
        for (const inv of matching) {
          const f = getInvoiceFinance(inv);
          revenue += f.grossRevenue;
          profit += f.finalProfit;
        }
        buckets.push({
          key: `${selectedMonth}-${wr.label}`,
          label: wr.label,
          sublabel: wr.sublabel,
          count: matching.length,
          revenue,
          profit,
        });
      }
      return buckets;
    }

    if (periodMode === 'year') {
      for (let m = 1; m <= 12; m++) {
        const mm = String(m).padStart(2, '0');
        const ym = `${selectedYear}-${mm}`;
        const matching = completedSales.filter((inv) => inv.createdAt.startsWith(ym));
        let revenue = 0;
        let profit = 0;
        for (const inv of matching) {
          const f = getInvoiceFinance(inv);
          revenue += f.grossRevenue;
          profit += f.finalProfit;
        }
        buckets.push({
          key: ym,
          label: `Tháng ${mm}`,
          sublabel: selectedYear,
          count: matching.length,
          revenue,
          profit,
          onDrillDown: () => {
            setSelectedMonth(ym);
            setPeriodMode('month');
          },
        });
      }
      return buckets;
    }

    for (const yr of availableYears) {
      const matching = completedSales.filter((inv) => inv.createdAt.startsWith(yr));
      let revenue = 0;
      let profit = 0;
      for (const inv of matching) {
        const f = getInvoiceFinance(inv);
        revenue += f.grossRevenue;
        profit += f.finalProfit;
      }
      buckets.push({
        key: yr,
        label: `Năm ${yr}`,
        count: matching.length,
        revenue,
        profit,
        onDrillDown: () => {
          setSelectedYear(yr);
          setPeriodMode('year');
        },
      });
    }
    return buckets;
  }, [periodMode, weekInfo.startIso, selectedMonth, selectedYear, availableYears, completedSales, products]);

  const handleQuickSaveInlineProfit = async (inv: SaleInvoice) => {
    const raw = inlineProfitEdits[inv.id];
    const parsed = parseSignedVNDInput(raw ?? '');
    if (parsed === null) return;
    setSavingInlineId(inv.id);
    try {
      const updated: SaleInvoice = {
        ...inv,
        manualProfitCheck: parsed,
        profitVerified: true,
        profitVerifiedAt: new Date().toISOString(),
      };
      await onUpdateInvoice(updated, `Điền lãi hóa đơn: ${formatVND(parsed)}`);
      setInlineProfitEdits((prev) => {
        const next = { ...prev };
        delete next[inv.id];
        return next;
      });
    } finally {
      setSavingInlineId(null);
    }
  };

  const shiftWeek = (deltaDays: number) => {
    const d = new Date(weekAnchor + 'T00:00:00');
    d.setDate(d.getDate() + deltaDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    setWeekAnchor(`${y}-${m}-${dd}`);
  };

  const openProfitCheckModal = (inv: SaleInvoice) => {
    const f = getInvoiceFinance(inv);
    setCheckingInvoice(inv);
    setActualRevenueInput(formatNumberInput(String(Math.round(f.grossRevenue))));
    setActualShipInput(formatNumberInput(String(Math.round(f.shipCost))));
    setOtherCostInput(formatNumberInput(String(Math.round(f.otherCost))));
    setManualProfitInput(String(Math.round(f.finalProfit)));
    setProfitCheckNote(inv.profitCheckNote || '');
  };

  const recalcSuggestedProfit = (revStr: string, shipStr: string, otherStr: string) => {
    if (!checkingInvoice) return;
    const rev = parseVNDInput(revStr);
    const ship = parseVNDInput(shipStr);
    const other = parseVNDInput(otherStr);
    const costGoods = computeInvoiceCost(checkingInvoice);
    setManualProfitInput(String(Math.round(rev - costGoods - ship - other)));
  };

  const handleSaveManualCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkingInvoice) return;
    setSavingCheck(true);
    try {
      const rev = parseVNDInput(actualRevenueInput);
      const ship = parseVNDInput(actualShipInput);
      const other = parseVNDInput(otherCostInput);
      const parsedProfit = Number(manualProfitInput.replace(/[^\d-]/g, ''));
      const finalProfit = Number.isFinite(parsedProfit) ? parsedProfit : 0;

      const updated: SaleInvoice = {
        ...checkingInvoice,
        manualRevenueOverride: rev !== checkingInvoice.totalAmount ? rev : undefined,
        actualShippingCost: ship,
        otherExpenseCost: other,
        manualProfitCheck: finalProfit,
        profitCheckNote: profitCheckNote.trim() || undefined,
        profitVerified: true,
        profitVerifiedAt: new Date().toISOString(),
      };
      await onUpdateInvoice(
        updated,
        `Check lời bằng tay: Lãi ${formatVND(finalProfit)}${
          profitCheckNote.trim() ? ` (${profitCheckNote.trim()})` : ''
        }`
      );
      setCheckingInvoice(null);
    } finally {
      setSavingCheck(false);
    }
  };

  const handleExportReportPDF = async () => {
    if (!reportSheetRef.current) return;
    setExportingPdf(true);
    setPdfMessage('');
    try {
      const safeCode = `BaoCao_DoanhThu_${periodMode}_${today}`;
      const res = await exportInvoiceElementToPDF(reportSheetRef.current, safeCode, 'a5');
      if (res.ok && res.blob) {
        setLastReportPdf({ blob: res.blob, fileName: res.fileName });
        setPdfMessage(`Đã xuất file ${res.fileName}`);
      } else {
        setPdfMessage(res.error || 'Không xuất được file PDF.');
      }
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintReport = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {/* Header & Period Switcher */}
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-amber-700 dark:text-[#FACC15]" />
              <span>Quản lý Doanh Thu &amp; Check Lời Bằng Tay</span>
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Theo dõi doanh thu theo Tuần / Tháng / Năm, kiểm tra trừ ship &amp; sai số từng hóa đơn để chốt lãi thực tế
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setPdfMessage('');
              setShowReportModal(true);
            }}
            className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4" />
            <span>Xem &amp; Xuất Báo Cáo PDF</span>
          </button>
        </div>

        {/* Period Tabs + Date Picker */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'week', label: 'Theo Tuần' },
                { id: 'month', label: 'Theo Tháng' },
                { id: 'year', label: 'Theo Năm' },
                { id: 'all', label: 'Tất cả' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodMode(tab.id)}
                className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-xs font-bold border transition whitespace-nowrap ${
                  periodMode === tab.id
                    ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                    : 'bg-zinc-50 dark:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {periodMode === 'week' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftWeek(-7)}
                  className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-3 text-xs font-bold text-zinc-900 dark:text-white"
                >
                  Tuần trước
                </button>
                <input
                  type="date"
                  value={weekAnchor}
                  onChange={(e) => setWeekAnchor(e.target.value || today)}
                  className="min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-900 dark:text-white tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => shiftWeek(7)}
                  className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-3 text-xs font-bold text-zinc-900 dark:text-white"
                >
                  Tuần sau
                </button>
              </div>
            )}

            {periodMode === 'month' && (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value || today.slice(0, 7))}
                className="min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-900 dark:text-white tabular-nums"
              />
            )}

            {periodMode === 'year' && (
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white tabular-nums"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Năm {y}
                  </option>
                ))}
              </select>
            )}

            <span className="text-xs font-bold text-amber-700 dark:text-[#FACC15] tabular-nums">
              {periodLabel}
            </span>
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Tổng doanh thu ({totals.count} đơn)</div>
          <div className="text-lg sm:text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums truncate">
            {formatVND(totals.grossRevenue)}
          </div>
          {totals.totalDebt > 0 && (
            <div className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums">
              Khách còn nợ: {formatVND(totals.totalDebt)}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">
            {hideCostPrice ? 'Chi phí vận chuyển & phát sinh' : 'Tổng giá vốn nhập'}
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-zinc-800 dark:text-zinc-200 mt-1 tabular-nums truncate">
            {hideCostPrice
              ? formatVND(totals.totalShipAndOther)
              : formatVND(totals.totalCost)}
          </div>
          {!hideCostPrice && (
            <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">
              Ship &amp; phát sinh: {formatVND(totals.totalShipAndOther)}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Lãi ròng (Sau check tay)</div>
          <div
            className={`text-lg sm:text-xl font-extrabold mt-1 tabular-nums truncate ${
              totals.totalProfit >= 0 ? 'text-amber-700 dark:text-[#FACC15]' : 'text-red-600 dark:text-red-400'
            }`}
          >
            {hideCostPrice ? 'Đã ẩn theo phân quyền' : formatVND(totals.totalProfit)}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400">Tiến độ check lời bằng tay</div>
          <div className="text-lg sm:text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums">
            {totals.verifiedCount} / {totals.count} đơn
          </div>
          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">
            {totals.pendingCount > 0
              ? `Còn ${totals.pendingCount} đơn chưa chốt lãi`
              : 'Đã kiểm tra đủ tất cả đơn'}
          </div>
        </div>
      </div>

      {/* Period Breakdown Strip (Tuần / Tháng / Năm) */}
      {periodBreakdown.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold text-zinc-900 dark:text-white">
              {periodMode === 'week'
                ? 'Chi tiết doanh thu từng ngày trong tuần'
                : periodMode === 'month'
                ? `Chi tiết doanh thu theo tuần trong tháng ${selectedMonth.split('-').reverse().join('/')}`
                : periodMode === 'year'
                ? `Chi tiết doanh thu 12 tháng năm ${selectedYear} (chạm tháng để xem chi tiết)`
                : 'Tổng hợp doanh thu theo từng năm (chạm năm để xem chi tiết)'}
            </h3>
            <span className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
              {periodLabel}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
            {periodBreakdown.map((b) => {
              const Tag = b.onDrillDown ? 'button' : 'div';
              return (
                <Tag
                  key={b.key}
                  {...(b.onDrillDown ? { type: 'button' as const, onClick: b.onDrillDown } : {})}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    b.count > 0
                      ? 'bg-zinc-50 dark:bg-[#1C1C22] border-zinc-300 dark:border-zinc-700'
                      : 'bg-zinc-100 dark:bg-[#09090B] border-zinc-200/80 dark:border-zinc-800/80 opacity-70'
                  } ${b.onDrillDown ? 'hover:border-[#FACC15] cursor-pointer' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-bold text-zinc-900 dark:text-white">{b.label}</span>
                    {b.sublabel && <span className="text-zinc-600 dark:text-zinc-400 tabular-nums">{b.sublabel}</span>}
                  </div>
                  <div className="text-xs font-extrabold text-amber-700 dark:text-[#FACC15] mt-1 tabular-nums truncate">
                    {formatVND(b.revenue)}
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums truncate">
                    {b.count} đơn
                    {!hideCostPrice && b.count > 0 ? ` · Lãi ${formatVND(b.profit)}` : ''}
                  </div>
                </Tag>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter & Search */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm mã đơn, tên khách, SĐT hoặc sản phẩm..."
            className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 pl-10 pr-3.5 py-2 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {[
            { id: 'all', label: `Tất cả (${totals.count})` },
            { id: 'pending', label: `Chưa check lời (${totals.pendingCount})` },
            { id: 'verified', label: `Đã chốt lời (${totals.verifiedCount})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setVerifyFilter(f.id as typeof verifyFilter)}
              className={`min-h-[42px] rounded-xl px-3.5 py-1.5 text-xs font-bold border whitespace-nowrap ${
                verifyFilter === f.id
                  ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                  : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Invoice Revenue List */}
      {periodInvoices.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-2">
          <Wallet className="w-8 h-8 text-zinc-400 dark:text-zinc-600 mx-auto" />
          <p className="text-sm font-bold text-zinc-900 dark:text-white">Không có hóa đơn bán nào trong {periodLabel}</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Khi chốt đơn ở mục Bán hàng, hóa đơn sẽ tự động cộng dồn vào doanh thu để bạn kiểm tra lời lỗ.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {periodInvoices.map((inv) => {
            const f = getInvoiceFinance(inv);
            const saleDate = inv.createdAt.split('T')[0];
            return (
              <div
                key={inv.id}
                className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                    <span className="font-mono font-extrabold text-amber-700 dark:text-[#FACC15]">{inv.invoiceCode}</span>
                    <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>
                    <span className="text-zinc-700 dark:text-zinc-300">{formatDateVN(saleDate)}</span>
                    <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">·</span>
                    <span className={inv.profitVerified ? 'text-emerald-700 dark:text-emerald-300 font-bold' : 'text-amber-700 dark:text-amber-300 font-semibold'}>
                      {inv.profitVerified ? 'Đã check lời bằng tay' : 'Chưa check lời'}
                    </span>
                  </div>

                  <div className="text-sm font-bold text-zinc-900 dark:text-white">
                    {inv.customerName || 'Khách lẻ'}{' '}
                    {inv.customerPhone ? `· ${inv.customerPhone}` : ''}
                  </div>

                  <div className="text-xs text-zinc-700 dark:text-zinc-300">
                    {inv.items.map((it) => `${it.name} (×${it.quantity})`).join(' + ')}
                  </div>

                  <div className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>Thực thu: <strong className="text-zinc-900 dark:text-white">{formatVND(f.grossRevenue)}</strong></span>
                    {!hideCostPrice && (
                      <span>Giá vốn: <strong className="text-zinc-800 dark:text-zinc-200">{formatVND(f.costGoods)}</strong></span>
                    )}
                    <span>Ship thực tế: <strong className="text-zinc-800 dark:text-zinc-200">{formatVND(f.shipCost)}</strong></span>
                    {f.otherCost > 0 && (
                      <span>Chi phí khác: <strong className="text-zinc-800 dark:text-zinc-200">{formatVND(f.otherCost)}</strong></span>
                    )}
                    {(inv.discountAmount || 0) > 0 && (
                      <span>Giảm giá: <strong className="text-zinc-800 dark:text-zinc-200">{formatVND(inv.discountAmount || 0)}</strong></span>
                    )}
                  </div>

                  {inv.profitCheckNote && (
                    <div className="text-xs text-amber-800 dark:text-yellow-200/90">
                      Ghi chú check lời: {inv.profitCheckNote}
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-2.5 shrink-0 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-zinc-200 dark:border-zinc-800">
                  {!hideCostPrice && (
                    <div className="text-left lg:text-right space-y-1.5">
                      <div>
                        <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                          {inv.profitVerified ? 'Lãi chốt bằng tay' : 'Lãi tạm tính'}
                        </div>
                        <div
                          className={`text-base font-extrabold tabular-nums ${
                            f.finalProfit >= 0 ? 'text-amber-700 dark:text-[#FACC15]' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {formatVND(f.finalProfit)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={
                            inlineProfitEdits[inv.id] ??
                            (typeof inv.manualProfitCheck === 'number'
                              ? formatSignedNumberInput(String(Math.round(inv.manualProfitCheck)))
                              : '')
                          }
                          onChange={(e) =>
                            setInlineProfitEdits((prev) => ({
                              ...prev,
                              [inv.id]: formatSignedNumberInput(e.target.value),
                            }))
                          }
                          placeholder="Điền lãi nhanh..."
                          aria-label={`Điền lãi cho đơn ${inv.invoiceCode}`}
                          className="w-36 min-h-[34px] rounded-lg bg-zinc-100 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] placeholder:text-zinc-500 tabular-nums focus:border-[#FACC15] focus:outline-none"
                        />
                        {inlineProfitEdits[inv.id] !== undefined && (
                          <button
                            type="button"
                            onClick={() => handleQuickSaveInlineProfit(inv)}
                            disabled={savingInlineId === inv.id}
                            className="min-h-[34px] rounded-lg bg-[#FACC15] hover:bg-yellow-300 px-2.5 py-1 text-xs font-extrabold text-zinc-950 whitespace-nowrap disabled:opacity-60"
                          >
                            {savingInlineId === inv.id ? '...' : 'Lưu lãi'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {onOpenEditInvoice && (
                      <button
                        type="button"
                        onClick={() => onOpenEditInvoice(inv)}
                        className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                        <span>Sửa đơn</span>
                      </button>
                    )}
                    {!hideCostPrice && (
                      <button
                        type="button"
                        onClick={() => openProfitCheckModal(inv)}
                        className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-3.5 py-1.5 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{inv.profitVerified ? 'Check chi tiết' : 'Check lời bằng tay'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Manual Profit Check Modal */}
      {checkingInvoice && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
          <form
            onSubmit={handleSaveManualCheck}
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                  Check lời bằng tay · {checkingInvoice.invoiceCode}
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                  {checkingInvoice.customerName} · Giá vốn máy: {formatVND(computeInvoiceCost(checkingInvoice))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckingInvoice(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 overflow-y-auto">
              <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 text-xs space-y-1">
                {checkingInvoice.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span className="text-zinc-800 dark:text-zinc-200 truncate">
                      {it.name} (×{it.quantity})
                    </span>
                    <span className="text-amber-700 dark:text-[#FACC15] font-semibold tabular-nums shrink-0">
                      Bán {formatVND(it.unitPrice * it.quantity)}
                      {it.importPrice ? ` / Vốn ${formatVND(it.importPrice * it.quantity)}` : ''}
                    </span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Tiền thực thu sau giảm / sai số (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={actualRevenueInput}
                    onChange={(e) => {
                      const val = formatNumberInput(e.target.value);
                      setActualRevenueInput(val);
                      recalcSuggestedProfit(val, actualShipInput, otherCostInput);
                    }}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-bold text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Chi phí vận chuyển thực tế (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={actualShipInput}
                    onChange={(e) => {
                      const val = formatNumberInput(e.target.value);
                      setActualShipInput(val);
                      recalcSuggestedProfit(actualRevenueInput, val, otherCostInput);
                    }}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-bold text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Chi phí phát sinh / Giảm trừ / Hoa hồng khác (VNĐ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={otherCostInput}
                  onChange={(e) => {
                    const val = formatNumberInput(e.target.value);
                    setOtherCostInput(val);
                    recalcSuggestedProfit(actualRevenueInput, actualShipInput, val);
                  }}
                  placeholder="0"
                  className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm font-bold text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-amber-700 dark:text-[#FACC15] mb-1">
                  Số tiền LÃI RÒNG chốt bằng tay (VNĐ — có thể nhập số âm nếu lỗ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={manualProfitInput}
                  onChange={(e) => setManualProfitInput(e.target.value.replace(/[^\d-]/g, ''))}
                  className="w-full min-h-[46px] rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-amber-500/70 dark:border-[#FACC15]/60 px-3.5 py-2 text-base font-extrabold text-amber-700 dark:text-[#FACC15] tabular-nums focus:border-[#FACC15] focus:outline-none"
                />
                <div className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-1 tabular-nums">
                  Xem nhanh: {formatVND(Number(manualProfitInput) || 0)}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Ghi chú lý do điều chỉnh / chi phí phát sinh
                </label>
                <textarea
                  rows={2}
                  value={profitCheckNote}
                  onChange={(e) => setProfitCheckNote(e.target.value)}
                  placeholder="VD: Bớt khách 100k, trừ tiền xe ba gác 120k..."
                  className="w-full rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#09090B] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckingInvoice(null)}
                className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-4 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={savingCheck}
                className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-5 text-xs font-extrabold text-zinc-950 disabled:opacity-60"
              >
                {savingCheck ? 'Đang lưu...' : 'Xác nhận chốt lời'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable / Exportable PDF Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-sm">
          <div className="no-print flex items-center justify-between gap-3 bg-white dark:bg-[#141418] border-b border-zinc-200 dark:border-zinc-800 px-4 py-3">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                Báo cáo Doanh Thu — {periodLabel}
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Xuất file PDF lưu trữ hoặc in trực tiếp qua máy in WiFi
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReportModal(false)}
              className="min-h-[42px] min-w-[42px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center items-start">
            <div
              ref={reportSheetRef}
              className="print-only-sheet bg-white text-slate-900 shadow-xl border border-slate-200 w-full max-w-[780px] p-6 sm:p-8 rounded-xl text-xs sm:text-sm"
            >
              <div className="flex items-center justify-between border-b border-slate-300 pb-3 mb-4 gap-4">
                <div className="flex items-center gap-3">
                  <img
                    src={settings.storeLogo || STORE_LOGO_PATH}
                    alt={`Logo ${settings.storeName}`}
                    className="w-11 h-11 rounded-full object-cover border border-slate-300"
                  />
                  <div>
                    <div className="font-bold text-base text-slate-900">{settings.storeName}</div>
                    <div className="text-xs text-slate-600">{settings.storeAddress}</div>
                    <div className="text-xs text-slate-600 tabular-nums">ĐT: {settings.storePhone}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold uppercase text-sm text-slate-900">Báo Cáo Doanh Thu &amp; Lãi Ròng</div>
                  <div className="text-xs text-slate-600 font-semibold">{periodLabel}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    Ngày lập: {formatDateVN(today)} · {APP_VERSION}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Tổng số đơn</div>
                  <div className="font-bold text-sm tabular-nums">{totals.count} đơn</div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Tổng doanh thu</div>
                  <div className="font-bold text-sm tabular-nums">{formatVND(totals.grossRevenue)}</div>
                </div>
                {!hideCostPrice && (
                  <>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <div className="text-[11px] text-slate-500">Giá vốn + Chi phí</div>
                      <div className="font-bold text-sm tabular-nums">
                        {formatVND(totals.totalCost + totals.totalShipAndOther)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <div className="text-[11px] text-slate-500">Tổng lãi ròng</div>
                      <div className="font-bold text-sm text-slate-900 tabular-nums">
                        {formatVND(totals.totalProfit)}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {periodBreakdown.some((b) => b.count > 0) && (
                <div className="mb-4">
                  <div className="font-bold text-xs text-slate-700 mb-1.5">
                    Tổng hợp theo mốc ({periodLabel})
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                    {periodBreakdown
                      .filter((b) => b.count > 0)
                      .map((b) => (
                        <div key={`pdf-${b.key}`} className="rounded border border-slate-200 p-1.5">
                          <div className="font-bold text-slate-800">
                            {b.label}
                            {b.sublabel ? ` (${b.sublabel})` : ''} · {b.count} đơn
                          </div>
                          <div className="tabular-nums text-slate-700">DT: {formatVND(b.revenue)}</div>
                          {!hideCostPrice && (
                            <div className="tabular-nums font-semibold text-slate-900">
                              Lãi: {formatVND(b.profit)}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-100 text-left text-slate-700">
                    <th className="p-2 font-bold">Mã đơn / Ngày</th>
                    <th className="p-2 font-bold">Khách &amp; Sản phẩm</th>
                    <th className="p-2 font-bold text-right">Doanh thu</th>
                    {!hideCostPrice && (
                      <>
                        <th className="p-2 font-bold text-right">Vốn + Ship/Khác</th>
                        <th className="p-2 font-bold text-right">Lãi ròng</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {periodInvoices.map((inv) => {
                    const f = getInvoiceFinance(inv);
                    return (
                      <tr key={inv.id} className="align-top">
                        <td className="p-2 tabular-nums whitespace-nowrap">
                          <div className="font-mono font-semibold">{inv.invoiceCode}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatDateVN(inv.createdAt.split('T')[0])}
                          </div>
                        </td>
                        <td className="p-2">
                          <div className="font-semibold text-slate-900">
                            {inv.customerName || 'Khách lẻ'}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {inv.items.map((it) => `${it.name} (×${it.quantity})`).join(', ')}
                          </div>
                          {inv.profitCheckNote && (
                            <div className="text-[10px] text-slate-500">Ghi chú: {inv.profitCheckNote}</div>
                          )}
                        </td>
                        <td className="p-2 text-right font-semibold tabular-nums whitespace-nowrap">
                          {formatVND(f.grossRevenue)}
                        </td>
                        {!hideCostPrice && (
                          <>
                            <td className="p-2 text-right text-slate-600 tabular-nums whitespace-nowrap">
                              {formatVND(f.costGoods + f.shipCost + f.otherCost)}
                            </td>
                            <td className="p-2 text-right font-bold tabular-nums whitespace-nowrap">
                              {formatVND(f.finalProfit)}
                              {inv.profitVerified ? ' ✓' : ''}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="no-print bg-white dark:bg-[#141418] border-t border-zinc-200 dark:border-zinc-800 px-4 py-3 pb-safe">
            {pdfMessage && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/30 px-3 py-2 text-xs text-amber-700 dark:text-yellow-300">
                <span>{pdfMessage}</span>
                {lastReportPdf && (
                  <button
                    type="button"
                    onClick={() =>
                      sharePDFOnMobile(
                        lastReportPdf.blob,
                        lastReportPdf.fileName,
                        `Báo cáo doanh thu ${periodLabel}`
                      )
                    }
                    className="rounded-lg bg-[#FACC15] px-2.5 py-1 text-zinc-950 font-bold"
                  >
                    Chia sẻ
                  </button>
                )}
              </div>
            )}
            <div className="max-w-xl mx-auto grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportReportPDF}
                disabled={exportingPdf}
                className="min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-4 py-2 text-xs sm:text-sm font-extrabold text-zinc-950 flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <FileDown className="w-4 h-4" />
                <span>{exportingPdf ? 'Đang xuất PDF...' : 'Tải file PDF Báo cáo'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintReport}
                className="min-h-[46px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 px-4 py-2 text-xs sm:text-sm font-bold text-zinc-900 dark:text-white flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                <span>In Báo cáo WiFi</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
