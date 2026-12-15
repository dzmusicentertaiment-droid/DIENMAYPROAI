import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Link2,
  Loader2,
  QrCode,
  Send,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { APP_VERSION, AppApkReleaseInfo } from '../types/inventory';

interface AppApkDistributorCardProps {
  adminToken: string;
  storeName: string;
  apkInfo: AppApkReleaseInfo | null;
  onApkUpdated: (info: AppApkReleaseInfo) => void;
  onStatus: (msg: string) => void;
  onError: (msg: string) => void;
  onAuthExpired: () => void;
}

export function isSafeApkOrAppUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/download/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatApkBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AppApkDistributorCard: React.FC<AppApkDistributorCardProps> = ({
  adminToken,
  storeName,
  apkInfo,
  onApkUpdated,
  onStatus,
  onError,
  onAuthExpired,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('file');
  const [apkVersion, setApkVersion] = useState(apkInfo?.version || APP_VERSION);
  const [apkNotes, setApkNotes] = useState(apkInfo?.notes || '');
  const [externalUrlInput, setExternalUrlInput] = useState(apkInfo?.externalUrl || '');
  const [publicAppUrlInput, setPublicAppUrlInput] = useState(apkInfo?.publicAppUrl || '');
  const [uploading, setUploading] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [deletingApk, setDeletingApk] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [qrTarget, setQrTarget] = useState<'apk' | 'pwa'>('apk');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showBuildGuide, setShowBuildGuide] = useState(false);

  useEffect(() => {
    if (apkInfo?.version) setApkVersion(apkInfo.version);
    if (apkInfo?.notes !== undefined) setApkNotes(apkInfo.notes || '');
    if (apkInfo?.externalUrl !== undefined) setExternalUrlInput(apkInfo.externalUrl || '');
    if (apkInfo?.publicAppUrl !== undefined) setPublicAppUrlInput(apkInfo.publicAppUrl || '');
  }, [apkInfo]);

  const resolvedOrigin = useMemo(() => {
    if (apkInfo?.publicAppUrl && isSafeApkOrAppUrl(apkInfo.publicAppUrl)) {
      return apkInfo.publicAppUrl;
    }
    return typeof window !== 'undefined' ? window.location.origin : '';
  }, [apkInfo?.publicAppUrl]);

  const resolvedApkDownloadUrl = useMemo(() => {
    if (!apkInfo?.available || !apkInfo.downloadUrl) return '';
    if (!isSafeApkOrAppUrl(apkInfo.downloadUrl)) return '';
    if (apkInfo.downloadUrl.startsWith('/')) {
      return `${resolvedOrigin}${apkInfo.downloadUrl}`;
    }
    return apkInfo.downloadUrl;
  }, [apkInfo, resolvedOrigin]);

  const safeHrefDownload = useMemo(() => {
    if (!apkInfo?.available || !apkInfo.downloadUrl) return '';
    return isSafeApkOrAppUrl(apkInfo.downloadUrl) ? apkInfo.downloadUrl : '';
  }, [apkInfo]);

  useEffect(() => {
    if (!showQr) return;
    const targetUrl =
      qrTarget === 'apk' && resolvedApkDownloadUrl ? resolvedApkDownloadUrl : resolvedOrigin;
    if (!targetUrl) return;
    let cancelled = false;
    QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#09090B', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [showQr, qrTarget, resolvedApkDownloadUrl, resolvedOrigin]);

  const copyWithFeedback = async (id: string, text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      onStatus(msg);
      window.setTimeout(() => setCopiedKey((c) => (c === id ? null : c)), 2200);
    } catch {
      onError('Trình duyệt chưa cấp quyền sao chép tự động.');
    }
  };

  const handleUploadApkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.apk')) {
      onError('Vui lòng chọn đúng file cài đặt Android đuôi .apk');
      return;
    }
    if (file.size > 150 * 1024 * 1024) {
      onError('Dung lượng file .apk tối đa là 150MB.');
      return;
    }

    setUploading(true);
    onError('');
    onStatus('');
    try {
      const resp = await fetch('/api/license/admin/apk', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/vnd.android.package-archive',
          'X-Apk-Filename': encodeURIComponent(file.name),
          'X-Apk-Version': encodeURIComponent(apkVersion.trim() || APP_VERSION),
          'X-Apk-Notes': encodeURIComponent(apkNotes.trim()),
        },
        body: file,
      });
      if (resp.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        apkInfo?: AppApkReleaseInfo;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.apkInfo) {
        onError(data.error || 'Không tải lên được file .apk.');
        return;
      }
      onApkUpdated(data.apkInfo);
      setQrTarget('apk');
      onStatus(`Đã tải lên ${data.apkInfo.fileName || 'file .apk'}! Nút phân phối cho khách đã sẵn sàng.`);
    } catch {
      onError('Lỗi kết nối khi tải file .apk lên máy chủ.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLink(true);
    onError('');
    onStatus('');
    try {
      const resp = await fetch('/api/license/admin/apk-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          externalUrl: externalUrlInput.trim(),
          publicAppUrl: publicAppUrlInput.trim(),
          version: apkVersion.trim() || APP_VERSION,
          notes: apkNotes.trim(),
        }),
      });
      if (resp.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        apkInfo?: AppApkReleaseInfo;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        onError(data.error || 'Không lưu được liên kết .apk.');
        return;
      }
      if (data.apkInfo) {
        onApkUpdated(data.apkInfo);
      } else {
        onApkUpdated({
          ...(apkInfo || { available: false, source: 'none' }),
          publicAppUrl: publicAppUrlInput.trim() || undefined,
        });
      }
      onStatus('Đã lưu cấu hình link phân phối App / .APK.');
    } catch {
      onError('Lỗi kết nối khi lưu liên kết .apk.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleDeleteApk = async () => {
    setDeletingApk(true);
    onError('');
    onStatus('');
    try {
      const resp = await fetch('/api/license/admin/apk', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        onAuthExpired();
        return;
      }
      if (!resp.ok) {
        onError('Không gỡ được file .apk.');
        return;
      }
      setExternalUrlInput('');
      onApkUpdated({
        available: false,
        source: 'none',
        publicAppUrl: apkInfo?.publicAppUrl,
      });
      onStatus('Đã gỡ file .apk khỏi máy chủ.');
    } catch {
      onError('Lỗi kết nối khi gỡ file .apk.');
    } finally {
      setDeletingApk(false);
    }
  };

  const handleShareApkToCustomer = async () => {
    const targetLink = resolvedApkDownloadUrl || resolvedOrigin;
    const shareTitle = `Cài App ${storeName || 'Điện Máy Pro'} (${apkInfo?.version || APP_VERSION})`;
    const shareText = resolvedApkDownloadUrl
      ? `Tải file cài đặt Android (.APK) App Quản Lý Kho & Bán Hàng ${storeName || ''} tại đây:\n${resolvedApkDownloadUrl}\n\nHoặc mở trực tiếp trên trình duyệt để cài App:\n${resolvedOrigin}\n(Dùng thử 7 ngày nhập mã: 09101990)`
      : `Mở link trên Chrome Android hoặc Safari iPhone rồi bấm "Cài App" để cài trực tiếp App ${storeName || ''} lên màn hình:\n${resolvedOrigin}\n(Dùng thử 7 ngày nhập mã: 09101990)`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: targetLink,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    await copyWithFeedback(
      'share_customer_apk',
      shareText,
      'Đã sao chép tin nhắn & link phân phối App — chỉ cần dán gửi Zalo cho khách!'
    );
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-[#141418] border border-emerald-500/45 dark:border-emerald-500/35 p-4 sm:p-5 space-y-3.5 shadow-sm dark:shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>Phân phối App &amp; File .APK cho khách</span>
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
            Gửi file cài đặt <strong className="text-zinc-900 dark:text-white">.apk</strong> (Android), link cài App trực tiếp hoặc mã QR để khách cài lên điện thoại rồi nhập Key kích hoạt.
          </p>
        </div>
        <span
          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border shrink-0 ${
            apkInfo?.available
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/70'
              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'
          }`}
        >
          {apkInfo?.available
            ? `Sẵn sàng: ${apkInfo.fileName || 'DienMayPro.apk'}${
                apkInfo.sizeBytes ? ` (${formatApkBytes(apkInfo.sizeBytes)})` : ''
              }`
            : 'Chưa gắn file .APK (Đang dùng Link cài App)'}
        </span>
      </div>

      {/* Primary Distribution Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        {apkInfo?.available && safeHrefDownload ? (
          <a
            href={safeHrefDownload}
            download={apkInfo.source === 'uploaded' ? apkInfo.fileName || 'DienMayPro.apk' : undefined}
            target={apkInfo.source === 'external' ? '_blank' : undefined}
            rel={apkInfo.source === 'external' ? 'noopener noreferrer' : undefined}
            className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Tải file .APK về máy</span>
          </a>
        ) : (
          <button
            type="button"
            onClick={() => {
              setUploadMode('file');
              fileInputRef.current?.click();
            }}
            disabled={uploading}
            className="min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white px-3.5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>Nạp file .APK để phân phối</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleShareApkToCustomer}
          className="min-h-[44px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 text-zinc-950 px-3.5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
        >
          {copiedKey === 'share_customer_apk' ? (
            <Check className="w-4 h-4" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          <span>
            {copiedKey === 'share_customer_apk'
              ? 'Đã copy tin phân phối!'
              : apkInfo?.available
              ? 'Phân phối .APK qua Zalo'
              : 'Gửi Link cài App qua Zalo'}
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            copyWithFeedback(
              'copy_apk_or_app_link',
              resolvedApkDownloadUrl || resolvedOrigin,
              resolvedApkDownloadUrl
                ? 'Đã copy link tải trực tiếp file .APK!'
                : 'Đã copy link cài App trực tiếp!'
            )
          }
          className="min-h-[44px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3.5 text-xs font-bold text-zinc-900 dark:text-white inline-flex items-center justify-center gap-1.5 transition"
        >
          {copiedKey === 'copy_apk_or_app_link' ? (
            <Check className="w-4 h-4 text-emerald-600" />
          ) : (
            <Copy className="w-4 h-4 text-amber-700 dark:text-[#FACC15]" />
          )}
          <span>{resolvedApkDownloadUrl ? 'Copy link tải .APK' : 'Copy link cài App'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setQrTarget(resolvedApkDownloadUrl ? 'apk' : 'pwa');
            setShowQr((v) => !v);
          }}
          className={`min-h-[44px] rounded-xl border px-3.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
            showQr
              ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-zinc-900 dark:border-white'
              : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] text-zinc-900 dark:text-white'
          }`}
        >
          <QrCode className="w-4 h-4" />
          <span>{showQr ? 'Ẩn mã QR' : 'Hiện QR cho khách quét'}</span>
        </button>
      </div>

      {/* Scannable QR Preview */}
      {showQr && (
        <div className="rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-4 flex flex-col sm:flex-row items-center gap-4">
          {qrDataUrl && (
            <img
              src={qrDataUrl}
              alt="Mã QR tải App cho khách"
              className="w-36 h-36 rounded-xl border border-zinc-200 bg-white p-1.5 shrink-0"
            />
          )}
          <div className="space-y-2 text-xs flex-1 min-w-0">
            <div className="font-extrabold text-zinc-900 dark:text-white">
              {qrTarget === 'apk' && resolvedApkDownloadUrl
                ? 'Khách quét mã QR này để tải thẳng file .APK về Android:'
                : 'Khách quét mã QR này để mở & bấm "Cài App" lên điện thoại:'}
            </div>
            {resolvedApkDownloadUrl && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setQrTarget('apk')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                    qrTarget === 'apk'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-[#141418] border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  QR Tải file .APK
                </button>
                <button
                  type="button"
                  onClick={() => setQrTarget('pwa')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                    qrTarget === 'pwa'
                      ? 'bg-[#FACC15] text-zinc-950 border-[#FACC15]'
                      : 'bg-white dark:bg-[#141418] border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  QR Cài App trực tiếp (Android &amp; iPhone)
                </button>
              </div>
            )}
            <div className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400 break-all">
              {qrTarget === 'apk' && resolvedApkDownloadUrl ? resolvedApkDownloadUrl : resolvedOrigin}
            </div>
          </div>
        </div>
      )}

      {/* Upload .APK / External Link Controls */}
      <div className="rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setUploadMode('file')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                uploadMode === 'file'
                  ? 'bg-[#FACC15] text-zinc-950'
                  : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700'
              }`}
            >
              Upload file .APK lên máy chủ
            </button>
            <button
              type="button"
              onClick={() => setUploadMode('link')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1 ${
                uploadMode === 'link'
                  ? 'bg-[#FACC15] text-zinc-950'
                  : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Gắn link .APK / Link App</span>
            </button>
          </div>

          {apkInfo?.available && (
            <button
              type="button"
              onClick={handleDeleteApk}
              disabled={deletingApk}
              className="min-h-[32px] rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-2.5 text-[11px] font-bold text-red-600 dark:text-red-400 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deletingApk ? 'Đang gỡ...' : 'Gỡ file .APK'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={apkVersion}
            onChange={(e) => setApkVersion(e.target.value)}
            placeholder="Phiên bản (VD: v4.5)"
            className="min-h-[38px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
          />
          <input
            type="text"
            value={apkNotes}
            onChange={(e) => setApkNotes(e.target.value)}
            placeholder="Ghi chú bản cập nhật (VD: Thêm tổng đài & backup 1 file)"
            className="min-h-[38px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
          />
        </div>

        {uploadMode === 'file' ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".apk,application/vnd.android.package-archive"
              onChange={handleUploadApkFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="min-h-[42px] rounded-xl border border-dashed border-emerald-500/70 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 px-4 text-xs font-extrabold text-emerald-800 dark:text-emerald-300 inline-flex items-center justify-center gap-2 flex-1"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>
                {uploading
                  ? 'Đang tải file .apk lên máy chủ...'
                  : 'Chọn file .apk từ máy tính / điện thoại (tối đa 150MB)'}
              </span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSaveLinks} className="space-y-2">
            <input
              type="url"
              value={externalUrlInput}
              onChange={(e) => setExternalUrlInput(e.target.value)}
              placeholder="Link tải file .APK trực tiếp (Google Drive / GitHub Release...)"
              className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
            />
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={publicAppUrlInput}
                onChange={(e) => setPublicAppUrlInput(e.target.value)}
                placeholder={`Link App chia sẻ (mặc định: ${resolvedOrigin})`}
                className="flex-1 min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingLink}
                className="min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-50 px-4 text-xs font-extrabold text-zinc-950 whitespace-nowrap"
              >
                {savingLink ? 'Đang lưu...' : 'Lưu link phân phối'}
              </button>
            </div>
          </form>
        )}

        {/* How to package this web app into a real signed Android .apk in 2 minutes */}
        <div className="pt-1 border-t border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setShowBuildGuide((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-amber-700 dark:text-[#FACC15] py-1"
          >
            <span className="inline-flex items-center gap-1.5">
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Chưa có file .APK? Cách xuất file .APK từ App này trong 2 phút</span>
            </span>
            {showBuildGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showBuildGuide && (
            <div className="mt-2 rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3 text-xs text-zinc-700 dark:text-zinc-300 space-y-2 leading-relaxed">
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-2.5 text-amber-900 dark:text-amber-200">
                <strong>Lưu ý quan trọng:</strong> Nếu dán link preview AI Studio (<code>ais-dev-...</code> hoặc <code>ais-pre-...</code>) vào PWABuilder sẽ báo lỗi <em>&ldquo;Your manifest description is missing&rdquo;</em> do hệ thống Google AI Studio chặn bot bằng trang kiểm tra cookie (<code>__cookie_check.html</code>). App của bạn thực tế đã có đầy đủ <code>manifest.webmanifest</code> &amp; <code>description</code>.
              </div>
              <div>
                <strong>Bước 1 (Deploy ra link công khai):</strong> Bấm nút <strong>Deploy app</strong> (Google Cloud Run) trên AI Studio hoặc host lên tên miền riêng không bị chặn cookie, rồi copy link công khai đó (<code>https://...run.app</code>) hoặc cấu hình vào ô <em>Link App chia sẻ</em> ở tab <strong>Gắn link</strong>.
                <div className="mt-1 flex items-center gap-1.5">
                  <code className="flex-1 rounded-lg bg-zinc-100 dark:bg-[#09090B] px-2.5 py-1.5 font-mono text-[11px] break-all text-zinc-900 dark:text-zinc-100">
                    {resolvedOrigin}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      copyWithFeedback('guide_origin', resolvedOrigin, 'Đã copy link App hiện tại!')
                    }
                    className="min-h-[32px] rounded-lg border border-zinc-300 dark:border-zinc-700 px-2.5 text-[11px] font-bold shrink-0"
                  >
                    Copy
                  </button>
                </div>
              </div>
              <div>
                <strong>Bước 2:</strong> Mở{' '}
                <a
                  href="https://www.pwabuilder.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-700 dark:text-[#FACC15] font-bold underline inline-flex items-center gap-0.5"
                >
                  <span>PWABuilder.com</span>
                  <ExternalLink className="w-3 h-3" />
                </a>{' '}
                → dán link <strong>Cloud Run đã Deploy công khai</strong> (hoặc dùng <code>@bubblewrap/cli</code> / Capacitor trên máy tính) → chọn{' '}
                <strong>Package For Stores → Android → Generate Package</strong> để tải về file{' '}
                <code>.apk</code>.
              </div>
              <div>
                <strong>Bước 3:</strong> Bấm <strong>&ldquo;Chọn file .apk từ máy...&rdquo;</strong> ngay ở trên để nạp file <code>.apk</code> đó vào hệ thống — từ đó phân phối cho mọi khách hàng chỉ bằng 1 nút bấm! (Hoặc gửi thẳng Link cài App để khách bấm <em>Cài đặt ứng dụng</em> trên Chrome Android / Safari iPhone).
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
