import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  CheckCircle2,
  Cloud,
  Download,
  FileArchive,
  Image as ImageIcon,
  Loader2,
  Package,
  Receipt,
  Share2,
  ShieldAlert,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  BackupInspectionSummary,
  BackupRestoreMode,
  DealerQuoteFile,
  ProductItem,
  SaleInvoice,
  SecuritySettings,
} from '../types/inventory';
import {
  createSingleFileBackupPackage,
  estimateLiveBackupStats,
  formatBytesVN,
  inspectBackupFile,
  isGzipCompressionSupported,
  restoreInspectedBackup,
  SingleFileExportFormat,
  SingleFileExportProgress,
} from '../utils/singleFileBackup';

interface SingleFileBackupViewProps {
  products: ProductItem[];
  invoices: SaleInvoice[];
  customerQuotes: SaleInvoice[];
  quotes: DealerQuoteFile[];
  settings: SecuritySettings;
  onReloadDatabase: () => Promise<void>;
  onOpenGoogleSync?: () => void;
}

function formatDateTimeVN(iso?: string): string {
  if (!iso) return 'Không rõ';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SingleFileBackupView: React.FC<SingleFileBackupViewProps> = ({
  products,
  invoices,
  customerQuotes,
  quotes,
  settings,
  onReloadDatabase,
  onOpenGoogleSync,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [exportBusy, setExportBusy] = useState(false);
  const [exportProgress, setExportProgress] = useState<SingleFileExportProgress | null>(null);
  const [lastExportInfo, setLastExportInfo] = useState<{
    fileName: string;
    sizeBytes: number;
    embeddedImageCount: number;
    productCount: number;
    invoiceCount: number;
    dealerQuoteCount: number;
    warningsCount: number;
  } | null>(null);

  const [inspectBusy, setInspectBusy] = useState(false);
  const [inspection, setInspection] = useState<BackupInspectionSummary | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('replace');
  const [restoreSecurityLock, setRestoreSecurityLock] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);

  const [statusBanner, setStatusBanner] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const liveStats = useMemo(
    () => estimateLiveBackupStats(products, invoices, customerQuotes, quotes, settings),
    [products, invoices, customerQuotes, quotes, settings]
  );

  const gzipSupported = useMemo(() => isGzipCompressionSupported(), []);

  const triggerDownloadBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleExportSingleFile = async (format: SingleFileExportFormat, tryShare = false) => {
    setExportBusy(true);
    setStatusBanner(null);
    setExportProgress({ current: 0, total: 1, label: 'Đang chuẩn bị đóng gói...' });
    try {
      const result = await createSingleFileBackupPackage({
        format,
        onProgress: setExportProgress,
      });

      setLastExportInfo({
        fileName: result.fileName,
        sizeBytes: result.blob.size,
        embeddedImageCount: result.stats.embeddedImageCount,
        productCount: result.stats.productCount,
        invoiceCount: result.stats.invoiceCount,
        dealerQuoteCount: result.stats.dealerQuoteCount,
        warningsCount: result.warningsCount,
      });

      if (tryShare && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const mimeType =
          format === 'dmpro' ? 'application/octet-stream' : 'application/json';
        const shareFile = new File([result.blob], result.fileName, { type: mimeType });
        const canShareFiles =
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [shareFile] });

        if (canShareFiles) {
          try {
            await navigator.share({
              title: `Backup chuyển máy - ${settings.storeName || 'Điện máy'}`,
              text: `File backup trọn bộ dữ liệu & ${result.stats.embeddedImageCount} ảnh (${formatBytesVN(
                result.blob.size
              )}).`,
              files: [shareFile],
            });
            setStatusBanner({
              kind: 'success',
              text: `Đã tạo và mở chia sẻ 1 file "${result.fileName}" (${formatBytesVN(
                result.blob.size
              )}, gồm ${result.stats.embeddedImageCount} ảnh).`,
            });
            return;
          } catch (shareErr) {
            if ((shareErr as { name?: string })?.name === 'AbortError') {
              triggerDownloadBlob(result.blob, result.fileName);
              setStatusBanner({
                kind: 'info',
                text: `Đã tải về file "${result.fileName}". Bạn có thể gửi file này qua Zalo / Drive / USB sang máy mới.`,
              });
              return;
            }
          }
        }
      }

      triggerDownloadBlob(result.blob, result.fileName);
      setStatusBanner({
        kind: 'success',
        text: tryShare
          ? `Trình duyệt này chưa hỗ trợ gửi file trực tiếp nên đã tải về "${result.fileName}" (${formatBytesVN(
              result.blob.size
            )}). Hãy gửi file này qua Zalo / Drive / USB sang máy mới.`
          : `Đã xuất thành công 1 file duy nhất "${result.fileName}" (${formatBytesVN(
              result.blob.size
            )}, gồm sẵn ${result.stats.embeddedImageCount} ảnh).`,
      });
    } catch (err) {
      setStatusBanner({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể tạo file backup. Vui lòng thử lại.',
      });
    } finally {
      setExportBusy(false);
      setExportProgress(null);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setInspectBusy(true);
    setStatusBanner(null);
    try {
      const summary = await inspectBackupFile(file);
      setInspection(summary);
      setRestoreMode('replace');
      setRestoreSecurityLock(false);
    } catch (err) {
      setStatusBanner({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'File sao lưu không hợp lệ hoặc bị hỏng.',
      });
    } finally {
      setInspectBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!inspection) return;
    setRestoreBusy(true);
    setStatusBanner(null);
    try {
      const res = await restoreInspectedBackup(inspection, {
        mode: restoreMode,
        restoreSecurityLock,
      });
      await onReloadDatabase();
      const totalImg = Math.max(inspection.embeddedImageCount, res.restoredImagesCount);
      setStatusBanner({
        kind: 'success',
        text: `Khôi phục hoàn tất từ "${inspection.fileName}": ${res.productsCount} sản phẩm, ${res.invoicesCount} hóa đơn, ${res.quotesCount} bảng giá cùng toàn bộ ảnh (${totalImg} ảnh) đã sang máy này!`,
      });
      setInspection(null);
    } catch (err) {
      setStatusBanner({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Lỗi khi khôi phục dữ liệu từ file.',
      });
    } finally {
      setRestoreBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-amber-500/40 dark:border-[#FACC15]/30 p-4 sm:p-5 space-y-4 shadow-sm dark:shadow-none">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-amber-700 dark:text-[#FACC15]">
              <FileArchive className="w-5 h-5" />
              <h2 className="text-base sm:text-lg font-extrabold text-zinc-900 dark:text-white">
                Backup 1 File Duy Nhất — Chuyển Máy Không Cần Chép Ảnh
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-3xl leading-relaxed">
              Đóng gói toàn bộ <strong className="text-zinc-900 dark:text-zinc-100">kho hàng, hóa đơn, báo giá, danh mục, logo, mã QR</strong> và{' '}
              <strong className="text-amber-700 dark:text-[#FACC15]">100% hình ảnh đính kèm</strong> (ảnh sản phẩm, bill nhập hàng, bảng giá chụp ảnh) vào đúng{' '}
              <strong className="text-zinc-900 dark:text-zinc-100">1 file duy nhất</strong> để chuyển sang điện thoại hoặc máy tính mới.
            </p>
          </div>
          {onOpenGoogleSync && (
            <button
              type="button"
              onClick={onOpenGoogleSync}
              className="min-h-[42px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-center gap-2 shrink-0"
            >
              <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>Hoặc đồng bộ Google Drive</span>
            </button>
          )}
        </div>

        {/* 3-step transfer guide */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-[#FACC15] text-zinc-950 font-black text-xs flex items-center justify-center shrink-0">
              1
            </span>
            <div className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              <strong className="text-zinc-900 dark:text-white block">Trên máy cũ</strong>
              Bấm <strong>Tải 1 File Backup</strong> để gom hết dữ liệu + ảnh thành 1 file.
            </div>
          </div>
          <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-[#FACC15] text-zinc-950 font-black text-xs flex items-center justify-center shrink-0">
              2
            </span>
            <div className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              <strong className="text-zinc-900 dark:text-white block">Gửi sang máy mới</strong>
              Gửi 1 file đó qua Zalo (Cloud của tôi), USB hoặc Drive — không cần chép thư mục ảnh.
            </div>
          </div>
          <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-[#FACC15] text-zinc-950 font-black text-xs flex items-center justify-center shrink-0">
              3
            </span>
            <div className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              <strong className="text-zinc-900 dark:text-white block">Trên máy mới</strong>
              Chọn <strong>Khôi phục từ 1 file</strong> để nhận lại nguyên vẹn cả kho và ảnh.
            </div>
          </div>
        </div>
      </section>

      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-medium flex items-start justify-between gap-3 ${
            statusBanner.kind === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-200'
              : statusBanner.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-yellow-500/10 border-amber-300 dark:border-yellow-500/30 text-amber-800 dark:text-yellow-200'
          }`}
        >
          <div className="flex items-start gap-2">
            {statusBanner.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            ) : statusBanner.kind === 'error' ? (
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <FileArchive className="w-4 h-4 mt-0.5 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-current opacity-70 hover:opacity-100 shrink-0"
            aria-label="Đóng thông báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live Package Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Sản phẩm &amp; Tài sản</span>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums">
            {liveStats.productCount} mặt hàng
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            Gồm kho shop, đối tác &amp; tài sản
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15]" />
            <span>Ảnh đóng gói kèm</span>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-amber-700 dark:text-[#FACC15] mt-1 tabular-nums">
            {liveStats.embeddedImageCount} ảnh gốc
          </div>
          <div className="text-[11px] text-zinc-500 mt-1 truncate">
            SP: {liveStats.productPhotoCount} · Bill: {liveStats.importBillPhotoCount} · Bảng giá: {liveStats.quoteImageCount}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
            <span>Đơn hàng &amp; Bảng giá</span>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-zinc-900 dark:text-white mt-1 tabular-nums">
            {liveStats.invoiceCount} đơn · {liveStats.dealerQuoteCount} file
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            {liveStats.customerQuoteCount} báo giá khách hàng
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5 sm:p-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Logo &amp; QR thanh toán</span>
          </div>
          <div className="text-lg sm:text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
            Đóng gói sẵn
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            {liveStats.hasStoreLogo ? 'Có Logo shop' : 'Mặc định'}
            {liveStats.hasCustomQr ? ' + Ảnh QR ngân hàng' : ''}
          </div>
        </div>
      </div>

      {/* Main Action Columns: Export (Old Device) & Restore (New Device) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Export Panel */}
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
                <Download className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
                <span>1. Xuất 1 file Backup (Từ máy cũ)</span>
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                Tự động nhúng toàn bộ ảnh vào chung 1 file và khử trùng lặp ảnh giống nhau để file nhẹ hơn.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={exportBusy}
              onClick={() => handleExportSingleFile('json', false)}
              className="w-full min-h-[50px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 px-4 py-3 text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 transition"
            >
              {exportBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>Tải 1 File Backup Chuyển Máy (.json)</span>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => handleExportSingleFile('json', true)}
                className="min-h-[46px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-2 disabled:opacity-60 transition"
              >
                <Share2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Gửi sang máy mới (Zalo / Share)</span>
              </button>

              {gzipSupported && (
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={() => handleExportSingleFile('dmpro', false)}
                  className="min-h-[46px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-2 disabled:opacity-60 transition"
                >
                  <Archive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Tải bản nén siêu gọn (.dmpro)</span>
                </button>
              )}
            </div>
          </div>

          {exportProgress && (
            <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-700 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                  {exportProgress.label}
                </span>
                <span className="font-mono font-bold text-amber-700 dark:text-[#FACC15] tabular-nums shrink-0">
                  {exportProgress.current}/{exportProgress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-[#FACC15] transition-all duration-200"
                  style={{
                    width: `${
                      exportProgress.total > 0
                        ? Math.min(100, Math.round((exportProgress.current / exportProgress.total) * 100))
                        : 100
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {lastExportInfo && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 space-y-1 text-xs">
              <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">Đã đóng gói: {lastExportInfo.fileName}</span>
              </div>
              <div className="text-emerald-900/80 dark:text-emerald-200/80">
                Dung lượng: <strong>{formatBytesVN(lastExportInfo.sizeBytes)}</strong> ·{' '}
                {lastExportInfo.productCount} sản phẩm ·{' '}
                <strong>{lastExportInfo.embeddedImageCount} ảnh nhúng sẵn</strong> ·{' '}
                {lastExportInfo.invoiceCount} hóa đơn · {lastExportInfo.dealerQuoteCount} bảng giá.
              </div>
              {lastExportInfo.warningsCount > 0 && (
                <div className="text-amber-700 dark:text-amber-300 pt-1">
                  Lưu ý: Có {lastExportInfo.warningsCount} đường dẫn ảnh ngoài không tải được do mạng/CORS, vẫn giữ đường dẫn gốc.
                </div>
              )}
            </div>
          )}
        </section>

        {/* Restore Panel */}
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="text-base font-extrabold text-zinc-900 dark:text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>2. Khôi phục từ 1 file (Trên máy mới)</span>
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Chọn file <code className="font-mono font-semibold">.json</code> hoặc{' '}
              <code className="font-mono font-semibold">.dmpro</code> đã sao lưu từ máy cũ. Toàn bộ ảnh sản phẩm, bill nhập và cấu hình shop sẽ tự động hiển thị đầy đủ.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.dmpro,application/json,application/octet-stream,*/*"
            onChange={handleSelectRestoreFile}
            className="hidden"
          />

          <button
            type="button"
            disabled={inspectBusy || restoreBusy}
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[96px] rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-[#FACC15] bg-zinc-50 dark:bg-[#1C1C22] px-4 py-5 flex flex-col items-center justify-center gap-2 text-center transition disabled:opacity-60"
          >
            {inspectBusy ? (
              <Loader2 className="w-7 h-7 animate-spin text-amber-600 dark:text-[#FACC15]" />
            ) : (
              <ArrowRightLeft className="w-7 h-7 text-amber-600 dark:text-[#FACC15]" />
            )}
            <div className="text-sm font-extrabold text-zinc-900 dark:text-white">
              {inspectBusy ? 'Đang đọc và kiểm tra file backup...' : 'Chọn 1 file Backup (.json / .dmpro)'}
            </div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">
              Hệ thống sẽ cho bạn xem trước số lượng sản phẩm &amp; ảnh trước khi khôi phục
            </div>
          </button>

          <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 text-xs text-zinc-600 dark:text-zinc-400 space-y-1 leading-relaxed">
            <div className="font-bold text-zinc-900 dark:text-zinc-200">
              Tương thích mọi phiên bản backup:
            </div>
            <div>
              • Tự động dọn sạch 4 sản phẩm mẫu mặc định trên máy mới khi chọn chế độ <strong>Thay thế toàn bộ</strong>.
            </div>
            <div>
              • Giữ nguyên Key bản quyền đang kích hoạt trên máy mới và tự động đồng bộ lại danh sách 23 tổng đài bảo hành hãng.
            </div>
          </div>
        </section>
      </div>

      {/* Restore Confirmation Preview Modal */}
      {inspection && (
        <div
          className="fixed inset-0 z-50 bg-black/75 dark:bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => !restoreBusy && setInspection(null)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-zinc-900 dark:text-white truncate">
                  Xác nhận khôi phục dữ liệu
                </h3>
                <p className="text-xs text-zinc-500 truncate mt-0.5">{inspection.fileName}</p>
              </div>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => setInspection(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                aria-label="Đóng hộp thoại khôi phục"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* File Summary */}
              <div className="rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-700 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Tên cửa hàng:</span>
                  <strong className="text-zinc-900 dark:text-white truncate">{inspection.storeName}</strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Ngày tạo file:</span>
                  <strong className="text-zinc-800 dark:text-zinc-200">
                    {formatDateTimeVN(inspection.exportedAt)}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Dung lượng file:</span>
                  <strong className="text-zinc-800 dark:text-zinc-200">
                    {formatBytesVN(inspection.fileSizeBytes)}
                    {inspection.isCompressed ? ' (Nén .dmpro)' : ' (Chuẩn .json)'}
                  </strong>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-700">
                  <div className="rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-2.5 py-2">
                    <div className="text-[11px] text-zinc-500">Sản phẩm / Tài sản</div>
                    <div className="text-sm font-extrabold text-zinc-900 dark:text-white">
                      {inspection.productCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-2.5 py-2">
                    <div className="text-[11px] text-zinc-500">Ảnh kèm theo</div>
                    <div className="text-sm font-extrabold text-amber-700 dark:text-[#FACC15]">
                      {inspection.embeddedImageCount} ảnh
                    </div>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-2.5 py-2">
                    <div className="text-[11px] text-zinc-500">Hóa đơn bán</div>
                    <div className="text-sm font-extrabold text-zinc-900 dark:text-white">
                      {inspection.invoiceCount} đơn
                    </div>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-2.5 py-2">
                    <div className="text-[11px] text-zinc-500">Bảng giá đại lý</div>
                    <div className="text-sm font-extrabold text-zinc-900 dark:text-white">
                      {inspection.dealerQuoteCount} file
                    </div>
                  </div>
                </div>
              </div>

              {/* Restore Mode Selection */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  Chọn cách khôi phục lên máy này:
                </div>

                <label
                  className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition ${
                    restoreMode === 'replace'
                      ? 'border-[#FACC15] bg-[#FACC15]/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22]'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'replace'}
                    onChange={() => setRestoreMode('replace')}
                    className="mt-1 accent-[#FACC15]"
                  />
                  <div className="text-xs">
                    <div className="font-extrabold text-zinc-900 dark:text-white">
                      Thay thế toàn bộ dữ liệu máy này (Khuyên dùng khi chuyển máy)
                    </div>
                    <div className="text-zinc-600 dark:text-zinc-400 mt-0.5">
                      Xóa sạch sản phẩm mẫu mặc định &amp; dữ liệu cũ trên máy này, nạp đúng 100% từ file backup.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition ${
                    restoreMode === 'merge'
                      ? 'border-[#FACC15] bg-[#FACC15]/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1C22]'
                  }`}
                >
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'merge'}
                    onChange={() => setRestoreMode('merge')}
                    className="mt-1 accent-[#FACC15]"
                  />
                  <div className="text-xs">
                    <div className="font-extrabold text-zinc-900 dark:text-white">
                      Gộp thêm vào dữ liệu hiện có
                    </div>
                    <div className="text-zinc-600 dark:text-zinc-400 mt-0.5">
                      Giữ các sản phẩm/đơn đang có trên máy này và thêm/cập nhật bản ghi từ file backup.
                    </div>
                  </div>
                </label>
              </div>

              {inspection.hasSecurityLockData && (
                <label className="flex items-start gap-2.5 rounded-xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={restoreSecurityLock}
                    onChange={(e) => setRestoreSecurityLock(e.target.checked)}
                    className="mt-0.5 accent-[#FACC15]"
                  />
                  <div>
                    <div className="font-bold text-zinc-900 dark:text-white">
                      Chép luôn mã PIN &amp; cài đặt khóa màn hình từ máy cũ
                    </div>
                    <div className="text-zinc-500 mt-0.5">
                      Nếu tắt, máy mới giữ nguyên mã PIN hiện tại (mặc định 123456) để tránh quên PIN cũ.
                    </div>
                  </div>
                </label>
              )}

              {restoreMode === 'replace' && (
                <div className="rounded-xl bg-amber-50 dark:bg-yellow-500/10 border border-amber-300 dark:border-yellow-500/30 p-3 text-xs text-amber-800 dark:text-yellow-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Dữ liệu kho &amp; hóa đơn hiện tại trên máy này sẽ được thay bằng dữ liệu trong file backup.
                  </span>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={restoreBusy}
                onClick={() => setInspection(null)}
                className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] px-4 py-2 text-xs font-bold text-zinc-700 dark:text-zinc-300"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={restoreBusy}
                onClick={handleConfirmRestore}
                className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 px-5 py-2 text-xs font-extrabold text-zinc-950 inline-flex items-center gap-2 disabled:opacity-60"
              >
                {restoreBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Xác nhận khôi phục ngay</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
