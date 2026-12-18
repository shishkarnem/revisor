import crypto from 'crypto';
import { getPrimaryDb, type PgDbAdapter } from '../../db/initDb';

const MEMORY_LOCK_CACHE = new Map<string, number>();
const MAX_MEMORY_CACHE_SIZE = 2500;
let dedupTableReady = false;
let dedupTablePromise: Promise<void> | null = null;

export async function resolveAuthoritativeLockDb(db: PgDbAdapter): Promise<PgDbAdapter> {
  if (db?.targetRole === 'primary') return db;
  try {
    const primary = getPrimaryDb();
    if (await primary.ping(1800)) {
      return primary;
    }
  } catch {
    // Fallback to active DB adapter if primary proxy is unreachable
  }
  return db;
}

export async function ensureNotificationDedupTable(db: PgDbAdapter): Promise<void> {
  if (dedupTableReady) return;
  if (dedupTablePromise) return dedupTablePromise;

  dedupTablePromise = (async () => {
    try {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS notification_dedup_locks (
          dedup_key TEXT PRIMARY KEY,
          kind TEXT,
          target TEXT,
          lock_token TEXT,
          expires_at_ms BIGINT NOT NULL DEFAULT 0,
          hits INTEGER DEFAULT 1,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await db.exec(`ALTER TABLE notification_dedup_locks ADD COLUMN IF NOT EXISTS lock_token TEXT`).catch(() => {});
      await db.exec(`ALTER TABLE notification_dedup_locks ADD COLUMN IF NOT EXISTS hits INTEGER DEFAULT 1`).catch(() => {});
      dedupTableReady = true;
    } catch {
      dedupTablePromise = null;
    }
  })();

  return dedupTablePromise;
}

function recordMemoryLock(key: string, expiresAtMs: number): void {
  if (MEMORY_LOCK_CACHE.size >= MAX_MEMORY_CACHE_SIZE) {
    const oldest = MEMORY_LOCK_CACHE.keys().next().value;
    if (oldest) MEMORY_LOCK_CACHE.delete(oldest);
  }
  MEMORY_LOCK_CACHE.set(key, expiresAtMs);
}

export function buildDedupHash(input: string): string {
  return crypto.createHash('sha1').update(String(input || '')).digest('hex').slice(0, 20);
}

export function normalizeTextForDedup(rawText: string): string {
  return String(rawText || '')
    .replace(/Время отправки:\s*\d{1,2}:\d{2}(?::\d{2})?/gi, 'Время отправки:')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function claimHourlyDedupSlot(
  db: PgDbAdapter,
  dedupKey: string,
  options?: {
    kind?: string;
    target?: string;
    ttlSeconds?: number;
  }
): Promise<{ allowed: boolean; token: string | null }> {
  const cleanKey = String(dedupKey || '').trim().slice(0, 240);
  if (!cleanKey) return { allowed: true, token: null };

  const ttlSeconds = Math.max(5, Math.round(options?.ttlSeconds ?? 3600));
  const nowMs = Date.now();
  const expiresAtMs = nowMs + ttlSeconds * 1000;
  const memKey = `slot:${cleanKey}`;

  const memExp = MEMORY_LOCK_CACHE.get(memKey);
  if (memExp && memExp > nowMs) {
    return { allowed: false, token: null };
  }

  const token = `${expiresAtMs}:${crypto.randomBytes(6).toString('hex')}`;
  recordMemoryLock(memKey, expiresAtMs);

  try {
    const lockDb = await resolveAuthoritativeLockDb(db);
    await ensureNotificationDedupTable(lockDb);

    const res = await lockDb.queryDirect(
      `INSERT INTO notification_dedup_locks (dedup_key, kind, target, lock_token, expires_at_ms, hits, updated_at)
       VALUES ($1, $2, $3, $4, $5, 1, CURRENT_TIMESTAMP)
       ON CONFLICT (dedup_key) DO UPDATE SET
         kind = CASE WHEN notification_dedup_locks.expires_at_ms > $6 THEN notification_dedup_locks.kind ELSE EXCLUDED.kind END,
         target = CASE WHEN notification_dedup_locks.expires_at_ms > $6 THEN notification_dedup_locks.target ELSE EXCLUDED.target END,
         lock_token = CASE WHEN notification_dedup_locks.expires_at_ms > $6 THEN notification_dedup_locks.lock_token ELSE EXCLUDED.lock_token END,
         expires_at_ms = CASE WHEN notification_dedup_locks.expires_at_ms > $6 THEN notification_dedup_locks.expires_at_ms ELSE EXCLUDED.expires_at_ms END,
         hits = CASE WHEN notification_dedup_locks.expires_at_ms > $6 THEN COALESCE(notification_dedup_locks.hits, 1) + 1 ELSE 1 END,
         updated_at = CURRENT_TIMESTAMP
       RETURNING lock_token, expires_at_ms`,
      [cleanKey, options?.kind || 'generic', options?.target || '', token, expiresAtMs, nowMs],
      false
    );

    const returnedToken = res?.rows?.[0]?.lock_token;
    const returnedExp = Number(res?.rows?.[0]?.expires_at_ms || expiresAtMs);
    if (returnedToken) {
      if (returnedToken !== token) {
        recordMemoryLock(memKey, returnedExp > nowMs ? returnedExp : nowMs + 60_000);
        return { allowed: false, token: null };
      }
      return { allowed: true, token };
    }

    const row = await lockDb
      .get(`SELECT lock_token, expires_at_ms FROM notification_dedup_locks WHERE dedup_key = ? LIMIT 1`, [cleanKey])
      .catch(() => null);
    if (row?.lock_token && row.lock_token !== token) {
      recordMemoryLock(memKey, Number(row.expires_at_ms || nowMs + 60_000));
      return { allowed: false, token: null };
    }
    return { allowed: true, token };
  } catch {
    // Keep in-memory lock active even if DB proxy temporarily fails
    return { allowed: true, token };
  }
}

export async function releaseDedupSlot(
  db: PgDbAdapter,
  dedupKey: string,
  token: string | null
): Promise<void> {
  const cleanKey = String(dedupKey || '').trim().slice(0, 240);
  if (!cleanKey || !token) return;
  MEMORY_LOCK_CACHE.delete(`slot:${cleanKey}`);
  try {
    const lockDb = await resolveAuthoritativeLockDb(db);
    await lockDb.run(
      `UPDATE notification_dedup_locks SET expires_at_ms = 0, updated_at = CURRENT_TIMESTAMP WHERE dedup_key = ? AND lock_token = ?`,
      [cleanKey, token]
    );
  } catch {
    // Ignore cleanup errors
  }
}

export async function acquireDistributedCronLock(
  db: PgDbAdapter,
  jobKey: string,
  ttlSeconds = 300
): Promise<string | null> {
  const res = await claimHourlyDedupSlot(db, `cron_exec:${jobKey}`, {
    kind: 'cron',
    target: jobKey,
    ttlSeconds,
  });
  return res.allowed ? res.token : null;
}

export async function releaseDistributedCronLock(
  db: PgDbAdapter,
  jobKey: string,
  token: string | null
): Promise<void> {
  await releaseDedupSlot(db, `cron_exec:${jobKey}`, token);
}

export async function insertInAppNotificationOnce(
  db: PgDbAdapter,
  params: {
    id: string;
    userId: string;
    title: string;
    message: string;
    type?: string;
    actionUrl?: string | null;
    reportId?: string | null;
    dedupKey?: string;
    ttlSeconds?: number;
  }
): Promise<{ inserted: boolean }> {
  const uid = String(params.userId || '').trim();
  if (!uid) return { inserted: false };

  const ttlSeconds = Math.max(60, Math.round(params.ttlSeconds ?? 3600));
  const rawDedup =
    params.dedupKey ||
    `inapp:${uid}:${String(params.type || 'SYSTEM')}:${buildDedupHash(`${params.title}|${params.message}|${params.reportId || ''}`)}`;

  const claim = await claimHourlyDedupSlot(db, rawDedup, {
    kind: 'inapp',
    target: uid,
    ttlSeconds,
  });
  if (!claim.allowed) {
    return { inserted: false };
  }

  const nowIso = new Date().toISOString();
  try {
    await db.run(
      `INSERT INTO notifications (id, user_id, "userId", title, message, type, is_read, "isRead", timestamp, created_at, "actionUrl", "reportId")
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`,
      [
        params.id,
        uid,
        uid,
        params.title,
        params.message,
        params.type || 'SYSTEM',
        nowIso,
        nowIso,
        params.actionUrl || null,
        params.reportId || null,
      ]
    );
    return { inserted: true };
  } catch (err) {
    // Fallback column casing if schema differs slightly
    try {
      await db.run(
        `INSERT INTO notifications (id, userId, title, message, type, isRead, timestamp, actionUrl, reportId)
         VALUES (?, ?, ?, ?, ?, 0, CURRENT_TIMESTAMP, ?, ?)`,
        [
          params.id,
          uid,
          params.title,
          params.message,
          params.type || 'SYSTEM',
          params.actionUrl || null,
          params.reportId || null,
        ]
      );
      return { inserted: true };
    } catch {
      await releaseDedupSlot(db, rawDedup, claim.token);
      return { inserted: false };
    }
  }
}
