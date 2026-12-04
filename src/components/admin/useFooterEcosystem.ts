import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_FOOTER_LAYOUT,
  FALLBACK_FOOTER_PRODUCTS,
  FooterLayoutConfig,
  FooterProductItem,
} from './footerEcosystemTypes';

const SYNC_CHANNEL = 'ii_rr_db_sync';
const CUSTOM_UPDATE_EVENT = 'footer-ecosystem-updated';

export function broadcastFooterEcosystemUpdate() {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CUSTOM_UPDATE_EVENT));
    }
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(SYNC_CHANNEL);
      bc.postMessage({ table: 'footer_ecosystem_products', ts: Date.now() });
      bc.close();
    }
  } catch {
    // Ignore broadcast failures
  }
}

export function useFooterEcosystem(options?: { includeInactive?: boolean }) {
  const includeInactive = Boolean(options?.includeInactive);
  const [products, setProducts] = useState<FooterProductItem[]>(FALLBACK_FOOTER_PRODUCTS);
  const [layout, setLayout] = useState<FooterLayoutConfig>(DEFAULT_FOOTER_LAYOUT);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const endpoint = includeInactive
    ? '/api/system-admin/footer-ecosystem'
    : '/api/system/footer-ecosystem';

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${endpoint}?t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.success) {
        if (Array.isArray(data.products)) {
          setProducts(data.products);
        }
        if (data.layout) {
          setLayout(data.layout);
        }
        setError(null);
      } else if (data?.error) {
        setError(data.error);
      }
    } catch (err: any) {
      setError(err?.message || 'Ошибка загрузки настроек подвала');
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    void refresh();

    const handleLocalUpdate = () => {
      void refresh();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };

    window.addEventListener(CUSTOM_UPDATE_EVENT, handleLocalUpdate);
    document.addEventListener('visibilitychange', handleVisibility);

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(SYNC_CHANNEL);
        bc.onmessage = (evt: MessageEvent) => {
          const table = evt.data?.table;
          if (
            table === 'footer_ecosystem_products' ||
            table === 'system_settings' ||
            table === 'all'
          ) {
            void refresh();
          }
        };
      }
    } catch {
      // Ignore BroadcastChannel errors
    }

    let sse: EventSource | null = null;
    let sseErrors = 0;
    try {
      if (includeInactive && typeof EventSource !== 'undefined') {
        sse = new EventSource('/api/admin/events');
        const handleSseDbChange = (evt: MessageEvent) => {
          sseErrors = 0;
          try {
            const payload = JSON.parse(evt.data || '{}');
            if (
              payload?.table === 'footer_ecosystem_products' ||
              payload?.table === 'system_settings' ||
              payload?.table === 'all'
            ) {
              void refresh();
            }
          } catch {
            // Ignore malformed SSE event
          }
        };
        sse.addEventListener('db-change', handleSseDbChange);
        sse.addEventListener('db_change', handleSseDbChange);
        sse.onerror = () => {
          sseErrors += 1;
          if (!sse || sse.readyState === EventSource.CLOSED || sseErrors >= 2) {
            sse?.close();
            sse = null;
          }
        };
      }
    } catch {
      // Ignore SSE errors
    }

    return () => {
      window.removeEventListener(CUSTOM_UPDATE_EVENT, handleLocalUpdate);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (bc) bc.close();
      if (sse) sse.close();
    };
  }, [refresh, includeInactive]);

  return {
    products,
    layout,
    loading,
    error,
    refresh,
    setProducts,
    setLayout,
  };
}
