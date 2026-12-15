import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Edit3, FileDown, Printer, QrCode, Share2, Upload, X } from 'lucide-react';
import { compressImageFile } from '../db/storage';
import {
  DEFAULT_INVOICE_FOOTER_NOTE,
  getProductConditionLabel,
  InstallerTechnician,
  SaleInvoice,
  SecuritySettings,
  STORE_LOGO_PATH,
} from '../types/inventory';
import {
  addMonthsToDateVN,
  formatDateTimeVN,
  formatDateVN,
  formatSignedNumberInput,
  formatVND,
  parseSignedVNDInput,
} from '../utils/format';
import { exportInvoiceElementToPDF, sharePDFOnMobile } from '../utils/pdfExport';
import { VIETNAM_BANKS, generateVietQRDataUrl, getBankShortName, sanitizeVietQRText } from '../utils/vietqr';

interface InvoiceDraftModalProps {
  invoice: SaleInvoice;
  ownerName?: string;
  settings?: SecuritySettings;
  installerTechnicians?: InstallerTechnician[];
  hideCostPrice?: boolean;
  onUpdateSettings?: (settings: SecuritySettings) => Promise<void>;
  isAlreadySaved?: boolean;
  onClose: () => void;
  onConfirmSale?: (profitOverride?: {
    manualProfitCheck?: number;
    profitCheckNote?: string;
  }) => Promise<void>;
  onSaveProfit?: (profit: number, note: string, isSavedNow: boolean) => Promise<void>;
  onEditInvoice?: () => void;
}

