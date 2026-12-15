import React, { useEffect, useState } from 'react';
import { Delete, Fingerprint, Moon, ScanFace, ShieldCheck, Sun } from 'lucide-react';
import { SecuritySettings, STORE_LOGO_PATH } from '../types/inventory';
import {
  hashPin,
  isPlatformBiometricAvailable,
  registerBiometricCredential,
  verifyBiometricCredential,
} from '../utils/biometric';

interface BiometricLockScreenProps {
  settings: SecuritySettings;
  onUnlock: () => void;
  onUpdateSettings: (updated: SecuritySettings) => Promise<void>;
}

export const BiometricLockScreen: React.FC<BiometricLockScreenProps> = ({
  settings,
  onUnlock,
  onUpdateSettings,
}) => {
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [isScanning, setIsScanning] = useState(false);

  useEffect(() => {
    isPlatformBiometricAvailable().then((avail) => {
      setBiometricSupported(avail);
    });
  }, []);

  useEffect(() => {
    if (settings.biometricEnabled && settings.biometricCredentialId) {
      const timer = setTimeout(() => {
        handleBiometricUnlock();
      }, 280);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleBiometricUnlock = async () => {
    setErrorMsg('');
    setIsScanning(true);

    if (settings.biometricEnabled && settings.biometricCredentialId) {
      const res = await verifyBiometricCredential(settings.biometricCredentialId);
      setIsScanning(false);
      if (res.ok) {
        onUnlock();
      } else {
        setErrorMsg(res.error || 'Quét sinh trắc học thất bại.');
      }
      return;
    }

    const reg = await registerBiometricCredential(settings.storeName);
    setIsScanning(false);
    if (reg.ok && reg.credentialId) {
      await onUpdateSettings({
        ...settings,
        biometricEnabled: true,
        biometricCredentialId: reg.credentialId,
      });
      onUnlock();
    } else {
      setErrorMsg(reg.error || 'Chưa bật sinh trắc học. Vui lòng nhập mã PIN.');
    }
  };

  const handleDigit = async (digit: string) => {
    if (pin.length >= 6) return;
    const nextPin = pin + digit;
    setPin(nextPin);
    setErrorMsg('');

    if (nextPin.length === 6) {
      const hashed = await hashPin(nextPin);
      if (hashed === settings.pinHash) {
        onUnlock();
      } else {
        setErrorMsg('Mã PIN không đúng. Mặc định ban đầu: 123456');
        setTimeout(() => setPin(''), 350);
      }
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setErrorMsg('');
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-zinc-100 dark:bg-[#09090B] text-zinc-900 dark:text-white px-5 py-6 overflow-y-auto">
      <div className="w-full max-w-sm flex justify-end">
        <button
          type="button"
          onClick={() =>
            onUpdateSettings({
              ...settings,
              themeMode: settings.themeMode === 'light' ? 'dark' : 'light',
            })
          }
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

      {/* Brand Logo & Store Identity */}
      <div className="w-full max-w-sm flex flex-col items-center pt-1">
        <div className="w-28 h-28 rounded-full bg-black p-0.5 border-2 border-[#FACC15] shadow-xl shadow-yellow-500/10 overflow-hidden mb-3">
          <img
            src={settings.storeLogo || STORE_LOGO_PATH}
            alt={`Logo ${settings.storeName || 'cửa hàng'}`}
            className="w-full h-full object-cover rounded-full"
          />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-amber-700 dark:text-[#FACC15] text-center text-balance">
          {settings.storeName || 'Điện máy siêu rẽ'}
        </h1>
        <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 text-center">
          {settings.ownerName ? `${settings.ownerName} · ` : ''}
          {settings.storePhone}
        </p>
        <p className="mt-2 text-xs text-zinc-700 dark:text-zinc-300 text-center">
          Quét vân tay, khuôn mặt hoặc nhập mã PIN để mở kho hàng
        </p>
      </div>

      {/* Biometric & PIN Pad */}
      <div className="w-full max-w-sm my-4 flex flex-col items-center">
        <button
          type="button"
          onClick={handleBiometricUnlock}
          disabled={isScanning}
          className="w-full flex items-center gap-3 rounded-2xl bg-white dark:bg-[#141418] hover:bg-zinc-50 dark:hover:bg-[#1C1C22] border border-zinc-200 dark:border-zinc-800 hover:border-[#FACC15]/60 px-4 py-3.5 text-left transition active:scale-[0.98] min-h-[64px] shadow-sm dark:shadow-none"
        >
          <div className="w-11 h-11 rounded-xl bg-[#FACC15] text-zinc-950 flex items-center justify-center shrink-0">
            {biometricSupported ? (
              <Fingerprint className="w-6 h-6" />
            ) : (
              <ScanFace className="w-6 h-6" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-zinc-900 dark:text-white">
              {isScanning
                ? 'Đang chờ xác thực hệ thống...'
                : settings.biometricEnabled
                ? 'Mở khóa bằng Vân tay / Khuôn mặt'
                : 'Bật Vân tay / Khuôn mặt Android'}
            </div>
            <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
              {settings.biometricEnabled
                ? 'Chạm cảm biến vân tay hoặc nhìn camera trước'
                : 'Liên kết sinh trắc học thiết bị Xiaomi 17 Pro Max'}
            </div>
          </div>
        </button>

        {/* PIN Indicators */}
        <div className="mt-5 mb-3 flex flex-col items-center w-full">
          <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 mb-3">
            <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-[#FACC15]" />
            <span>Hoặc nhập mã PIN 6 số (mặc định: 123456)</span>
          </div>
          <div className="flex items-center gap-3.5" aria-label="Ô nhập mã PIN 6 số">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                  idx < pin.length
                    ? 'bg-[#FACC15] scale-110'
                    : 'bg-zinc-200 dark:bg-zinc-800 border border-zinc-400 dark:border-zinc-700'
                }`}
              />
            ))}
          </div>
          {errorMsg && (
            <p className="mt-3 text-xs font-semibold text-amber-700 dark:text-[#FACC15] text-center max-w-xs leading-relaxed">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5 w-full max-w-[290px] mt-1">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-14 rounded-2xl bg-white dark:bg-[#141418] hover:bg-zinc-50 dark:hover:bg-[#1C1C22] active:bg-zinc-200 dark:active:bg-zinc-800 text-xl font-bold text-zinc-900 dark:text-white tabular-nums transition active:scale-95 flex items-center justify-center border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBiometricUnlock}
            aria-label="Quét vân tay hoặc khuôn mặt"
            className="h-14 rounded-2xl bg-white dark:bg-[#141418] hover:bg-zinc-50 dark:hover:bg-[#1C1C22] text-amber-600 dark:text-[#FACC15] transition active:scale-95 flex items-center justify-center border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none"
          >
            <Fingerprint className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl bg-white dark:bg-[#141418] hover:bg-zinc-50 dark:hover:bg-[#1C1C22] active:bg-zinc-200 dark:active:bg-zinc-800 text-xl font-bold text-zinc-900 dark:text-white tabular-nums transition active:scale-95 flex items-center justify-center border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Xóa số"
            className="h-14 rounded-2xl bg-white dark:bg-[#141418] hover:bg-zinc-50 dark:hover:bg-[#1C1C22] text-zinc-700 dark:text-zinc-300 transition active:scale-95 flex items-center justify-center border border-zinc-200 dark:border-zinc-800 shadow-sm dark:shadow-none"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>

      <p className="text-[11px] text-zinc-500 text-center">
        {settings.storeAddress}
      </p>
    </div>
  );
};
