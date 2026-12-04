import { useState, useEffect, useCallback } from 'react';
import {
  checkAllDevicePermissions,
  requestAllDevicePermissions,
  unlockAudioAndSpeakers,
  type DevicePermissionsSnapshot,
} from '../../../utils/pwa/devicePermissions';
import { usePWAInstall } from '../usePWAInstall';

let sharedSnapshot: DevicePermissionsSnapshot | null = null;
const snapshotListeners = new Set<(snap: DevicePermissionsSnapshot) => void>();

function publishSnapshot(snap: DevicePermissionsSnapshot) {
  sharedSnapshot = snap;
  snapshotListeners.forEach((cb) => cb(snap));
}

export function useDevicePermissions(userId?: string | null) {
  const {
    isInstallable,
    isInstalled,
    isRelatedAppInstalled,
    isIOS,
    isAndroid,
    isMobile,
    isInAppBrowser,
    install,
  } = usePWAInstall();

  const [snapshot, setSnapshot] = useState<DevicePermissionsSnapshot | null>(sharedSnapshot);
  const [isChecking, setIsChecking] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');

  const refresh = useCallback(async (): Promise<DevicePermissionsSnapshot> => {
    setIsChecking(true);
    try {
      const next = await checkAllDevicePermissions();
      publishSnapshot(next);
      return next;
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    const onSub = (snap: DevicePermissionsSnapshot) => setSnapshot(snap);
    snapshotListeners.add(onSub);

    refresh();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // Watch live browser permission state changes where Permissions API supports onchange
    const cleanups: Array<() => void> = [];
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      (['notifications', 'microphone', 'camera', 'geolocation'] as const).forEach((name) => {
        navigator.permissions
          .query({ name: name as PermissionName })
          .then((status) => {
            const handler = () => {
              refresh();
            };
            status.addEventListener?.('change', handler);
            cleanups.push(() => status.removeEventListener?.('change', handler));
          })
          .catch(() => {});
      });
    }

    return () => {
      snapshotListeners.delete(onSub);
      document.removeEventListener('visibilitychange', onVisibility);
      cleanups.forEach((fn) => fn());
    };
  }, [refresh]);

  /**
   * One-click handler:
   * - Unlocks audio/speakers immediately on click.
   * - If native PWA install prompt is available & not yet installed, invokes Chrome/Edge native 1-click install FIRST
   *   (while transient user activation is valid), then requests Push + Camera + Mic + Geolocation.
   * - Otherwise immediately requests all Web permissions in 1 flow and indicates if manual Home Screen guide is needed (iOS Safari / in-app browser).
   */
  const installAndGrantAll = useCallback(
    async (opts?: { skipInstall?: boolean }): Promise<{
      snapshot: DevicePermissionsSnapshot;
      installOutcome: 'accepted' | 'dismissed' | 'already_installed' | 'unavailable';
      needsInstallGuide: boolean;
    }> => {
      setIsRequesting(true);
      setProgressLabel('Запуск настройки...');
      let installOutcome: 'accepted' | 'dismissed' | 'already_installed' | 'unavailable' =
        isInstalled || isRelatedAppInstalled ? 'already_installed' : 'unavailable';
      let needsInstallGuide = false;

      try {
        // Sync audio unlock on click gesture right away
        await unlockAudioAndSpeakers();

        if (!opts?.skipInstall && !isInstalled && !isRelatedAppInstalled) {
          if (isInstallable) {
            setProgressLabel('Установка приложения...');
            installOutcome = await install();
          } else {
            installOutcome = 'unavailable';
            needsInstallGuide = true;
          }
        }

        const effectiveStandalone = isInstalled || installOutcome === 'accepted';
        const nextSnap = await requestAllDevicePermissions({
          userId,
          isStandalone: effectiveStandalone,
          onStepChange: (lbl) => setProgressLabel(lbl),
        });
        publishSnapshot(nextSnap);

        return {
          snapshot: nextSnap,
          installOutcome,
          needsInstallGuide: !effectiveStandalone && needsInstallGuide,
        };
      } finally {
        setProgressLabel('');
        setIsRequesting(false);
      }
    },
    [install, isInstallable, isInstalled, isRelatedAppInstalled, userId]
  );

  const grantAllPermissionsOnly = useCallback(async (): Promise<DevicePermissionsSnapshot> => {
    setIsRequesting(true);
    setProgressLabel('Запрос доступов...');
    try {
      const nextSnap = await requestAllDevicePermissions({
        userId,
        isStandalone: isInstalled,
        onStepChange: (lbl) => setProgressLabel(lbl),
      });
      publishSnapshot(nextSnap);
      return nextSnap;
    } finally {
      setProgressLabel('');
      setIsRequesting(false);
    }
  }, [isInstalled, userId]);

  return {
    snapshot,
    isChecking,
    isRequesting,
    progressLabel,
    isInstallable,
    isInstalled,
    isRelatedAppInstalled,
    isIOS,
    isAndroid,
    isMobile,
    isInAppBrowser,
    refresh,
    installAndGrantAll,
    grantAllPermissionsOnly,
  };
}