export const InvoiceDraftModal: React.FC<InvoiceDraftModalProps> = ({
  invoice,
  ownerName,
  settings,
  installerTechnicians = [],
  hideCostPrice = false,
  onUpdateSettings,
  isAlreadySaved = false,
  onClose,
  onConfirmSale,
  onSaveProfit,
  onEditInvoice,
}) => {
  const [paperMode, setPaperMode] = useState<'a5' | 'thermal80'>('a5');
  const [busyAction, setBusyAction] = useState<'pdf' | 'print' | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [lastPdfBlob, setLastPdfBlob] = useState<{ blob: Blob; fileName: string } | null>(null);
  const [savedNow, setSavedNow] = useState(isAlreadySaved);
  const savingLockRef = useRef(false);
  const [profitInput, setProfitInput] = useState(() =>
    typeof invoice.manualProfitCheck === 'number'
      ? formatSignedNumberInput(String(Math.round(invoice.manualProfitCheck)))
      : ''
  );
  const [profitNoteInput, setProfitNoteInput] = useState(() => invoice.profitCheckNote || '');
  const [savingProfit, setSavingProfit] = useState(false);
  const [showQrOnBill, setShowQrOnBill] = useState<boolean>(
    settings ? settings.qrPaymentEnabled !== false : true
  );
  const [showQuickQrSetup, setShowQuickQrSetup] = useState(false);

  const [quickMode, setQuickMode] = useState<'vietqr' | 'custom_image'>(
    settings?.qrMode || invoice.paymentQr?.mode || 'vietqr'
  );
  const [quickBankBin, setQuickBankBin] = useState(
    settings?.bankBin || invoice.paymentQr?.bankBin || '970422'
  );
  const [quickAccountNumber, setQuickAccountNumber] = useState(
    settings?.bankAccountNumber || invoice.paymentQr?.bankAccountNumber || ''
  );
  const [quickAccountName, setQuickAccountName] = useState(
    settings?.bankAccountName || invoice.paymentQr?.bankAccountName || ''
  );
  const [quickCustomQrImage, setQuickCustomQrImage] = useState(
    settings?.customBankQrImage || invoice.paymentQr?.customQrImage || ''
  );
  const [overrideQr, setOverrideQr] = useState<SaleInvoice['paymentQr'] | null>(null);

  const [qrImageUrl, setQrImageUrl] = useState('');
  const invoiceRef = useRef<HTMLDivElement | null>(null);
  const quickQrUploadRef = useRef<HTMLInputElement | null>(null);

  const activePaymentQr = useMemo(() => {
    if (overrideQr) return overrideQr;
    if (invoice.paymentQr && (invoice.paymentQr.bankAccountNumber || invoice.paymentQr.customQrImage)) {
      return invoice.paymentQr;
    }
    if (settings && (settings.bankAccountNumber || settings.customBankQrImage)) {
      return {
        mode: settings.qrMode || 'vietqr',
        bankBin: settings.bankBin,
        bankName: settings.bankName,
        bankAccountNumber: settings.bankAccountNumber,
        bankAccountName: settings.bankAccountName,
        customQrImage: settings.customBankQrImage,
      };
    }
    return undefined;
  }, [overrideQr, invoice.paymentQr, settings]);

  const hasValidQrConfig = Boolean(
    activePaymentQr &&
      ((activePaymentQr.mode === 'custom_image' && activePaymentQr.customQrImage) ||
        (activePaymentQr.mode !== 'custom_image' &&
          activePaymentQr.bankBin &&
          activePaymentQr.bankAccountNumber))
  );

  const transferNote = sanitizeVietQRText(`TT ${invoice.invoiceCode}`).slice(0, 40);
  const qrTransferAmount =
    typeof invoice.debtAmount === 'number' && invoice.debtAmount > 0
      ? invoice.debtAmount
      : invoice.totalAmount;

  useEffect(() => {
    let cancelled = false;
    if (!showQrOnBill || !activePaymentQr) {
      setQrImageUrl('');
      return;
    }

    if (activePaymentQr.mode === 'custom_image' && activePaymentQr.customQrImage) {
      setQrImageUrl(activePaymentQr.customQrImage);
      return;
    }

    if (activePaymentQr.bankBin && activePaymentQr.bankAccountNumber) {
      generateVietQRDataUrl(
        {
          bankBin: activePaymentQr.bankBin,
          accountNumber: activePaymentQr.bankAccountNumber,
          amount: qrTransferAmount,
          description: transferNote,
        },
        240
      )
        .then((url) => {
          if (!cancelled) setQrImageUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrImageUrl('');
        });
    } else {
      setQrImageUrl('');
    }

    return () => {
      cancelled = true;
    };
  }, [showQrOnBill, activePaymentQr, qrTransferAmount, transferNote]);

  const handleQuickUploadQrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.85);
      setQuickCustomQrImage(compressed);
      setQuickMode('custom_image');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveQuickQr = async () => {
    const nextPaymentQr: SaleInvoice['paymentQr'] = {
      mode: quickMode,
      bankBin: quickBankBin,
      bankName: getBankShortName(quickBankBin),
      bankAccountNumber: quickAccountNumber.trim(),
      bankAccountName: quickAccountName.trim().toUpperCase(),
      customQrImage: quickCustomQrImage,
    };

    setOverrideQr(nextPaymentQr);
    setShowQrOnBill(true);
    setShowQuickQrSetup(false);

    if (settings && onUpdateSettings) {
      await onUpdateSettings({
        ...settings,
        qrPaymentEnabled: true,
        qrMode: quickMode,
        bankBin: quickBankBin,
        bankName: getBankShortName(quickBankBin),
        bankAccountNumber: quickAccountNumber.trim(),
        bankAccountName: quickAccountName.trim().toUpperCase(),
        customBankQrImage: quickCustomQrImage,
      });
    }
    setStatusMessage('Đã lưu mã QR chuyển khoản & chèn vào cuối hóa đơn.');
  };

  useEffect(() => {
    setProfitInput(
      typeof invoice.manualProfitCheck === 'number'
        ? formatSignedNumberInput(String(Math.round(invoice.manualProfitCheck)))
        : ''
    );
    setProfitNoteInput(invoice.profitCheckNote || '');
  }, [invoice.id, invoice.manualProfitCheck, invoice.profitCheckNote]);

  const isQuote = invoice.documentType === 'quote';

  const handleQuickSaveProfit = async () => {
    if (!onSaveProfit || isQuote || hideCostPrice) return;
    const parsed = parseSignedVNDInput(profitInput);
    if (parsed === null) {
      setStatusMessage('Vui lòng nhập số tiền lãi hóa đơn trước khi lưu.');
      return;
    }
    setSavingProfit(true);
    try {
      await onSaveProfit(parsed, profitNoteInput.trim(), savedNow);
      setStatusMessage(`Đã lưu lãi nội bộ cho đơn ${invoice.invoiceCode}: ${formatVND(parsed)} (không in ra bill khách).`);
    } finally {
      setSavingProfit(false);
    }
  };

  const ensureSaved = async () => {
    if (savedNow || savingLockRef.current || !onConfirmSale) return;
    savingLockRef.current = true;
    try {
      let profitOverride: { manualProfitCheck?: number; profitCheckNote?: string } | undefined;
      if (!isQuote && !hideCostPrice) {
        const parsed = parseSignedVNDInput(profitInput);
        if (parsed !== null) {
          profitOverride = {
            manualProfitCheck: parsed,
            profitCheckNote: profitNoteInput.trim() || undefined,
          };
        }
      }
      await onConfirmSale(profitOverride);
      setSavedNow(true);
    } finally {
      savingLockRef.current = false;
    }
  };

  const handleExportPDF = async () => {
    if (!invoiceRef.current) return;
    setBusyAction('pdf');
    setStatusMessage('');
    try {
      await ensureSaved();
      const result = await exportInvoiceElementToPDF(
        invoiceRef.current,
        invoice.invoiceCode,
        paperMode
      );
      if (result.ok && result.blob) {
        setLastPdfBlob({ blob: result.blob, fileName: result.fileName });
        setStatusMessage(
          isQuote
            ? `Đã lưu báo giá tạm & xuất file ${result.fileName}`
            : `Đã lưu đơn hàng & xuất file ${result.fileName}`
        );
      } else {
        setStatusMessage(result.error || 'Không thể tạo PDF.');
      }
    } catch {
      setStatusMessage('Có lỗi khi lưu hoặc xuất PDF.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleWifiPrint = async () => {
    setBusyAction('print');
    setStatusMessage('');
    try {
      await ensureSaved();
      setTimeout(() => {
        window.print();
      }, 120);
      setStatusMessage('Đã mở hộp thoại in hệ thống / máy in WiFi.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSharePDF = async () => {
    if (!lastPdfBlob) return;
    const shared = await sharePDFOnMobile(
      lastPdfBlob.blob,
      lastPdfBlob.fileName,
      isQuote ? `Bảng báo giá tạm ${invoice.invoiceCode}` : `Hóa đơn ${invoice.invoiceCode}`
    );
    if (!shared) {
      setStatusMessage('Trình duyệt không hỗ trợ chia sẻ trực tiếp, file PDF đã được tải về máy.');
    }
  };

  const warrantyItems = invoice.items.filter((it) => !it.isAccessory && it.warrantyMonths > 0);
  const saleDateISO = invoice.createdAt.split('T')[0];

  const hasAirConditionerItem = invoice.items.some(
    (it) =>
      !it.isAccessory &&
      /máy lạnh|may lanh|điều hòa|dieu hoa/i.test(`${it.category} ${it.name} ${it.model}`)
  );

  const printedInstallers = useMemo(() => {
    if (!hasAirConditionerItem) return [];
    if (Array.isArray(invoice.installerContacts)) {
      return invoice.installerContacts;
    }
    const active = installerTechnicians.filter((t) => t.isActive);
    const defaults = active.filter((t) => t.isDefaultOnBill !== false);
    return (defaults.length > 0 ? defaults : active).map((t) => ({
      name: t.name,
      phone: t.phone,
      area: t.area,
      specialty: t.specialty,
      note: t.note,
    }));
  }, [hasAirConditionerItem, invoice.installerContacts, installerTechnicians]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-sm">
      {/* Top Toolbar */}
      <div className="no-print flex items-center justify-between gap-3 bg-white dark:bg-[#141418] border-b border-zinc-200 dark:border-zinc-800 px-4 py-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
            {isQuote
              ? savedNow
                ? `Bảng báo giá tạm ${invoice.invoiceCode}`
                : 'Xem Nháp Bảng Báo Giá Tạm — Không Trừ Kho'
              : savedNow
              ? `Hóa đơn ${invoice.invoiceCode}`
              : 'Bản In Nháp — Kiểm Tra Trước Khi Xuất'}
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
            {isQuote
              ? 'Phiếu báo giá tham khảo cho khách — Không trừ hàng tồn kho'
              : savedNow
              ? 'Đã trừ tồn kho & lưu bảo hành'
              : 'Chưa trừ kho — Kiểm tra kỹ rồi bấm xuất PDF hoặc In WiFi'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white shrink-0"
          aria-label="Đóng bản xem trước"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Paper Mode & QR Switcher */}
      <div className="no-print bg-zinc-100 dark:bg-[#09090B] border-b border-zinc-200 dark:border-zinc-800 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-center gap-2 shrink-0">
        <div className="inline-flex rounded-xl bg-white dark:bg-[#141418] p-1 border border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setPaperMode('a5')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
              paperMode === 'a5' ? 'bg-[#FACC15] text-zinc-950' : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            Khổ A4 / A5 Chuẩn
          </button>
          <button
            type="button"
            onClick={() => setPaperMode('thermal80')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
              paperMode === 'thermal80'
                ? 'bg-[#FACC15] text-zinc-950'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            Bill Máy In Nhiệt 80mm
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5">
          {hasValidQrConfig && (
            <button
              type="button"
              onClick={() => setShowQrOnBill((v) => !v)}
              className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                showQrOnBill
                  ? 'border-[#FACC15] bg-amber-50 dark:bg-yellow-500/15 text-amber-700 dark:text-[#FACC15]'
                  : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{showQrOnBill ? 'Đang hiện QR CK' : 'Đang ẩn QR CK'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowQuickQrSetup((v) => !v)}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white transition whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
            <span>{hasValidQrConfig ? 'Đổi QR CK' : '+ Cài đặt QR chuyển khoản'}</span>
          </button>
        </div>
      </div>

      {/* Inline Quick QR Setup Panel */}
      {showQuickQrSetup && (
        <div className="no-print bg-white dark:bg-[#141418] border-b border-zinc-200 dark:border-zinc-800 px-4 py-3 shrink-0">
          <div className="max-w-xl mx-auto space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                Cài đặt nhanh QR chuyển khoản in cuối bill
              </div>
              <button
                type="button"
                onClick={() => setShowQuickQrSetup(false)}
                className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                Đóng
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-zinc-100 dark:bg-[#09090B] p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setQuickMode('vietqr')}
                className={`min-h-[36px] rounded-lg text-xs font-bold ${
                  quickMode === 'vietqr' ? 'bg-[#FACC15] text-zinc-950' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                VietQR theo số tài khoản
              </button>
              <button
                type="button"
                onClick={() => setQuickMode('custom_image')}
                className={`min-h-[36px] rounded-lg text-xs font-bold ${
                  quickMode === 'custom_image' ? 'bg-[#FACC15] text-zinc-950' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Tải ảnh QR có sẵn
              </button>
            </div>

            {quickMode === 'vietqr' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={quickBankBin}
                  onChange={(e) => setQuickBankBin(e.target.value)}
                  className="min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-white"
                >
                  {VIETNAM_BANKS.map((bank) => (
                    <option key={bank.bin} value={bank.bin}>
                      {bank.shortName}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  value={quickAccountNumber}
                  onChange={(e) => setQuickAccountNumber(e.target.value)}
                  placeholder="Số tài khoản"
                  className="min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-mono font-bold text-amber-700 dark:text-[#FACC15]"
                />
                <input
                  type="text"
                  value={quickAccountName}
                  onChange={(e) => setQuickAccountName(e.target.value.toUpperCase())}
                  placeholder="Tên chủ tài khoản"
                  className="min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs uppercase text-zinc-900 dark:text-white"
                />
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => quickQrUploadRef.current?.click()}
                  className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-3 py-1.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                  <span>{quickCustomQrImage ? 'Đổi ảnh QR' : 'Chọn ảnh QR từ máy'}</span>
                </button>
                {quickCustomQrImage && (
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">Đã chọn ảnh QR</span>
                )}
                <input
                  ref={quickQrUploadRef}
                  type="file"
                  accept="image/*"
                  onChange={handleQuickUploadQrImage}
                  className="hidden"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveQuickQr}
                className="min-h-[38px] rounded-xl bg-[#FACC15] px-4 text-xs font-extrabold text-zinc-950"
              >
                Lưu &amp; Chèn QR cuối bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Paper Invoice Preview (stays crisp white/black for real printing & PDF) */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center items-start">
        <div
          ref={invoiceRef}
          className={`print-only-sheet bg-white text-slate-900 shadow-xl border border-slate-200 ${
            paperMode === 'thermal80'
              ? 'w-[320px] p-4 text-xs'
              : 'w-full max-w-[680px] p-6 sm:p-8 rounded-xl text-sm'
          }`}
        >
          {/* Store Header */}
          <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
            <img
              src={invoice.storeLogo || settings?.storeLogo || STORE_LOGO_PATH}
              alt={`Logo ${invoice.storeName || settings?.storeName || 'cửa hàng'}`}
              className="w-12 h-12 rounded-full object-cover mx-auto mb-1.5 border border-slate-300"
            />
            <h3 className={paperMode === 'thermal80' ? 'text-base font-bold' : 'text-xl font-bold'}>
              {invoice.storeName || settings?.storeName || 'Điện máy siêu rẽ'}
            </h3>
            <p className="text-slate-600 text-xs mt-0.5">{invoice.storeAddress}</p>
            <p className="text-slate-700 text-xs font-medium tabular-nums">
              {ownerName ? `${ownerName} · ` : ''}ĐT / Zalo: {invoice.storePhone}
            </p>
            <div className="mt-2 pt-2 border-t border-slate-100">
              <div className="font-bold tracking-tight uppercase text-slate-900 text-base">
                {isQuote ? 'Bảng Báo Giá Tạm' : 'Phiếu Giao Hàng & Bảo Hành'}
              </div>
              {invoice.status === 'cancelled' && (
                <div className="mt-1 inline-block rounded border border-red-600 px-2 py-0.5 text-[11px] font-bold text-red-700 uppercase">
                  Đơn hàng đã hủy{invoice.cancelReason ? `: ${invoice.cancelReason}` : ''}
                </div>
              )}
              <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {isQuote ? 'Mã báo giá' : 'Mã đơn'}: {invoice.invoiceCode} · Ngày: {formatDateVN(saleDateISO)}
                {isQuote && invoice.quoteValidDays
                  ? ` · Hiệu lực: ${invoice.quoteValidDays} ngày`
                  : ''}
              </div>
            </div>
          </div>

          {/* Customer & Delivery Details */}
          <div className="space-y-1 text-xs sm:text-sm border-b border-dashed border-slate-300 pb-3 mb-3">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 shrink-0">Khách hàng:</span>
              <span className="font-semibold text-right">
                {invoice.customerName || 'Khách lẻ'} {invoice.customerPhone ? `· ${invoice.customerPhone}` : ''}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 shrink-0">Địa chỉ giao:</span>
              <span className="text-right">{invoice.deliveryAddress || 'Nhận tại cửa hàng'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 shrink-0">
                {isQuote ? 'Dự kiến giao:' : 'Giờ giao hàng:'}
              </span>
              <span className="font-medium text-right tabular-nums">
                {formatDateTimeVN(invoice.deliveryTime) || (isQuote ? 'Thỏa thuận khi chốt đơn' : 'Giao ngay')}
              </span>
            </div>
          </div>

          {/* Line Items */}
          <div className="mb-3">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-slate-300 text-left text-xs text-slate-500">
                  <th className="py-1.5 font-semibold">Sản phẩm / Phụ kiện</th>
                  <th className="py-1.5 font-semibold text-center w-10">SL</th>
                  <th className="py-1.5 font-semibold text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoice.items.map((item, idx) => (
                  <tr key={idx} className="align-top">
                    <td className="py-2 pr-2">
                      <div className="font-semibold text-slate-900">{item.name}</div>
                      {item.condition && item.condition !== 'moi' && (
                        <div className="text-[11px] font-medium text-slate-600">
                          Tình trạng: {getProductConditionLabel(item.condition)}
                        </div>
                      )}
                      {item.isAccessory && (
                        <div className="text-[11px] text-slate-500">Phụ kiện đi kèm</div>
                      )}
                      {item.serials.length > 0 && (
                        <div className="text-[11px] font-mono text-slate-600 mt-0.5 break-all">
                          Serial/IMEI: {item.serials.join(', ')}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        Đơn giá: {formatVND(item.unitPrice)}
                      </div>
                    </td>
                    <td className="py-2 text-center font-medium tabular-nums">{item.quantity}</td>
                    <td className="py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                      {formatVND(item.unitPrice * item.quantity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="border-t border-dashed border-slate-300 pt-2.5 space-y-1 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Tiền hàng &amp; phụ kiện</span>
              <span className="font-medium tabular-nums">{formatVND(invoice.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Phí giao hàng</span>
              <span className="font-medium tabular-nums">
                {invoice.deliveryFee > 0 ? formatVND(invoice.deliveryFee) : 'Miễn phí'}
              </span>
            </div>
            {(invoice.installationFee || 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Phí lắp đặt</span>
                <span className="font-medium tabular-nums">
                  {formatVND(invoice.installationFee || 0)}
                </span>
              </div>
            )}
            {(invoice.discountAmount || 0) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Giảm giá</span>
                <span className="font-medium tabular-nums">
                  -{formatVND(invoice.discountAmount || 0)}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-bold text-slate-900">
              <span>{isQuote ? 'TỔNG CỘNG BÁO GIÁ' : 'TỔNG THANH TOÁN'}</span>
              <span className="tabular-nums">{formatVND(invoice.totalAmount)}</span>
            </div>
            {!isQuote && (typeof invoice.paidAmount === 'number' || (invoice.paymentMethods && invoice.paymentMethods.length > 0)) && (
              <div className="pt-1.5 border-t border-slate-200 space-y-0.5 text-xs">
                {invoice.paymentMethods && invoice.paymentMethods.length > 0 && (
                  <div className="flex justify-between gap-2 text-slate-600">
                    <span>Hình thức thanh toán</span>
                    <span className="font-medium text-right tabular-nums">
                      {invoice.paymentMethods
                        .map((pm) => {
                          const label =
                            pm.method === 'cash'
                              ? 'Tiền mặt'
                              : pm.method === 'transfer'
                              ? 'Chuyển khoản'
                              : 'Thẻ';
                          return `${label}: ${formatVND(pm.amount)}`;
                        })
                        .join(' · ')}
                    </span>
                  </div>
                )}
                {typeof invoice.paidAmount === 'number' && (
                  <div className="flex justify-between text-slate-700">
                    <span>Khách đã thanh toán</span>
                    <span className="font-semibold tabular-nums">{formatVND(invoice.paidAmount)}</span>
                  </div>
                )}
                {(invoice.debtAmount || 0) > 0 && (
                  <div className="flex justify-between font-bold text-red-700">
                    <span>Còn nợ lại</span>
                    <span className="tabular-nums">{formatVND(invoice.debtAmount || 0)}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Automatic Warranty Block */}
          <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1.5">
            <div className="font-bold text-slate-900 uppercase">
              {isQuote ? 'Thông Tin Bảo Hành & Lưu Ý Báo Giá' : 'Thông Tin Bảo Hành Chính Hãng'}
            </div>
            {warrantyItems.map((item, idx) => (
              <div key={idx} className="text-slate-700 leading-relaxed">
                <div>
                  • <strong>{item.model || item.name}</strong>: Bảo hành{' '}
                  <strong>{item.warrantyMonths} tháng</strong>
                  {!isQuote &&
                    ` (Từ ${formatDateVN(saleDateISO)} đến ${addMonthsToDateVN(
                      saleDateISO,
                      item.warrantyMonths
                    )})`}
                </div>
                {item.serials.length > 0 && (
                  <div className="font-mono text-[11px] text-slate-600 pl-2">
                    Số Serial/IMEI: {item.serials.join(', ')}
                  </div>
                )}
              </div>
            ))}
            {invoice.brandWarranties && invoice.brandWarranties.length > 0 && (
              <div className="pt-1.5 border-t border-slate-200 space-y-1">
                {invoice.brandWarranties.map((bw, idx) => (
                  <div key={idx} className="text-slate-800 leading-relaxed">
                    <div>
                      • <strong>Hotline Bảo hành {bw.brandName}:</strong>{' '}
                      <strong className="font-mono tabular-nums">{bw.hotline}</strong> ({bw.defaultMonths} tháng ·{' '}
                      {bw.warrantyType === 'electronic'
                        ? 'Bảo hành điện tử'
                        : `Bảo hành tại: ${bw.warrantyAddress}`})
                    </div>
                    {bw.warrantyType === 'electronic' && bw.warrantyAddress && (
                      <div className="text-[11px] text-slate-600 pl-2">
                        Đơn vị tiếp nhận: {bw.warrantyAddress}
                      </div>
                    )}
                    {bw.rules && (
                      <div className="text-[11px] text-slate-600 pl-2">
                        Quy định BH: {bw.rules}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {invoice.warrantyNote && (
              <div className="text-slate-600 pt-1 border-t border-slate-200">
                {isQuote ? 'Ghi chú báo giá: ' : 'Ghi chú: '}
                {invoice.warrantyNote}
              </div>
            )}
            {hasAirConditionerItem && (
              <div className="pt-1.5 border-t border-slate-200 text-slate-800 space-y-1">
                <div className="font-semibold leading-relaxed">
                  * Lưu ý máy lạnh: Máy chưa bao gồm công lắp đặt và vật tư phát sinh, nếu có nhu cầu lắp đặt vui lòng liên hệ thợ cộng tác viên
                  {printedInstallers.length > 0 ? ':' : ` (hoặc gọi cửa hàng ${invoice.storePhone} để được kết nối).`}
                </div>
                {printedInstallers.length > 0 && (
                  <div className="pl-2 space-y-0.5 text-[11px] text-slate-700">
                    {printedInstallers.map((tech, idx) => (
                      <div key={idx} className="leading-snug tabular-nums">
                        • <strong>{tech.name}</strong> — ĐT: <strong className="font-mono">{tech.phone}</strong>
                        {tech.area ? ` (${tech.area})` : ''}
                        {tech.note ? ` · ${tech.note}` : ''}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {isQuote && (
              <div className="text-[11px] font-medium text-slate-500 pt-1 border-t border-slate-200">
                * Đây là bảng báo giá tạm tham khảo, chưa có giá trị xuất kho/kích hoạt bảo hành cho đến khi khách hàng chốt đơn.
              </div>
            )}
          </div>

          {/* Signatures */}
          <div className="mt-5 pt-3 border-t border-dashed border-slate-300 grid grid-cols-2 gap-4 text-center text-xs">
            <div>
              <div className="font-semibold text-slate-800">
                {isQuote ? 'Khách hàng tham khảo' : 'Khách hàng nhận hàng'}
              </div>
              <div className="text-slate-400 mt-8">(Ký &amp; ghi rõ họ tên)</div>
            </div>
            <div>
              <div className="font-semibold text-slate-800">
                {isQuote ? 'Người lập báo giá' : 'Đại diện cửa hàng'}
              </div>
              <div className="text-slate-400 mt-8">
                {isQuote ? '(Báo giá tạm theo thời giá)' : '(Đã kiểm tra & giao đủ)'}
              </div>
            </div>
          </div>

          {/* Bank Transfer QR Code at Bottom of Bill */}
          {showQrOnBill && qrImageUrl && activePaymentQr && (
            <div className="mt-4 pt-3 border-t border-dashed border-slate-300 break-inside-avoid">
              {paperMode === 'thermal80' ? (
                <div className="text-center space-y-1.5">
                  <div className="font-bold uppercase text-slate-900 text-[11px]">
                    Quét QR Chuyển Khoản Thanh Toán
                  </div>
                  <div className="inline-block p-1.5 bg-white border border-slate-300 rounded-lg">
                    <img
                      src={qrImageUrl}
                      alt="QR Chuyển khoản"
                      className="w-32 h-32 object-contain mx-auto"
                    />
                  </div>
                  {activePaymentQr.mode !== 'custom_image' ? (
                    <div className="text-[11px] text-slate-800 leading-tight space-y-0.5">
                      <div className="font-bold">
                        {activePaymentQr.bankName || getBankShortName(activePaymentQr.bankBin)} ·{' '}
                        <span className="font-mono">{activePaymentQr.bankAccountNumber}</span>
                      </div>
                      {activePaymentQr.bankAccountName && (
                        <div className="font-semibold uppercase">{activePaymentQr.bankAccountName}</div>
                      )}
                      <div className="font-bold tabular-nums">
                        Số tiền: {formatVND(qrTransferAmount)}
                      </div>
                      <div className="font-mono text-[10px] text-slate-600">ND: {transferNote}</div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-800 leading-tight space-y-0.5">
                      {activePaymentQr.bankAccountNumber && (
                        <div className="font-mono font-bold">
                          {activePaymentQr.bankName ? `${activePaymentQr.bankName} · ` : ''}
                          {activePaymentQr.bankAccountNumber}
                        </div>
                      )}
                      {activePaymentQr.bankAccountName && (
                        <div className="font-semibold uppercase">{activePaymentQr.bankAccountName}</div>
                      )}
                      <div className="font-bold tabular-nums">
                        Số tiền: {formatVND(qrTransferAmount)}
                      </div>
                      <div className="font-mono text-[10px] text-slate-600">ND: {transferNote}</div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-slate-300 bg-slate-50/70 p-3 flex items-center gap-4">
                  <div className="p-1.5 bg-white border border-slate-300 rounded-lg shrink-0">
                    <img
                      src={qrImageUrl}
                      alt="QR Chuyển khoản"
                      className="w-24 h-24 object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1 text-xs space-y-1 text-slate-800">
                    <div className="font-bold text-slate-900 uppercase">
                      Quét Mã QR Chuyển Khoản Ngân Hàng
                    </div>
                    {activePaymentQr.bankAccountNumber && (
                      <div>
                        Ngân hàng:{' '}
                        <strong>
                          {activePaymentQr.bankName || getBankShortName(activePaymentQr.bankBin)}
                        </strong>{' '}
                        · STK: <strong className="font-mono">{activePaymentQr.bankAccountNumber}</strong>
                      </div>
                    )}
                    {activePaymentQr.bankAccountName && (
                      <div>
                        Chủ tài khoản:{' '}
                        <strong className="uppercase">{activePaymentQr.bankAccountName}</strong>
                      </div>
                    )}
                    <div className="tabular-nums">
                      Số tiền cần thanh toán: <strong className="text-slate-900">{formatVND(qrTransferAmount)}</strong>
                    </div>
                    <div className="text-[11px] text-slate-600 font-mono">
                      Nội dung CK: <strong>{transferNote}</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Thank-you Footer Note */}
          {(invoice.invoiceFooterNote ?? settings?.invoiceFooterNote ?? DEFAULT_INVOICE_FOOTER_NOTE).trim() && (
            <div className="mt-4 pt-3 border-t border-dashed border-slate-300 text-center text-xs font-semibold text-slate-800 whitespace-pre-line leading-relaxed break-inside-avoid">
              {(invoice.invoiceFooterNote ?? settings?.invoiceFooterNote ?? DEFAULT_INVOICE_FOOTER_NOTE).trim()}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="no-print bg-white dark:bg-[#141418] border-t border-zinc-200 dark:border-zinc-800 px-4 py-3 pb-safe shrink-0 space-y-2.5">
        {!isQuote && !hideCostPrice && invoice.status !== 'cancelled' && onSaveProfit && (
          <div className="max-w-2xl mx-auto rounded-xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="text-[11px] font-bold text-amber-700 dark:text-[#FACC15] whitespace-nowrap shrink-0">
              Lãi từ hóa đơn (nội bộ):
            </div>
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={profitInput}
                onChange={(e) => setProfitInput(formatSignedNumberInput(e.target.value))}
                placeholder="Nhập tiền lãi (VNĐ)..."
                aria-label="Điền lãi từ hóa đơn (nội bộ)"
                className="w-full min-h-[36px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] placeholder:text-zinc-500 tabular-nums focus:border-[#FACC15] focus:outline-none"
              />
              <input
                type="text"
                value={profitNoteInput}
                onChange={(e) => setProfitNoteInput(e.target.value)}
                placeholder="Ghi chú lãi (VD: trừ ship 80k)..."
                aria-label="Ghi chú lãi hóa đơn"
                className="w-full min-h-[36px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-300 dark:border-zinc-700 px-2.5 py-1 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleQuickSaveProfit}
              disabled={savingProfit}
              className="min-h-[36px] rounded-lg bg-zinc-50 dark:bg-[#1C1C22] border border-amber-500/80 dark:border-[#FACC15]/70 hover:bg-[#FACC15] hover:text-zinc-950 px-3 py-1 text-xs font-extrabold text-amber-700 dark:text-[#FACC15] whitespace-nowrap transition shrink-0 disabled:opacity-60"
            >
              {savingProfit ? 'Đang lưu...' : savedNow ? 'Cập nhật lãi' : 'Gắn lãi vào đơn'}
            </button>
          </div>
        )}
        {statusMessage && (
          <div className="max-w-2xl mx-auto flex items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/30 px-3 py-2 text-xs text-amber-700 dark:text-yellow-300 font-medium">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-amber-700 dark:text-[#FACC15]" />
              {statusMessage}
            </span>
            {lastPdfBlob && (
              <button
                type="button"
                onClick={handleSharePDF}
                className="inline-flex items-center gap-1 rounded-lg bg-[#FACC15] px-2.5 py-1 text-zinc-950 font-bold shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
                Gửi Zalo
              </button>
            )}
          </div>
        )}
        <div className="max-w-2xl mx-auto flex flex-wrap sm:flex-nowrap items-center gap-2.5">
          {savedNow && !isQuote && onEditInvoice && invoice.status !== 'cancelled' ? (
            <button
              type="button"
              onClick={onEditInvoice}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/70 dark:border-[#FACC15]/60 bg-zinc-50 dark:bg-[#1C1C22] px-3.5 py-3 text-xs sm:text-sm font-bold text-amber-700 dark:text-[#FACC15] hover:bg-zinc-200 dark:hover:bg-zinc-800 min-h-[48px]"
            >
              <Edit3 className="w-4 h-4" />
              <span>Sửa đơn</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="hidden sm:flex flex-1 items-center justify-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-4 py-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-800 min-h-[48px]"
            >
              {savedNow ? 'Đóng' : isQuote ? 'Sửa báo giá' : 'Sửa lại đơn'}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={busyAction !== null}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[#FACC15] px-4 py-3 text-sm font-extrabold text-zinc-950 hover:bg-yellow-300 active:scale-[0.98] transition disabled:opacity-60 min-h-[48px]"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span>
              {busyAction === 'pdf'
                ? 'Đang tạo PDF...'
                : savedNow
                ? 'Tải PDF'
                : isQuote
                ? 'Lưu & Xuất PDF Báo Giá'
                : 'Lưu & Xuất PDF'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleWifiPrint}
            disabled={busyAction !== null}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 px-4 py-3 text-sm font-bold text-zinc-900 dark:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 active:scale-[0.98] transition disabled:opacity-60 min-h-[48px]"
          >
            <Printer className="w-4 h-4 shrink-0 text-amber-700 dark:text-[#FACC15]" />
            <span>
              {savedNow
                ? isQuote
                  ? 'In Báo Giá WiFi'
                  : 'In Máy WiFi'
                : isQuote
                ? 'Lưu & In Báo Giá'
                : 'Lưu & In WiFi'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
