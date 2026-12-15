import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  APP_VERSION,
  AppApkReleaseInfo,
  IssuedLicenseRecord,
  LicenseActivationState,
  LicenseFeatureScope,
  LicensePlanId,
  SecuritySettings,
} from '../types/inventory';
import { getOrCreateDeviceId, getRemainingDaysCeil } from '../utils/deviceId';
import { formatDateVN, normalizeVietnameseText } from '../utils/format';
import { AppApkDistributorCard, isSafeApkOrAppUrl } from './AppApkDistributorCard';

export interface LicenseAdminConsoleProps {
  settings: SecuritySettings;
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onUpdateLicense: (license: LicenseActivationState | undefined) => Promise<void>;
  onAfterLogoutOrLock?: () => void;
}

const FEATURE_SCOPE_OPTIONS: Array<{ id: Exclude<LicenseFeatureScope, 'all'>; label: string }> = [
  { id: 'import', label: 'Nhập hàng & AI 5 ảnh' },
  { id: 'sale', label: 'Bán hàng & In Bill PDF' },
  { id: 'inventory', label: 'Kho hàng, Đối tác & Tài sản' },
  { id: 'revenue', label: 'Doanh thu & Database Khách' },
  { id: 'social', label: 'AI Đăng bài FB / Zalo' },
  { id: 'quotes', label: 'Bảng giá Excel & AI 10-20%' },
  { id: 'google', label: 'Google Site & Đồng bộ Drive' },
];

const PLAN_OPTIONS: Array<{ id: Exclude<LicensePlanId, 'admin'>; label: string }> = [
  { id: 'trial_7d', label: 'Dùng thử 7 ngày' },
  { id: '1_month', label: 'Gói 1 Tháng (30 ngày)' },
  { id: '1_year', label: 'Gói 1 Năm (365 ngày)' },
  { id: 'lifetime', label: 'Bản Quyền Vĩnh Viễn' },
];

