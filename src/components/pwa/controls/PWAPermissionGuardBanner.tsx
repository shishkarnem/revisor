import React, { useState } from 'react';
import { ShieldAlert, ShieldCheck, Loader2, X } from 'lucide-react';
import { useDevicePermissions } from './useDevicePermissions';

interface PWAPermissionGuardBannerProps {
  theme: 'dark' | 'light';
  userId?: string | null;
}

/**
 * Automatically verifies device permissions when running inside installed PWA (Android / iOS / Desktop)
 * and provides a 1-click button to grant Push, Mic, Camera, Audio output, and Geolocation together.
 */
export const PWAPermissionGuardBanner: React.FC<PWAPermissionGuardBannerProps> = ({
  theme,
  userId,
}) => {
  const {
    snapshot,
    isInstalled,
    isRequesting,
    progressLabel,
    grantAllPermissionsOnly,
  } = useDevicePermissions(userId);
  const [hiddenForSession, setHiddenForSession] = useState(false);

  if (!isInstalled || !snapshot || snapshot.allGranted || hiddenForSession) {
    return null;
  }

  const isDark = theme === 'dark';
  const missingNames = snapshot.items
    .filter((i) => i.status !== 'granted' && i.status !== 'unsupported')
    .map((i) => i.shortLabel)
    .join(', ');

  return (
    <div
      id="pwa-runtime-permissions-guard"
      className={`mb-4 p-3.5 sm:p-4 rounded-2xl border backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isDark
          ? 'bg-transparent border-[#E7C768]/60 text-white shadow-[0_0_24px_rgba(244,238,142,0.2)]'
          : 'bg-transparent border-amber-900/40 text-amber-950 shadow-sm'
      }`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 flex items-center justify-center shrink-0 shadow-md">
          <ShieldAlert size={20} />
        </div>
        <div className="min-w-0 space-y-0.5">
          <p className={`text-[14px] font-extrabold leading-snug ${isDark ? 'text-[#F4EE8E]' : 'text-amber-950'}`}>
            Проверка доступов PWA: выдано {snapshot.grantedCount} из {snapshot.applicableCount}
          </p>
          <p className={`text-[13px] leading-snug ${isDark ? 'text-amber-100/85' : 'text-amber-900'}`}>
            Для работы отчетов, звонков и уведомлений требуется доступ: {missingNames}.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => grantAllPermissionsOnly()}
          disabled={isRequesting}
          id="pwa-guard-grant-all-btn"
          className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-[14px] shadow-md hover:brightness-105 active:scale-95 transition-all cursor-pointer flex items-center gap-2"
        >
          {isRequesting ? (
            <Loader2 size={16} className="animate-spin shrink-0" />
          ) : (
            <ShieldCheck size={16} className="shrink-0" />
          )}
          <span>{isRequesting ? (progressLabel || 'Запрос...') : 'Разрешить всё в 1 клик'}</span>
        </button>

        <button
          type="button"
          onClick={() => setHiddenForSession(true)}
          title="Скрыть на этот сеанс"
          aria-label="Скрыть на этот сеанс"
          className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
            isDark
              ? 'border-amber-400/40 text-amber-200 hover:bg-amber-400/15'
              : 'border-amber-900/30 text-amber-950 hover:bg-amber-900/10'
          }`}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
};
