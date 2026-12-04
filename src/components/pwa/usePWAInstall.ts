import { useEffect, useState, useCallback } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __rrDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
  interface Navigator {
    getInstalledRelatedApps?: () => Promise<Array<{ id?: string; platform?: string; url?: string }>>;
  }
}

const DISMISS_STORAGE_KEY = 'rr_pwa_dismissed_until';
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

let sharedDeferredPrompt: BeforeInstallPromptEvent | null =
  typeof window !== 'undefined' ? window.__rrDeferredInstallPrompt || null : null;
const promptListeners = new Set<(ev: BeforeInstallPromptEvent | null) => void>();

function syncGlobalPrompt(ev: BeforeInstallPromptEvent | null) {
  sharedDeferredPrompt = ev;
  if (typeof window !== 'undefined') {
    window.__rrDeferredInstallPrompt = ev;
  }
  promptListeners.forEach((cb) => cb(ev));
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    syncGlobalPrompt(e as BeforeInstallPromptEvent);
  });

  window.addEventListener('rr-pwa-install-prompt-changed', () => {
    syncGlobalPrompt(window.__rrDeferredInstallPrompt || null);
  });

  window.addEventListener('appinstalled', () => {
    syncGlobalPrompt(null);
  });
}

function readIsDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

export function detectInAppBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const hasTelegramWebApp = Boolean(
    (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData
  );
  return (
    hasTelegramWebApp ||
    /telegram|fban|fbav|instagram|whatsapp|viber|line\/|micromessenger|wv\)/.test(ua)
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () =>
      sharedDeferredPrompt ||
      (typeof window !== 'undefined' ? window.__rrDeferredInstallPrompt || null : null)
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isRelatedAppInstalled, setIsRelatedAppInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [isDismissed, setIsDismissed] = useState<boolean>(readIsDismissed);

  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
        document.referrer.startsWith('android-app://');
      setIsInstalled(standalone);
    };

    checkStandalone();

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const androidDevice = /android/.test(ua);
    const mobileDevice = androidDevice || iosDevice || /mobile/.test(ua) || window.innerWidth < 1024;
    setIsIOS(iosDevice);
    setIsAndroid(androidDevice);
    setIsMobile(mobileDevice);
    setIsInAppBrowser(detectInAppBrowser());

    // Pick up early global prompt if fired prior to hook mount
    if (window.__rrDeferredInstallPrompt && !sharedDeferredPrompt) {
      sharedDeferredPrompt = window.__rrDeferredInstallPrompt;
    }
    setDeferredPrompt(sharedDeferredPrompt || window.__rrDeferredInstallPrompt || null);

    // Check if Android already has WebAPK installed even when viewing in regular browser tab
    if (typeof navigator.getInstalledRelatedApps === 'function') {
      navigator
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            setIsRelatedAppInstalled(true);
          }
        })
        .catch(() => {});
    }

    const onPromptChange = (ev: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(ev);
    };
    promptListeners.add(onPromptChange);

    const onAppInstalled = () => {
      setIsInstalled(true);
      setIsRelatedAppInstalled(true);
      syncGlobalPrompt(null);
    };

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = () => checkStandalone();

    window.addEventListener('appinstalled', onAppInstalled);
    mediaQuery.addEventListener?.('change', onDisplayModeChange);

    return () => {
      promptListeners.delete(onPromptChange);
      window.removeEventListener('appinstalled', onAppInstalled);
      mediaQuery.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const dismissFor14Days = useCallback(() => {
    try {
      const until = Date.now() + SNOOZE_MS;
      localStorage.setItem(DISMISS_STORAGE_KEY, String(until));
      setIsDismissed(true);
    } catch {
      setIsDismissed(true);
    }
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent =
      deferredPrompt ||
      sharedDeferredPrompt ||
      (typeof window !== 'undefined' ? window.__rrDeferredInstallPrompt || null : null);
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setIsRelatedAppInstalled(true);
        syncGlobalPrompt(null);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt || sharedDeferredPrompt || (typeof window !== 'undefined' && window.__rrDeferredInstallPrompt)),
    isInstalled,
    isRelatedAppInstalled,
    isIOS,
    isAndroid,
    isMobile,
    isInAppBrowser,
    isDismissed,
    dismissFor14Days,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
