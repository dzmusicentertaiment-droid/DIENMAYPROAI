import React from 'react';
import { KeyRound, X } from 'lucide-react';
import { APP_VERSION, LicenseActivationState, SecuritySettings } from '../types/inventory';
import { LicenseAdminConsole } from './LicenseAdminConsole';

interface LicenseManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: SecuritySettings;
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  onUpdateLicense: (license: LicenseActivationState | undefined) => Promise<void>;
}

export const LicenseManagerModal: React.FC<LicenseManagerModalProps> = ({
  isOpen,
  onClose,
  settings,
  adminToken,
  onSetAdminToken,
  onUpdateLicense,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-zinc-100 dark:bg-[#09090B] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-white dark:bg-[#141418] border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/20 dark:bg-[#FACC15]/15 border border-amber-500/40 dark:border-[#FACC15]/30 text-amber-700 dark:text-[#FACC15] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-zinc-900 dark:text-white truncate">
                Quản trị Key bản quyền &amp; Bán App
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                {APP_VERSION} · Nâng cấp Key Full &amp; Quản trị hệ thống Key
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <LicenseAdminConsole
            settings={settings}
            adminToken={adminToken}
            onSetAdminToken={onSetAdminToken}
            onUpdateLicense={onUpdateLicense}
            onAfterLogoutOrLock={onClose}
          />
        </div>
      </div>
    </div>
  );
};
