import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { RootErrorBoundary } from './components/common/RootErrorBoundary';
import './index.css';

declare global {
  interface Window {
    __rrAppMounted?: boolean;
  }
}

try {
  if (typeof window !== 'undefined' && window.location.search.includes('_r=')) {
    const url = new URL(window.location.href);
    url.searchParams.delete('_r');
    const cleanSearch = url.searchParams.toString();
    window.history.replaceState(
      window.history.state,
      '',
      url.pathname + (cleanSearch ? `?${cleanSearch}` : '') + url.hash
    );
  }
} catch {}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    try {
      const last = Number(sessionStorage.getItem('rr_preload_recover_ts') || 0);
      if (Date.now() - last < 15000) return;
      sessionStorage.setItem('rr_preload_recover_ts', String(Date.now()));
    } catch {}
    window.location.reload();
  });
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    let hasReloadedForUpdate = false;
    const hadControllerOnBoot = Boolean(navigator.serviceWorker.controller);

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
      if (!hadControllerOnBoot || hasReloadedForUpdate) return;
      try {
        const lastSwReload = Number(sessionStorage.getItem('rr_sw_reload_ts') || 0);
        if (Date.now() - lastSwReload < 10000) return;
        sessionStorage.setItem('rr_sw_reload_ts', String(Date.now()));
      } catch {}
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

window.__rrAppMounted = true;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
);
