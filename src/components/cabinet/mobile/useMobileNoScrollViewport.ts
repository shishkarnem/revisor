import { useEffect, useState } from 'react';

const LOCK_EVENT = 'cabinet-mobile-viewport-lock-change';
let activeLockCount = 0;

function notifyLockChange() {
  if (typeof window === 'undefined') return;
  const locked = activeLockCount > 0;
  document.documentElement.dataset.mobileNoScroll = locked ? 'true' : 'false';
  window.dispatchEvent(new CustomEvent(LOCK_EVENT, { detail: { locked } }));
}

/**
 * Locks page-level vertical scrolling on mobile/tablet (< 1024px) while a
 * centered 3D carousel or interactive planet stage is mounted.
 * Safely reference-counted when nested overlays mount/unmount.
 */
export function useMobileNoScrollViewport(enabled: boolean = true): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    activeLockCount += 1;
    notifyLockChange();

    const applyBodyLock = () => {
      const isMobileOrTablet = window.innerWidth < 1024;
      if (isMobileOrTablet && activeLockCount > 0) {
        document.documentElement.style.overflow = 'hidden';
        document.documentElement.style.overscrollBehavior = 'none';
        document.body.style.overflow = 'hidden';
        document.body.style.overscrollBehavior = 'none';
      } else {
        document.documentElement.style.overflow = '';
        document.documentElement.style.overscrollBehavior = '';
        document.body.style.overflow = '';
        document.body.style.overscrollBehavior = '';
      }
    };

    applyBodyLock();
    window.addEventListener('resize', applyBodyLock);

    return () => {
      window.removeEventListener('resize', applyBodyLock);
      activeLockCount = Math.max(0, activeLockCount - 1);
      notifyLockChange();
      if (activeLockCount === 0) {
        document.documentElement.style.overflow = '';
        document.documentElement.style.overscrollBehavior = '';
        document.body.style.overflow = '';
        document.body.style.overscrollBehavior = '';
      }
    };
  }, [enabled]);
}

/**
 * Subscribe in CabinetPage so #cabinet-root switches to locked 100dvh flex container
 * on mobile when a carousel/planet screen is active.
 */
export function useIsMobileViewportLocked(): boolean {
  const [locked, setLocked] = useState<boolean>(() => activeLockCount > 0);

  useEffect(() => {
    const sync = () => setLocked(activeLockCount > 0);
    sync();
    window.addEventListener(LOCK_EVENT, sync);
    return () => window.removeEventListener(LOCK_EVENT, sync);
  }, []);

  return locked;
}

/**
 * Prevents carousel swipe/wheel gestures from firing while the user is typing
 * or interacting with form controls inside a carousel plate or mobile keyboard.
 */
export function isEditableElementFocused(target?: EventTarget | null): boolean {
  if (typeof document === 'undefined') return false;
  const active = (document.activeElement as HTMLElement | null) || null;
  const candidate = (target as HTMLElement | null) || active;
  const checkEl = (el: HTMLElement | null) => {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return false;
  };
  return checkEl(active) || checkEl(candidate);
}

/**
 * Tactile feedback helper (ignored gracefully on desktop / unsupported browsers).
 */
export function triggerHapticFeedback(durationMs: number = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Ignore vibration errors in restricted iframes
  }
}