export const LicenseAdminConsole: React.FC<LicenseAdminConsoleProps> = ({
  settings,
  adminToken,
  onSetAdminToken,
  onUpdateLicense,
  onAfterLogoutOrLock,
}) => {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [issuedKeys, setIssuedKeys] = useState<IssuedLicenseRecord[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [hasEnvAdminKey, setHasEnvAdminKey] = useState(false);
  const [usingCustomAdminKey, setUsingCustomAdminKey] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Admin auth prompt when adminToken is null
  const [adminLoginInput, setAdminLoginInput] = useState('');
  const [loggingInAdmin, setLoggingInAdmin] = useState(false);

  // Switch/Upgrade key input
  const [switchKeyInput, setSwitchKeyInput] = useState('');
  const [switchingKey, setSwitchingKey] = useState(false);

  // Create new commercial key form
  const [holderName, setHolderName] = useState('');
  const [holderPhone, setHolderPhone] = useState('');
  const [planId, setPlanId] = useState<Exclude<LicensePlanId, 'admin'>>('1_year');
  const [customDaysInput, setCustomDaysInput] = useState('');
  const [maxDevicesInput, setMaxDevicesInput] = useState<number>(1);
  const [customKeyInput, setCustomKeyInput] = useState('');
  const [unlockAllFeatures, setUnlockAllFeatures] = useState(true);
  const [selectedScopes, setSelectedScopes] = useState<Array<Exclude<LicenseFeatureScope, 'all'>>>(
    FEATURE_SCOPE_OPTIONS.map((f) => f.id)
  );
  const [keyNote, setKeyNote] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);

  // Search & copy feedback
  const [searchKeyQuery, setSearchKeyQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedDevicesId, setExpandedDevicesId] = useState<string | null>(null);

  // Change admin key form
  const [showAdminKeyEditor, setShowAdminKeyEditor] = useState(false);
  const [newAdminKeyInput, setNewAdminKeyInput] = useState('');
  const [savingAdminKey, setSavingAdminKey] = useState(false);

  // APK distribution state
  const [apkInfo, setApkInfo] = useState<AppApkReleaseInfo | null>(null);

  const loadIssuedKeys = useCallback(async () => {
    if (!adminToken) return;
    setLoadingKeys(true);
    setErrorMsg('');
    try {
      const resp = await fetch('/api/license/admin/keys', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        onSetAdminToken(null);
        return;
      }
      const data = (await resp.json()) as {
        keys?: IssuedLicenseRecord[];
        hasEnvAdminKey?: boolean;
        usingCustomAdminKey?: boolean;
        error?: string;
      };
      if (!resp.ok) {
        setErrorMsg(data.error || 'Không tải được danh sách Key.');
        return;
      }
      setIssuedKeys(Array.isArray(data.keys) ? data.keys : []);
      setHasEnvAdminKey(Boolean(data.hasEnvAdminKey));
      setUsingCustomAdminKey(Boolean(data.usingCustomAdminKey));
    } catch {
      setErrorMsg('Lỗi kết nối máy chủ khi tải danh sách Key.');
    } finally {
      setLoadingKeys(false);
    }
  }, [adminToken, onSetAdminToken]);

  const loadApkInfo = useCallback(async () => {
    try {
      const resp = await fetch('/api/app/apk-info');
      if (!resp.ok) return;
      const data = (await resp.json()) as AppApkReleaseInfo;
      setApkInfo(data);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    loadApkInfo();
    if (adminToken) {
      loadIssuedKeys();
    }
  }, [adminToken, loadIssuedKeys, loadApkInfo]);

  const keyStats = useMemo(() => {
    let active = 0;
    let trial = 0;
    let expiredOrRevoked = 0;
    for (const k of issuedKeys) {
      if (k.planId === 'trial_7d') trial += 1;
      if (k.status === 'active') active += 1;
      if (k.status === 'expired' || k.status === 'revoked') expiredOrRevoked += 1;
    }
    return {
      total: issuedKeys.length,
      active,
      trial,
      expiredOrRevoked,
    };
  }, [issuedKeys]);

  const filteredKeys = useMemo(() => {
    const q = normalizeVietnameseText(searchKeyQuery.trim());
    if (!q) return issuedKeys;
    return issuedKeys.filter((k) =>
      normalizeVietnameseText(
        `${k.holderName} ${k.holderPhone || ''} ${k.key} ${k.planLabel} ${k.note || ''}`
      ).includes(q)
    );
  }, [issuedKeys, searchKeyQuery]);

  const currentLicense = settings.license;
  const remainingDays = getRemainingDaysCeil(currentLicense?.expiresAt);

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      setErrorMsg('Trình duyệt chưa cấp quyền copy tự động.');
    }
  };

  const handleAdminElevate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminLoginInput.trim()) return;
    setLoggingInAdmin(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch('/api/license/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: adminLoginInput.trim() }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        adminToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.adminToken) {
        setErrorMsg(data.error || 'Key Admin không chính xác.');
        return;
      }
      onSetAdminToken(data.adminToken);
      setAdminLoginInput('');
      setStatusMsg('Đã mở Trang Quản Trị Key Admin thành công!');
    } catch {
      setErrorMsg('Không kết nối được máy chủ.');
    } finally {
      setLoggingInAdmin(false);
    }
  };

  const handleSwitchLicenseKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = switchKeyInput.trim();
    if (!trimmed) return;
    setSwitchingKey(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch('/api/license/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: trimmed, deviceId }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        license?: LicenseActivationState;
        adminToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.license) {
        setErrorMsg(data.error || 'Mã Key mới không hợp lệ.');
        return;
      }
      if (data.adminToken) {
        onSetAdminToken(data.adminToken);
      } else {
        onSetAdminToken(null);
      }
      await onUpdateLicense(data.license);
      setSwitchKeyInput('');
      setStatusMsg(`Đã kích hoạt gói: ${data.license.planLabel}`);
    } catch {
      setErrorMsg('Lỗi kết nối khi kích hoạt Key mới.');
    } finally {
      setSwitchingKey(false);
    }
  };

  const handleCreateCustomerKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    if (!holderName.trim()) {
      setErrorMsg('Vui lòng nhập tên khách hàng hoặc tên cửa hàng mua App.');
      return;
    }
    setCreatingKey(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const customDaysNum = customDaysInput.trim() ? Number(customDaysInput.trim()) : undefined;
      const resp = await fetch('/api/license/admin/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          holderName: holderName.trim(),
          holderPhone: holderPhone.trim() || undefined,
          planId,
          customDays:
            customDaysNum && Number.isFinite(customDaysNum) && customDaysNum > 0
              ? customDaysNum
              : undefined,
          maxDevices: maxDevicesInput,
          customKey: customKeyInput.trim() || undefined,
          allowedFeatures: unlockAllFeatures ? ['all'] : selectedScopes,
          note: keyNote.trim() || undefined,
        }),
      });
      if (resp.status === 401) {
        onSetAdminToken(null);
        setErrorMsg('Phiên Admin đã hết hạn. Vui lòng nhập lại Key Admin.');
        return;
      }
      const data = (await resp.json().catch(() => ({}))) as {
        keyRecord?: IssuedLicenseRecord;
        error?: string;
      };
      if (!resp.ok || !data.keyRecord) {
        setErrorMsg(data.error || 'Không tạo được Key mới.');
        return;
      }
      setIssuedKeys((prev) => [data.keyRecord!, ...prev]);
      setHolderName('');
      setHolderPhone('');
      setCustomDaysInput('');
      setCustomKeyInput('');
      setKeyNote('');
      setStatusMsg(`Đã tạo Key mới cho ${data.keyRecord.holderName}: ${data.keyRecord.key}`);
    } catch {
      setErrorMsg('Lỗi kết nối máy chủ khi tạo Key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleUpdateRecord = async (
    id: string,
    payload: { action: 'revoke' | 'restore' | 'extend' | 'expire_now' | 'reset_devices'; days?: number }
  ) => {
    if (!adminToken) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch(`/api/license/admin/keys/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      if (resp.status === 401) {
        onSetAdminToken(null);
        setErrorMsg('Phiên Admin đã hết hạn. Vui lòng đăng nhập lại.');
        return;
      }
      const data = (await resp.json().catch(() => ({}))) as {
        keyRecord?: IssuedLicenseRecord;
        error?: string;
      };
      if (!resp.ok || !data.keyRecord) {
        setErrorMsg(data.error || 'Không cập nhật được Key.');
        return;
      }
      setIssuedKeys((prev) => prev.map((k) => (k.id === id ? data.keyRecord! : k)));
      if (payload.action === 'revoke') setStatusMsg('Đã khóa Key thành công.');
      if (payload.action === 'restore') setStatusMsg('Đã mở lại Key thành công.');
      if (payload.action === 'extend') setStatusMsg(`Đã gia hạn thêm ${payload.days || 30} ngày.`);
      if (payload.action === 'expire_now') setStatusMsg('Đã chuyển Key sang trạng thái Hết hạn ngay.');
      if (payload.action === 'reset_devices') {
        setStatusMsg('Đã gỡ toàn bộ thiết bị gắn với Key và đặt lại trạng thái ban đầu.');
      }
    } catch {
      setErrorMsg('Lỗi kết nối khi cập nhật Key.');
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (!adminToken) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch(`/api/license/admin/keys/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (resp.status === 401) {
        onSetAdminToken(null);
        setErrorMsg('Phiên Admin đã hết hạn.');
        return;
      }
      if (!resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(data.error || 'Không xóa được Key.');
        return;
      }
      setIssuedKeys((prev) => prev.filter((k) => k.id !== id));
      setStatusMsg('Đã xóa Key khỏi danh sách.');
    } catch {
      setErrorMsg('Lỗi kết nối khi xóa Key.');
    }
  };

  const buildHandoverMessage = (rec: IssuedLicenseRecord): string => {
    const expiryInfo = rec.durationDays
      ? `${rec.durationDays} ngày kể từ lúc kích hoạt`
      : 'Vĩnh viễn';
    const baseOrigin =
      apkInfo?.publicAppUrl && isSafeApkOrAppUrl(apkInfo.publicAppUrl)
        ? apkInfo.publicAppUrl
        : typeof window !== 'undefined'
        ? window.location.origin
        : '';
    const apkDownloadLink =
      apkInfo?.available && apkInfo.downloadUrl && isSafeApkOrAppUrl(apkInfo.downloadUrl)
        ? apkInfo.downloadUrl.startsWith('/')
          ? `${baseOrigin}${apkInfo.downloadUrl}`
          : apkInfo.downloadUrl
        : '';

    const lines = [
      `KÍCH HOẠT BẢN QUYỀN ${settings.storeName.toUpperCase()} (${APP_VERSION})`,
      `• Khách hàng: ${rec.holderName}`,
      `• Gói sử dụng: ${rec.planLabel} (${expiryInfo})`,
      `• Số thiết bị tối đa: ${(rec.maxDevices ?? 1) >= 100 ? 'Nhiều máy' : `${rec.maxDevices ?? 1} máy`}`,
      `• Mã Key kích hoạt: ${rec.key}`,
    ];
    if (apkDownloadLink) {
      lines.push(`• Link tải file cài App Android (.APK): ${apkDownloadLink}`);
    }
    if (baseOrigin) {
      lines.push(`• Hoặc mở & cài App trực tiếp: ${baseOrigin}`);
    }
    lines.push(`Hướng dẫn: Cài App -> Mở lên & nhập mã Key ở trên để mở khóa toàn bộ tính năng.`);
    return lines.join('\n');
  };

  const handleCopyHandoverMessage = async (rec: IssuedLicenseRecord) => {
    await handleCopyText(`msg_${rec.id}`, buildHandoverMessage(rec));
  };

  const handleDistributeAppAndKey = async (rec: IssuedLicenseRecord) => {
    const message = buildHandoverMessage(rec);
    const baseOrigin =
      apkInfo?.publicAppUrl && isSafeApkOrAppUrl(apkInfo.publicAppUrl)
        ? apkInfo.publicAppUrl
        : typeof window !== 'undefined'
        ? window.location.origin
        : '';
    const shareUrl =
      apkInfo?.available && apkInfo.downloadUrl && isSafeApkOrAppUrl(apkInfo.downloadUrl)
        ? apkInfo.downloadUrl.startsWith('/')
          ? `${baseOrigin}${apkInfo.downloadUrl}`
          : apkInfo.downloadUrl
        : baseOrigin;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `App + Key ${rec.holderName} (${settings.storeName})`,
          text: message,
          url: shareUrl || undefined,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    await handleCopyText(`dist_${rec.id}`, message);
    setStatusMsg(`Đã sao chép trọn bộ Link tải App/.APK + Key cho ${rec.holderName}!`);
  };

  const handleChangeAdminKey = async (resetToDefault = false) => {
    if (!adminToken) return;
    setSavingAdminKey(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const resp = await fetch('/api/license/admin/change-key', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(
          resetToDefault ? { resetToDefault: true } : { newKey: newAdminKeyInput.trim() }
        ),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        usingCustomAdminKey?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || 'Không đổi được Key Admin.');
        return;
      }
      setUsingCustomAdminKey(Boolean(data.usingCustomAdminKey));
      setNewAdminKeyInput('');
      setShowAdminKeyEditor(false);
      setStatusMsg(
        resetToDefault
          ? 'Đã khôi phục Key Admin về mặc định.'
          : 'Đã cập nhật Key Admin mới thành công.'
      );
    } catch {
      setErrorMsg('Lỗi kết nối máy chủ khi đổi Key Admin.');
    } finally {
      setSavingAdminKey(false);
    }
  };

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Current Device License Summary */}
      <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5 shadow-sm dark:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Bản quyền đang kích hoạt trên thiết bị này
            </div>
            <div className="text-base sm:text-lg font-extrabold text-amber-700 dark:text-[#FACC15] flex flex-wrap items-center gap-2">
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>{currentLicense?.planLabel || 'Chưa kích hoạt'}</span>
              {currentLicense?.planId === 'trial_7d' && remainingDays !== null && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 text-xs font-bold text-amber-700 dark:text-[#FACC15]">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Còn {remainingDays} ngày dùng thử</span>
                </span>
              )}
            </div>
            {currentLicense && (
              <div className="text-xs text-zinc-700 dark:text-zinc-300 space-y-1 tabular-nums">
                <div>
                  Chủ sở hữu:{' '}
                  <strong className="text-zinc-900 dark:text-white">{currentLicense.holderName}</strong> · Key:{' '}
                  <span className="font-mono font-bold text-amber-700 dark:text-[#FACC15]">
                    {currentLicense.keyMask}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Hạn dùng:{' '}
                    <strong className="text-zinc-900 dark:text-white">
                      {currentLicense.expiresAt
                        ? formatDateVN(currentLicense.expiresAt.split('T')[0])
                        : 'Không giới hạn (Vĩnh viễn)'}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-zinc-500" />
                    <span>Mã máy:</span>
                    <button
                      type="button"
                      onClick={() => handleCopyText('device_id', deviceId)}
                      className="font-mono font-bold text-zinc-900 dark:text-white hover:text-amber-700 dark:hover:text-[#FACC15] inline-flex items-center gap-1"
                      title="Copy mã thiết bị"
                    >
                      <span>{deviceId}</span>
                      {copiedId === 'device_id' ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3 text-zinc-400" />
                      )}
                    </button>
                  </span>
                </div>
              </div>
            )}
          </div>

          {currentLicense?.activated && (
            <button
              type="button"
              onClick={async () => {
                onSetAdminToken(null);
                await onUpdateLicense(undefined);
                onAfterLogoutOrLock?.();
              }}
              className="min-h-[40px] rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/70 px-3 text-xs font-bold text-red-700 dark:text-red-300 inline-flex items-center gap-1.5 shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Đăng xuất Key hiện tại</span>
            </button>
          )}
        </div>

        {/* Upgrade / Switch Key */}
        <form
          onSubmit={handleSwitchLicenseKey}
          className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={switchKeyInput}
            onChange={(e) => setSwitchKeyInput(e.target.value)}
            placeholder="Nhập Key Full (1 tháng / 1 năm / Vĩnh viễn) để nâng cấp máy này..."
            className="flex-1 min-h-[44px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3.5 text-xs font-mono text-zinc-900 dark:text-white placeholder:font-sans placeholder:text-zinc-500 focus:border-[#FACC15] focus:outline-none"
          />
          <button
            type="submit"
            disabled={switchingKey || !switchKeyInput.trim()}
            className="min-h-[44px] rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-[#FACC15] hover:text-zinc-950 disabled:opacity-50 px-4 text-xs font-bold text-zinc-900 dark:text-white transition whitespace-nowrap"
          >
            {switchingKey ? 'Đang kích hoạt...' : 'Nâng cấp / Đổi Key'}
          </button>
        </form>
      </section>

      {/* Admin Key Management Section */}
      {!adminToken ? (
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-amber-500/50 dark:border-[#FACC15]/40 p-4 sm:p-5 space-y-3.5 shadow-sm dark:shadow-none">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/20 dark:bg-[#FACC15]/15 border border-amber-500/40 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-white">
                Trang Quản Trị Key &amp; Bán App (Dành cho Admin)
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                Dù thiết bị đang chạy Key dùng thử 7 ngày hay Key khách hàng, Admin chỉ cần nhập{' '}
                <strong className="text-zinc-900 dark:text-white">Key Admin</strong> vào đây để tạo Key bán App, xem thiết bị đã kích hoạt, gia hạn hoặc khóa Key từ xa.
              </p>
            </div>
          </div>
          <form onSubmit={handleAdminElevate} className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={adminLoginInput}
              onChange={(e) => setAdminLoginInput(e.target.value)}
              placeholder="Nhập Key Admin để mở Trang quản trị..."
              className="flex-1 min-h-[46px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3.5 text-sm font-mono text-zinc-900 dark:text-white placeholder:font-sans focus:border-[#FACC15] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loggingInAdmin || !adminLoginInput.trim()}
              className="min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-50 px-5 text-xs font-extrabold text-zinc-950 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {loggingInAdmin ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Unlock className="w-4 h-4" />
              )}
              <span>Mở Trang Quản Trị Admin</span>
            </button>
          </form>
        </section>
      ) : (
        <div className="space-y-5">
          {/* Admin Summary KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5">
              <div className="text-xs text-zinc-500">Tổng số Key</div>
              <div className="text-xl font-extrabold text-zinc-900 dark:text-white mt-0.5 tabular-nums">
                {keyStats.total}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5">
              <div className="text-xs text-zinc-500">Đang hoạt động</div>
              <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                {keyStats.active}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5">
              <div className="text-xs text-zinc-500">Key dùng thử 7 ngày</div>
              <div className="text-xl font-extrabold text-amber-700 dark:text-[#FACC15] mt-0.5 tabular-nums">
                {keyStats.trial}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-3.5">
              <div className="text-xs text-zinc-500">Hết hạn / Đã khóa</div>
              <div className="text-xl font-extrabold text-red-600 dark:text-red-400 mt-0.5 tabular-nums">
                {keyStats.expiredOrRevoked}
              </div>
            </div>
          </div>

          {/* Distribute App / APK to Customers */}
          <AppApkDistributorCard
            adminToken={adminToken}
            storeName={settings.storeName}
            apkInfo={apkInfo}
            onApkUpdated={(info) => setApkInfo(info)}
            onStatus={(msg) => setStatusMsg(msg)}
            onError={(msg) => setErrorMsg(msg)}
            onAuthExpired={() => {
              onSetAdminToken(null);
              setErrorMsg('Phiên Admin đã hết hạn. Vui lòng nhập lại Key Admin.');
            }}
          />

          {/* Create Commercial Key Form */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-amber-500/50 dark:border-[#FACC15]/40 p-4 sm:p-5 space-y-3.5 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-amber-700 dark:text-[#FACC15] flex items-center gap-1.5">
                <Plus className="w-4 h-4" />
                <span>Tạo Key bản quyền mới để bán App</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAdminKeyEditor((v) => !v)}
                className="text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:text-amber-700 dark:hover:text-[#FACC15] underline"
              >
                {showAdminKeyEditor ? 'Ẩn đổi Key Admin' : 'Đổi Key Admin'}
              </button>
            </div>

            {showAdminKeyEditor && (
              <div className="rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5">
                <div className="text-xs font-bold text-zinc-900 dark:text-white">
                  Thay đổi Key Admin riêng của bạn
                </div>
                {hasEnvAdminKey ? (
                  <div className="text-xs text-amber-700 dark:text-amber-300">
                    Đang dùng Key Admin từ biến môi trường ADMIN_LICENSE_KEY trên máy chủ.
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      value={newAdminKeyInput}
                      onChange={(e) => setNewAdminKeyInput(e.target.value)}
                      placeholder="Nhập Key Admin mới (từ 6 ký tự)..."
                      className="flex-1 min-h-[40px] rounded-xl bg-white dark:bg-[#141418] border border-zinc-300 dark:border-zinc-700 px-3 text-xs font-mono text-zinc-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={savingAdminKey || newAdminKeyInput.trim().length < 6}
                      onClick={() => handleChangeAdminKey(false)}
                      className="min-h-[40px] rounded-xl bg-[#FACC15] px-3.5 text-xs font-extrabold text-zinc-950 disabled:opacity-50"
                    >
                      Lưu Key mới
                    </button>
                    {usingCustomAdminKey && (
                      <button
                        type="button"
                        disabled={savingAdminKey}
                        onClick={() => handleChangeAdminKey(true)}
                        className="min-h-[40px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 px-3 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Về mặc định</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleCreateCustomerKey} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Tên shop / Khách hàng mua App *
                  </label>
                  <input
                    type="text"
                    value={holderName}
                    onChange={(e) => setHolderName(e.target.value)}
                    placeholder="VD: Điện Máy Minh Tuấn - Cần Thơ"
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Số điện thoại / Zalo khách
                  </label>
                  <input
                    type="tel"
                    value={holderPhone}
                    onChange={(e) => setHolderPhone(e.target.value)}
                    placeholder="VD: 0908xxxxxx"
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Gói thời hạn
                  </label>
                  <select
                    value={planId}
                    onChange={(e) => setPlanId(e.target.value as Exclude<LicensePlanId, 'admin'>)}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3 text-xs font-bold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                  >
                    {PLAN_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Số ngày riêng
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={customDaysInput}
                    onChange={(e) => setCustomDaysInput(e.target.value)}
                    placeholder="Theo gói"
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white tabular-nums focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Số máy tối đa
                  </label>
                  <select
                    value={maxDevicesInput}
                    onChange={(e) => setMaxDevicesInput(Number(e.target.value))}
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3 text-xs font-bold text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                  >
                    <option value={1}>1 máy (Chuẩn)</option>
                    <option value={2}>2 máy</option>
                    <option value={5}>5 máy (Chuỗi shop)</option>
                    <option value={9999}>Không giới hạn</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Mã Key tự đặt
                  </label>
                  <input
                    type="text"
                    value={customKeyInput}
                    onChange={(e) => setCustomKeyInput(e.target.value)}
                    placeholder="Trống = tự tạo"
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3 text-xs font-mono text-zinc-900 dark:text-white placeholder:font-sans focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Ghi chú thu tiền
                  </label>
                  <input
                    type="text"
                    value={keyNote}
                    onChange={(e) => setKeyNote(e.target.value)}
                    placeholder="VD: CK 1.5tr"
                    className="w-full min-h-[42px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-300 dark:border-zinc-700 px-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                  />
                </div>
              </div>

              {/* Feature Scopes Selection */}
              <div className="rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    Quyền mở khóa tính năng cho Key này:
                  </span>
                  <button
                    type="button"
                    onClick={() => setUnlockAllFeatures((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                      unlockAllFeatures
                        ? 'bg-[#FACC15] text-zinc-950'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {unlockAllFeatures ? 'Mở tất cả tính năng' : 'Chọn từng tính năng'}
                  </button>
                </div>
                {!unlockAllFeatures && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {FEATURE_SCOPE_OPTIONS.map((scope) => {
                      const checked = selectedScopes.includes(scope.id);
                      return (
                        <label
                          key={scope.id}
                          className="flex items-center gap-2 rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedScopes((prev) => [...prev, scope.id]);
                              } else if (selectedScopes.length > 1) {
                                setSelectedScopes((prev) => prev.filter((s) => s !== scope.id));
                              }
                            }}
                            className="accent-[#FACC15]"
                          />
                          <span>{scope.label}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={creatingKey}
                className="w-full min-h-[46px] rounded-xl bg-[#FACC15] hover:bg-yellow-300 disabled:opacity-60 text-zinc-950 text-sm font-extrabold inline-flex items-center justify-center gap-2"
              >
                {creatingKey ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>Tạo Key kích hoạt mới</span>
              </button>
            </form>
          </section>

          {/* Issued Keys List */}
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-white tabular-nums">
                Danh sách Key đã phát hành ({issuedKeys.length})
              </h3>
              <button
                type="button"
                onClick={loadIssuedKeys}
                disabled={loadingKeys}
                className="min-h-[36px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1C1C22] hover:border-[#FACC15] px-3 text-xs font-bold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingKeys ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            {issuedKeys.length > 0 && (
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-600 dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchKeyQuery}
                  onChange={(e) => setSearchKeyQuery(e.target.value)}
                  placeholder="Tìm theo tên shop, SĐT hoặc mã Key..."
                  className="w-full min-h-[40px] rounded-xl bg-zinc-50 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 pl-9 pr-3 text-xs text-zinc-900 dark:text-white focus:border-[#FACC15] focus:outline-none"
                />
              </div>
            )}

            {filteredKeys.length === 0 ? (
              <div className="rounded-2xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-6 text-center text-xs text-zinc-600 dark:text-zinc-400">
                {issuedKeys.length === 0
                  ? 'Chưa có Key nào được tạo. Hãy điền tên khách hàng ở trên để tạo Key đầu tiên.'
                  : 'Không tìm thấy Key phù hợp.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredKeys.map((rec) => {
                  const statusMeta =
                    rec.status === 'revoked'
                      ? {
                          label: 'Đã khóa',
                          cls: 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800/70',
                        }
                      : rec.status === 'expired'
                      ? {
                          label: 'Hết hạn',
                          cls: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700/70',
                        }
                      : rec.status === 'active'
                      ? {
                          label: 'Đang dùng',
                          cls: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-700/70',
                        }
                      : {
                          label: 'Chưa kích hoạt',
                          cls: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-700/70',
                        };

                  const boundDevices = rec.deviceActivations
                    ? Object.values(rec.deviceActivations)
                    : [];
                  const maxDev = rec.maxDevices ?? 1;

                  return (
                    <div
                      key={rec.id}
                      className="rounded-2xl bg-zinc-50 dark:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-zinc-900 dark:text-white truncate">
                            {rec.holderName}
                            {rec.holderPhone && (
                              <span className="text-xs font-normal text-zinc-600 dark:text-zinc-400 ml-2 tabular-nums">
                                · {rec.holderPhone}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-mono font-bold text-amber-700 dark:text-[#FACC15] mt-0.5 break-all">
                            {rec.key}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border shrink-0 ${statusMeta.cls}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                        <span>
                          Gói: <strong className="text-zinc-800 dark:text-zinc-200">{rec.planLabel}</strong>
                        </span>
                        <span>Tạo: {formatDateVN(rec.createdAt.split('T')[0])}</span>
                        <span>
                          Hết hạn:{' '}
                          {rec.expiresAt
                            ? formatDateVN(rec.expiresAt.split('T')[0])
                            : rec.durationDays
                            ? `${rec.durationDays} ngày từ lúc nhập Key`
                            : 'Vĩnh viễn'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDevicesId((cur) => (cur === rec.id ? null : rec.id))
                          }
                          className="inline-flex items-center gap-1 font-bold text-sky-700 dark:text-sky-400 hover:underline"
                        >
                          <Laptop className="w-3 h-3" />
                          <span>
                            Thiết bị: {boundDevices.length}/
                            {maxDev >= 100 ? 'Không giới hạn' : maxDev} máy
                          </span>
                        </button>
                        {rec.note && (
                          <span className="text-amber-700 dark:text-[#FACC15]">Ghi chú: {rec.note}</span>
                        )}
                      </div>

                      {expandedDevicesId === rec.id && (
                        <div className="rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 p-2.5 space-y-1.5 text-[11px]">
                          {boundDevices.length === 0 ? (
                            <div className="text-zinc-500">Chưa có thiết bị nào kích hoạt mã Key này.</div>
                          ) : (
                            boundDevices.map((dev) => (
                              <div
                                key={dev.deviceId}
                                className="flex flex-wrap items-center justify-between gap-2 text-zinc-700 dark:text-zinc-300"
                              >
                                <span className="font-mono font-bold text-zinc-900 dark:text-white">
                                  {dev.deviceId}{' '}
                                  {dev.deviceLabel ? (
                                    <span className="font-sans font-normal text-zinc-500">
                                      ({dev.deviceLabel})
                                    </span>
                                  ) : null}
                                </span>
                                <span className="tabular-nums text-zinc-500">
                                  Kích hoạt: {formatDateVN(dev.activatedAt.split('T')[0])} · Hết hạn:{' '}
                                  {dev.expiresAt ? formatDateVN(dev.expiresAt.split('T')[0]) : 'Vĩnh viễn'}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => handleCopyText(rec.id, rec.key)}
                          className="min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-2.5 text-[11px] font-bold text-zinc-900 dark:text-white inline-flex items-center gap-1"
                        >
                          {copiedId === rec.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-amber-700 dark:text-[#FACC15]" />
                          )}
                          <span>{copiedId === rec.id ? 'Đã copy' : 'Copy Key'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyHandoverMessage(rec)}
                          className="min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-[#FACC15] px-2.5 text-[11px] font-bold text-amber-700 dark:text-[#FACC15] inline-flex items-center gap-1"
                        >
                          {copiedId === `msg_${rec.id}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Share2 className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedId === `msg_${rec.id}` ? 'Đã copy tin' : 'Copy tin Zalo'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDistributeAppAndKey(rec)}
                          className="min-h-[34px] rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/40 hover:border-emerald-500 px-2.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
                          title="Gửi trọn bộ Link tải App / .APK và mã Key cho khách"
                        >
                          {copiedId === `dist_${rec.id}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedId === `dist_${rec.id}`
                              ? 'Đã copy gói gửi'
                              : apkInfo?.available
                              ? 'Phân phối .APK + Key'
                              : 'Phân phối App + Key'}
                          </span>
                        </button>

                        {rec.durationDays !== null && (
                          <button
                            type="button"
                            onClick={() => handleUpdateRecord(rec.id, { action: 'extend', days: 30 })}
                            className="min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-emerald-500 px-2.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>+30 ngày</span>
                          </button>
                        )}

                        {boundDevices.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleUpdateRecord(rec.id, { action: 'reset_devices' })}
                            className="min-h-[34px] rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141418] hover:border-sky-500 px-2.5 text-[11px] font-bold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1"
                            title="Gỡ toàn bộ thiết bị cũ để chuyển máy hoặc reset dùng thử"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Gỡ máy / Reset</span>
                          </button>
                        )}

                        {rec.status === 'active' && rec.durationDays !== null && (
                          <button
                            type="button"
                            onClick={() => handleUpdateRecord(rec.id, { action: 'expire_now' })}
                            className="min-h-[34px] rounded-lg border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/30 px-2.5 text-[11px] font-bold text-orange-700 dark:text-orange-300 inline-flex items-center gap-1"
                            title="Chuyển sang trạng thái hết hạn ngay"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Cho hết hạn</span>
                          </button>
                        )}

                        {rec.status === 'revoked' ? (
                          <button
                            type="button"
                            onClick={() => handleUpdateRecord(rec.id, { action: 'restore' })}
                            className="min-h-[34px] rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Mở lại Key</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleUpdateRecord(rec.id, { action: 'revoke' })}
                            className="min-h-[34px] rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/30 px-2.5 text-[11px] font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Khóa Key</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeleteRecord(rec.id)}
                          className="min-h-[34px] rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-2.5 text-[11px] font-bold text-red-600 dark:text-red-400 inline-flex items-center gap-1 ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
