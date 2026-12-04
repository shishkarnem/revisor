import React, { useState } from 'react';
import { Download, Smartphone, X, Loader2 } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';
import { useDevicePermissions } from './controls/useDevicePermissions';
import { PWAInstallGuideModal } from './PWAInstallGuideModal';

interface PWAInstallBannerProps {
  theme: 'dark' | 'light';
  userId?: string | null;
}

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({ theme, userId }) => {
  const { isDismissed, dismissFor14Days } = usePWAInstall();
  const {
    isInstallable,
    isInstalled,
    isRelatedAppInstalled,
    isIOS,
    isMobile,
    isInAppBrowser,
    isRequesting,
    progressLabel,
    installAndGrantAll,
  } = useDevicePermissions(userId);
  const [showGuide, setShowGuide] = useState(false);

  const effectiveInstalled = isInstalled || isRelatedAppInstalled;
  // Show install banner in browser when not installed and not snoozed for 14 days
  const shouldShow = !effectiveInstalled && !isDismissed && (isInstallable || isMobile);
  if (!shouldShow && !showGuide) return null;

  const isDark = theme === 'dark';

  const handleInstallClick = async () => {
    const res = await installAndGrantAll();
    if (res.needsInstallGuide) {
      setShowGuide(true);
    }
  };

  return (
    <>
      {shouldShow && (
        <div
          className={`mb-4 p-3.5 sm:p-4 rounded-2xl border backdrop-blur-md transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isDark
              ? 'bg-transparent border-[#E7C768]/50 text-white shadow-[0_0_24px_rgba(244,238,142,0.18)]'
              : 'bg-transparent border-amber-800/35 text-amber-950 shadow-sm'
          }`}
          id="cabinet-pwa-install-banner"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 flex items-center justify-center shrink-0 shadow-md">
              <Smartphone size={20} />
            </div>
            <div className="min-w-0">
              <p className={`text-[14px] font-extrabold leading-snug ${isDark ? 'text-[#F4EE8E]' : 'text-amber-950'}`}>
                Установить «ИИ Ревизор» и выдать доступы в 1 клик
              </p>
              <p className={`text-[14px] leading-snug ${isDark ? 'text-amber-100/80' : 'text-amber-900'}`}>
                Push-уведомления, камера, микрофон, звук и геолокация для отчетов и звонков
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isRequesting}
              onClick={handleInstallClick}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-[14px] shadow-md hover:brightness-105 active:scale-95 transition-all cursor-pointer flex items-center gap-2"
            >
              {isRequesting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              <span>{isRequesting ? (progressLabel || 'Настройка...') : 'Установить и разрешить'}</span>
            </button>

            <button
              type="button"
              onClick={dismissFor14Days}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-[14px] font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                isDark
                  ? 'border-amber-400/40 text-amber-100 hover:bg-amber-400/15'
                  : 'border-amber-800/30 text-amber-950 hover:bg-amber-100/60'
              }`}
              title="Напомнить через 14 дней"
            >
              <X size={16} />
              <span>Позже</span>
            </button>
          </div>
        </div>
      )}

      <PWAInstallGuideModal
        isOpen={showGuide}
        isIOS={isIOS}
        isInAppBrowser={isInAppBrowser}
        theme={theme}
        onClose={() => setShowGuide(false)}
      />
    </>
  );
};
