import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { RootErrorBoundary } from './components/common/RootErrorBoundary';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    let hasReloadedForUpdate = false;

    const purgeLegacyCaches = async () => {
      if (!('caches' in window)) return;
      try {
        const keys = await caches.keys();
        const staleKeys = keys.filter(
          (k) =>
            !k.startsWith('workbox-precache') &&
            k !== 'google-fonts-cache' &&
            k !== 'gstatic-fonts-cache'
        );
        await Promise.all(staleKeys.map((k) => caches.delete(k)));
      } catch {
        // Ignore CacheStorage access restrictions
      }
    };

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateSW(true).catch(() => {});
      },
      onRegisteredSW(_swUrl, registration) {
        purgeLegacyCaches();
        if (!registration) return;
        const triggerUpdate = () => {
          registration.update().catch(() => {});
        };
        window.setInterval(triggerUpdate, 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            triggerUpdate();
          }
        });
      },
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hasReloadedForUpdate) return;
      hasReloadedForUpdate = true;
      window.location.reload();
    });
  } else {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
);
