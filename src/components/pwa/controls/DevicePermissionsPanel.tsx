import React, { useState } from 'react';
import {
  Bell,
  Mic,
  Camera,
  Volume2,
  MapPin,
  Check,
  AlertTriangle,
  ShieldCheck,
  Download,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { useDevicePermissions } from './useDevicePermissions';
import { PWAInstallGuideModal } from '../PWAInstallGuideModal';
import type { DevicePermissionKey, DevicePermissionStatus } from '../../../utils/pwa/devicePermissions';

interface DevicePermissionsPanelProps {
  userId?: string | null;
  theme?: 'dark' | 'light';
  compact?: boolean;
  onOpenPushSettings?: () => void;
}

const ICONS: Record<DevicePermissionKey, React.ComponentType<{ size?: number; className?: string }>> = {
  notifications: Bell,
  microphone: Mic,
  camera: Camera,
  audioOutput: Volume2,
  geolocation: MapPin,
};

function renderStatusLabel(status: DevicePermissionStatus): string {
  switch (status) {
    case 'granted':
      return 'Разрешено';
    case 'denied':
      return 'Заблокировано';
    case 'needs_pwa':
      return 'После установки';
    case 'unsupported':
      return 'Недоступно';
    default:
      return 'Требуется';
  }
}

export const DevicePermissionsPanel: React.FC<DevicePermissionsPanelProps> = ({
  userId,
  theme,
  compact = false,
}) => {
  const {
    snapshot,
    isChecking,
    isRequesting,
    progressLabel,
    isInstallable,
    isInstalled,
    isRelatedAppInstalled,
    isIOS,
    isInAppBrowser,
    refresh,
    installAndGrantAll,
    grantAllPermissionsOnly,
  } = useDevicePermissions(userId);

  const [showGuideModal, setShowGuideModal] = useState(false);

  const resolvedTheme: 'dark' | 'light' =
    theme ??
    (typeof document !== 'undefined' && document.documentElement.classList.contains('theme-light')
      ? 'light'
      : 'dark');
  const isDark = resolvedTheme === 'dark';

  const items = snapshot?.items || [];
  const grantedCount = snapshot?.grantedCount ?? 0;
  const applicableCount = snapshot?.applicableCount || 5;
  const allGranted = Boolean(snapshot?.allGranted);
  const hasDenied = Boolean(snapshot?.hasDenied);
  const deniedItems = items.filter((i) => i.status === 'denied');
  const effectiveInstalled = isInstalled || isRelatedAppInstalled;

  const handleOneClickSetup = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (effectiveInstalled) {
      await grantAllPermissionsOnly();
      return;
    }
    const res = await installAndGrantAll();
    if (res.needsInstallGuide && !res.snapshot.allGranted) {
      setShowGuideModal(true);
    } else if (res.needsInstallGuide && !isInstalled && !isRelatedAppInstalled) {
      setShowGuideModal(true);
    }
  };

  const buttonText = (() => {
    if (isRequesting) return progressLabel || 'Настраиваем...';
    if (!effectiveInstalled) {
      if (isInstallable) {
        return allGranted ? 'Установить PWA в 1 клик' : 'Установить и разрешить всё';
      }
      return allGranted ? 'Добавить на экран' : 'Разрешить всё и установить';
    }
    if (allGranted) return `Проверить доступы (${grantedCount}/${applicableCount})`;
    return `Разрешить все доступы (${grantedCount}/${applicableCount})`;
  })();

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="space-y-2.5"
      id={compact ? 'profile-device-permissions-compact' : 'device-permissions-panel'}
    >
      {/* Summary row */}
      <div className="flex items-center justify-between gap-2 text-[14px]">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck
            size={16}
            className={`shrink-0 ${
              allGranted
                ? isDark
                  ? 'text-[#F4EE8E]'
                  : 'text-amber-800'
                : isDark
                  ? 'text-amber-300'
                  : 'text-amber-900'
            }`}
          />
          <span
            className={`font-bold truncate ${
              isDark ? 'text-[#F4EE8E]' : 'text-amber-950'
            }`}
          >
            Доступы: {grantedCount}/{applicableCount}
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            refresh();
          }}
          disabled={isChecking || isRequesting}
          title="Перепроверить разрешения"
          aria-label="Перепроверить разрешения"
          className={`min-h-[36px] min-w-[36px] px-2 rounded-lg border text-[12px] font-semibold flex items-center gap-1 transition-colors cursor-pointer bg-transparent ${
            isDark
              ? 'border-amber-400/35 text-amber-200 hover:bg-amber-400/15'
              : 'border-amber-900/30 text-amber-950 hover:bg-amber-900/10'
          }`}
        >
          <RefreshCw size={13} className={isChecking ? 'animate-spin' : ''} />
          {!compact && <span>Обновить</span>}
        </button>
      </div>

      {/* Permissions status list */}
      <div
        className={
          compact
            ? 'grid grid-cols-2 gap-x-3 gap-y-1.5 text-[13px]'
            : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[14px]'
        }
      >
        {items.map((item) => {
          const Icon = ICONS[item.key];
          const isOk = item.status === 'granted';
          const isBad = item.status === 'denied';
          return (
            <div
              key={item.key}
              className={`flex items-center justify-between gap-2 ${
                compact
                  ? 'py-1 border-b border-amber-500/15'
                  : `p-2.5 rounded-xl border ${
                      isOk
                        ? isDark
                          ? 'border-[#E7C768]/50 text-white'
                          : 'border-amber-900/35 text-amber-950'
                        : isDark
                          ? 'border-amber-400/25 text-amber-100/85'
                          : 'border-amber-900/25 text-amber-900'
                    }`
              }`}
              title={item.description}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Icon
                  size={compact ? 14 : 16}
                  className={`shrink-0 ${
                    isOk
                      ? isDark
                        ? 'text-[#F4EE8E]'
                        : 'text-amber-800'
                      : isBad
                        ? 'text-red-500'
                        : isDark
                          ? 'text-amber-300/75'
                          : 'text-amber-800/75'
                  }`}
                />
                <span
                  className={`truncate font-medium ${
                    isDark ? 'text-amber-50' : 'text-amber-950'
                  }`}
                >
                  {compact ? item.shortLabel : item.label}
                </span>
              </div>

              <span
                className={`shrink-0 flex items-center gap-1 text-[12px] font-bold whitespace-nowrap ${
                  isOk
                    ? isDark
                      ? 'text-[#F4EE8E]'
                      : 'text-emerald-800'
                    : isBad
                      ? isDark
                        ? 'text-red-400'
                        : 'text-red-700'
                      : isDark
                        ? 'text-amber-300/80'
                        : 'text-amber-900/80'
                }`}
              >
                {isOk ? (
                  <Check size={13} strokeWidth={3} />
                ) : isBad ? (
                  <AlertTriangle size={13} />
                ) : null}
                <span>{compact ? (isOk ? 'Да' : isBad ? 'Нет' : '...') : renderStatusLabel(item.status)}</span>
              </span>
            </div>
          );
        })}
      </div>

      {/* Primary single-click action button */}
      <button
        type="button"
        onClick={handleOneClickSetup}
        disabled={isRequesting}
        id={compact ? 'profile-one-click-pwa-perms-btn' : 'settings-one-click-pwa-perms-btn'}
        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl font-bold text-[14px] border transition-all cursor-pointer flex items-center justify-center gap-2 shadow-md active:scale-98 ${
          allGranted && effectiveInstalled
            ? isDark
              ? 'bg-transparent border-[#E7C768]/60 text-[#F4EE8E] hover:bg-amber-400/15 shadow-none'
              : 'bg-transparent border-amber-900/45 text-amber-950 hover:bg-amber-900/10 shadow-none'
            : 'bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 border-amber-300/80 hover:brightness-105'
        }`}
      >
        {isRequesting ? (
          <Loader2 size={16} className="shrink-0 animate-spin" />
        ) : allGranted && effectiveInstalled ? (
          <ShieldCheck size={16} className="shrink-0" />
        ) : (
          <Download size={16} className="shrink-0" />
        )}
        <span className="truncate">{buttonText}</span>
      </button>

      {/* Clear help only if OS/browser explicitly blocked something or iOS Safari needs Home Screen */}
      {hasDenied && (
        <p className={`text-[12px] leading-snug ${isDark ? 'text-red-300' : 'text-red-800'}`}>
          Заблокировано в настройках устройства/браузера:{' '}
          {deniedItems.map((i) => i.shortLabel).join(', ')}. Откройте значок замка в адресной
          строке или настройки приложения на телефоне и включите доступ.
        </p>
      )}

      {!hasDenied && snapshot?.needsPwaForPush && (
        <p className={`text-[12px] leading-snug ${isDark ? 'text-amber-200/85' : 'text-amber-900'}`}>
          На iPhone Push-уведомления включатся автоматически сразу после добавления иконки на экран «Домой» через Safari.
        </p>
      )}

      <PWAInstallGuideModal
        isOpen={showGuideModal}
        isIOS={isIOS}
        isInAppBrowser={isInAppBrowser}
        theme={resolvedTheme}
        onClose={() => setShowGuideModal(false)}
      />
    </div>
  );
};
