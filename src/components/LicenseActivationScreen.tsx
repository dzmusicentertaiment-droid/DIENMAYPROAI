import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  APP_VERSION,
  LicenseActivationState,
  SecuritySettings,
  STORE_LOGO_PATH,
} from '../types/inventory';
import { getDeviceLabel, getOrCreateDeviceId } from '../utils/deviceId';

interface LicenseActivationScreenProps {
  settings: SecuritySettings;
  lockReason?: string;
  isExpiredLock?: boolean;
  onToggleTheme?: () => void;
  onActivated: (license: LicenseActivationState, adminToken?: string) => Promise<void>;
}

export const LicenseActivationScreen: React.FC<LicenseActivationScreenProps> = ({
  settings,
  lockReason,
  isExpiredLock = false,
  onToggleTheme,
  onActivated,
}) => {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const deviceLabel = useMemo(() => getDeviceLabel(), []);

  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [adminMode, setAdminMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(lockReason || '');
  const [expiredDetected, setExpiredDetected] = useState(isExpiredLock);
  const [copiedDeviceId, setCopiedDeviceId] = useState(false);

  const primaryPhone = (settings.storePhone || '0933333253').split(/[-–/]/)[0].replace(/[^0-9+]/g, '');

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setKeyInput(text.trim());
        setErrorMsg('');
      }
    } catch {
      setErrorMsg('Trình duyệt chưa cho phép dán tự động, vui lòng bấm giữ vào ô nhập để dán Key.');
    }
  };

  const handleCopyDeviceId = async () => {
    try {
      await navigator.clipboard.writeText(deviceId);
      setCopiedDeviceId(true);
      window.setTimeout(() => setCopiedDeviceId(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setErrorMsg(
        adminMode
          ? 'Vui lòng nhập Key Admin để mở Trang Quản Trị.'
          : 'Vui lòng nhập mã Key kích hoạt để mở khóa ứng dụng.'
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const resp = await fetch('/api/license/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: trimmed,
          deviceId,
          deviceLabel,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        errorCode?: string;
        adminToken?: string;
        license?: LicenseActivationState;
      };

      if (!resp.ok || !data.ok || !data.license) {
        if (data.errorCode === 'TRIAL_EXPIRED' || data.errorCode === 'LICENSE_EXPIRED') {
          setExpiredDetected(true);
        }
        setErrorMsg(
          data.error || 'Mã Key kích hoạt không hợp lệ hoặc đã hết hạn. Vui lòng kiểm tra lại.'
        );
        return;
      }

      await onActivated(data.license, data.adminToken);
    } catch {
      setErrorMsg('Không kết nối được máy chủ xác thực Key. Vui lòng kiểm tra mạng và thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const showExpiredBanner =
    expiredDetected ||
    errorMsg.toLowerCase().includes('hết hạn') ||
    lockReason?.toLowerCase().includes('hết hạn');

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-zinc-100 dark:bg-[#09090B] text-zinc-900 dark:text-white px-5 py-6 overflow-y-auto">
      {onToggleTheme && (
        <div className="w-full max-w-md flex justify-end">
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[36px] rounded-xl border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-3 text-xs font-bold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5"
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
        </div>
      )}

      {/* Store Brand Header */}
      <div className="w-full max-w-md flex flex-col items-center pt-2">
        <div className="w-24 h-24 rounded-full bg-black p-0.5 border-2 border-[#FACC15] shadow-xl shadow-yellow-500/10 overflow-hidden mb-3">
          <img
            src={settings.storeLogo || STORE_LOGO_PATH}
            alt={`Logo ${settings.storeName || 'cửa hàng'}`}
            className="w-full h-full object-cover rounded-full"
          />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-amber-700 dark:text-[#FACC15] text-center text-balance">
          {settings.storeName || 'Điện máy siêu rẽ'}
        </h1>
        <div className="mt-1 text-xs font-mono text-zinc-600 dark:text-zinc-400">
          {APP_VERSION} · Bản quyền kích hoạt
        </div>
      </div>

      {/* Activation Card */}
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md my-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4 shadow-xl dark:shadow-2xl"
      >
        {showExpiredBanner && !adminMode && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/70 border border-red-300 dark:border-red-700/80 p-3.5 space-y-2">
            <div className="flex items-start gap-2.5 text-red-800 dark:text-red-200">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <div className="text-xs leading-relaxed">
                <div className="font-extrabold text-sm">
                  Key dùng thử / bản quyền đã hết hạn!
                </div>
                <div className="mt-0.5">
                  Hệ thống đã tạm khóa truy cập. Vui lòng liên hệ mua{' '}
                  <strong>Key Full (1 Tháng / 1 Năm / Vĩnh Viễn)</strong> để tiếp tục sử dụng (toàn bộ dữ liệu của bạn vẫn được giữ an toàn).
                </div>
              </div>
            </div>
            {primaryPhone && (
              <a
                href={`tel:${primaryPhone}`}
                className="w-full min-h-[40px] rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition"
              >
                <Phone className="w-4 h-4" />
                <span>Gọi mua Key Full ngay: {settings.storePhone || '09.33333.253'}</span>
              </a>
            )}
          </div>
        )}

        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FACC15]/20 dark:bg-[#FACC15]/15 border border-amber-500/40 dark:border-[#FACC15]/30 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
            {adminMode ? <Lock className="w-5 h-5" /> : <KeyRound className="w-5 h-5" />}
          </div>
          <div>
            <h2 className="text-base font-extrabold text-zinc-900 dark:text-white">
              {adminMode
                ? 'Đăng nhập Trang Quản Trị (Admin)'
                : showExpiredBanner
                ? 'Nhập Key Full để mở khóa tiếp'
                : 'Nhập Key để mở khóa tính năng App'}
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
              {adminMode
                ? 'Nhập mã Key Admin để vào toàn bộ hệ thống và mở bảng tạo/quản lý Key bán App.'
                : 'Nhập Key dùng thử hoặc Key Full bản quyền để kích hoạt toàn bộ chức năng kho hàng, bán hàng, in bill & AI.'}
            </p>
          </div>
        </div>

        {/* Device ID Box */}
        <div className="rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 min-w-0">
            <Smartphone className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15] shrink-0" />
            <span>Mã máy:</span>
            <span className="font-mono font-bold text-zinc-900 dark:text-white truncate">{deviceId}</span>
          </div>
          <button
            type="button"
            onClick={handleCopyDeviceId}
            className="text-[11px] font-bold text-amber-700 dark:text-[#FACC15] hover:underline inline-flex items-center gap-1 shrink-0"
          >
            {copiedDeviceId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copiedDeviceId ? 'Đã copy' : 'Copy'}</span>
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="license-key-input" className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
              {adminMode ? 'Mã Key Admin' : 'Mã Key kích hoạt'}
            </label>
            <button
              type="button"
              onClick={handlePaste}
              className="text-xs font-bold text-amber-700 dark:text-[#FACC15] hover:underline inline-flex items-center gap-1"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Dán Key</span>
            </button>
          </div>

          <div className="relative">
            <input
              id="license-key-input"
              type={showKey ? 'text' : 'password'}
              autoFocus
              value={keyInput}
              onChange={(e) => {
                setKeyInput(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder={
                adminMode
                  ? 'Nhập mã Key Admin...'
                  : 'Nhập Key dùng thử hoặc Key Full (DMP-...)'
              }
              className="w-full min-h-[48px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 pl-3.5 pr-11 py-2.5 text-sm font-mono font-bold tracking-wider text-zinc-900 dark:text-white placeholder:text-zinc-500 placeholder:font-sans placeholder:tracking-normal focus:border-[#FACC15] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? 'Ẩn mã Key' : 'Hiện mã Key'}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800/80 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-200 leading-relaxed">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-zinc-950 text-sm font-extrabold inline-flex items-center justify-center gap-2 transition active:scale-[0.99]"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang xác thực Key...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {adminMode ? 'Vào Trang Quản Trị (Admin)' : 'Kích hoạt & Mở khóa App'}
              </span>
            </>
          )}
        </button>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setAdminMode((v) => !v);
              setErrorMsg('');
            }}
            className="text-xs font-bold text-amber-700 dark:text-[#FACC15] hover:underline"
          >
            {adminMode
              ? '← Quay lại nhập Key kích hoạt / Key Full'
              : 'Quản trị viên (Admin)? Đăng nhập quản trị tại đây'}
          </button>
        </div>

        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800/80 grid grid-cols-2 gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Bảo mật dữ liệu cục bộ</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15] shrink-0" />
            <span>Hỗ trợ AI &amp; In Bill WiFi</span>
          </div>
        </div>
      </form>

      {/* Contact Footer */}
      <div className="text-center space-y-1 pb-2">
        <div className="text-xs text-zinc-600 dark:text-zinc-400 inline-flex items-center gap-1.5">
          <Phone className="w-3.5 h-3.5 text-amber-600 dark:text-[#FACC15]" />
          <span>Liên hệ mua Key Full: {settings.storePhone || '09.33333.253'}</span>
        </div>
        <div className="text-[11px] text-zinc-500">{settings.storeAddress}</div>
      </div>
    </div>
  );
};
