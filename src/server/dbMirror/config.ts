import crypto from 'crypto';

export const DB2_MANAGEMENT_BASE =
  process.env.DB_MIRROR_MANAGEMENT_BASE || 'https://db2.pro-talk.ru';

export const DB2_DATABASE_NAME =
  process.env.DB_MIRROR_DATABASE || 'revozor2';

export const DB2_AUTH_HEADER =
  process.env.DB_MIRROR_USER_ID ||
  'eyJydWlkIjoicmVjVFd5eE4xR3JTUGxTeGMiLCJlbWFpbCI6InJlbnRyb3BleHBlcnRAZ21haWwuY29tIn0';

export const PROD_WEBHOOK_PRIMARY_URL =
  process.env.DB_MIRROR_WEBHOOK_URL ||
  'https://ii-rr.ru/api/system-admin/db-mirror/webhook';

export const PROD_WEBHOOK_RESERVE_URL =
  'https://ii-rr.online/api/system-admin/db-mirror/webhook';

export const EXCLUDED_MIRROR_TABLES = new Set([
  'db_mirror_outbox',
  'db_mirror_schema_log',
  'db_mirror_state',
  'notification_dedup_locks',
  'triggers_log',
]);

export const IDENTITY_PK_TABLES = new Set([
  'file_folders',
  'file_storage',
  'triggers_log',
  'logs',
]);

export function isValidPgIdentifier(name: string): boolean {
  return typeof name === 'string' && /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(name);
}

export function quoteIdent(name: string): string {
  if (!isValidPgIdentifier(name)) {
    throw new Error(`Invalid PostgreSQL identifier: ${String(name)}`);
  }
  return `"${name}"`;
}

export function getMirrorSyncToken(): string {
  return String(process.env.DB_MIRROR_SYNC_TOKEN || '').trim();
}

export function verifyMirrorSyncToken(provided: unknown): boolean {
  const expected = getMirrorSyncToken();
  if (!expected) {
    // When DB_MIRROR_SYNC_TOKEN is unset, webhook only wakes a pull-sync without trusting body data
    return true;
  }
  const actual = String(provided || '').replace(/^Bearer\s+/i, '').trim();
  if (!actual) return false;
  const aBuf = Buffer.from(expected, 'utf8');
  const bBuf = Buffer.from(actual, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function db2ApiUrl(subPath: string): string {
  const clean = subPath.startsWith('/') ? subPath : `/${subPath}`;
  return `${DB2_MANAGEMENT_BASE}/api/databases/${encodeURIComponent(DB2_DATABASE_NAME)}${clean}`;
}

export async function callDb2ManagementApi<T = any>(
  subPath: string,
  options: { method?: 'GET' | 'POST' | 'DELETE'; body?: any; timeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 15000);
  try {
    const res = await fetch(db2ApiUrl(subPath), {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': DB2_AUTH_HEADER,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data,
        error: data?.error || data?.message || `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status, data };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err?.message || String(err),
    };
  } finally {
    clearTimeout(timeout);
  }
}
