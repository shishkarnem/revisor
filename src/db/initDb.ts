import crypto from 'crypto';

export const generateId = (prefix: string = 'id') => `${prefix}_${crypto.randomBytes(8).toString('hex')}`;

const PRIMARY_PROXY_URL = process.env.DB_PRIMARY_PROXY_URL || 'https://db.pro-talk.ru/api/proxy/query';
const PRIMARY_USER_ID = process.env.DB_PRIMARY_USER_ID || 'recTWyxN1GrSPlSxc';
const PRIMARY_DATABASE = process.env.DB_PRIMARY_DATABASE || 'raport';

const MIRROR_PROXY_URL = process.env.DB_MIRROR_PROXY_URL || 'https://db2.pro-talk.ru/api/proxy/query';
const MIRROR_USER_ID =
  process.env.DB_MIRROR_USER_ID ||
  'eyJydWlkIjoicmVjVFd5eE4xR3JTUGxTeGMiLCJlbWFpbCI6InJlbnRyb3BleHBlcnRAZ21haWwuY29tIn0';
const MIRROR_DATABASE = process.env.DB_MIRROR_DATABASE || 'revozor2';

export type DbTargetRole = 'primary' | 'mirror';

export function isGoogleAiStudioRuntime(): boolean {
  const appUrl = String(process.env.APP_URL || '').toLowerCase();
  const allowedHosts = String(process.env.NG_ALLOWED_HOSTS || '').toLowerCase();
  if (appUrl.includes('ii-rr.ru') || appUrl.includes('ii-rr.online')) {
    return false;
  }
  return Boolean(
    process.env.APPLET_ID ||
      process.env.GOOGLE_RUNTIME ||
      process.env.K_SERVICE ||
      process.env.CLOUD_RUN_TIMEOUT_SECONDS ||
      appUrl.includes('.run.app') ||
      allowedHosts.includes('.run.app')
  );
}

export function resolveDbTarget(): DbTargetRole {
  const explicit = String(process.env.DB_TARGET || '').trim().toLowerCase();
  if (!explicit || explicit === 'auto') {
    return isGoogleAiStudioRuntime() ? 'mirror' : 'primary';
  }
  if (explicit === 'primary' || explicit === 'raport' || explicit === 'db') return 'primary';
  if (explicit === 'mirror' || explicit === 'revozor2' || explicit === 'db2') return 'mirror';
  return isGoogleAiStudioRuntime() ? 'mirror' : 'primary';
}

type DdlHookFn = (adapter: PgDbAdapter, sql: string) => void;

export class PgDbAdapter {
  private proxyUrl: string;
  private userId: string;
  public readonly database: string;
  public readonly targetRole: DbTargetRole;
  private static ddlHook: DdlHookFn | null = null;

  constructor(
    proxyUrl: string = PRIMARY_PROXY_URL,
    userId: string = PRIMARY_USER_ID,
    database: string = PRIMARY_DATABASE,
    targetRole: DbTargetRole = 'primary'
  ) {
    this.proxyUrl = proxyUrl;
    this.userId = userId;
    this.database = database;
    this.targetRole = targetRole;
  }

  public static setDdlHook(hook: DdlHookFn | null): void {
    PgDbAdapter.ddlHook = hook;
  }

  public getProxyUrl(): string {
    return this.proxyUrl;
  }

  public getUserId(): string {
    return this.userId;
  }

  private sanitizeParams(params: any[] = []): any[] {
    if (!Array.isArray(params)) return [];
    return params.map(p => {
      if (p === undefined) return null;
      if (typeof p === 'object' && p !== null && !(p instanceof Date)) {
        return JSON.stringify(p);
      }
      return p;
    });
  }

  private notifyDdlHookIfRelevant(sql: string, suppressHook = false): void {
    if (suppressHook || !PgDbAdapter.ddlHook) return;
    const trimmed = sql.trim();
    if (!/^(?:CREATE\s+(?:TABLE|UNIQUE\s+INDEX|INDEX)|ALTER\s+TABLE)\b/i.test(trimmed)) {
      return;
    }
    if (/db_mirror_(?:outbox|schema_log|state)/i.test(trimmed)) {
      return;
    }
    try {
      PgDbAdapter.ddlHook(this, trimmed);
    } catch {
      // never fail primary query on DDL hook dispatch
    }
  }

  /**
   * Transforms SQL dialect queries to PostgreSQL BD ProTalk syntax:
   * - Converts '?' placeholders to '$1, $2, $3...'
   * - Maps PRAGMA table_info("table") to information_schema.columns
   * - Maps metadata queries to PostgreSQL information_schema
   * - Converts INSERT OR IGNORE INTO to INSERT INTO ... ON CONFLICT DO NOTHING
   * - Converts INSERT OR REPLACE INTO to INSERT INTO ... ON CONFLICT (...) DO UPDATE SET ...
   * - Adds OVERRIDING SYSTEM VALUE for IDENTITY tables when 'id' is supplied
   */
  public transformSql(sql: string, originalParams: any[] = []): { sql: string; params: any[] } {
    let s = sql.trim();
    let params = [...originalParams];

    // 1. PRAGMA table_info("tableName")
    const pragmaMatch = s.match(/^PRAGMA\s+table_info\([\"']?([a-zA-Z0-9_]+)[\"']?\)/i);
    if (pragmaMatch) {
      return {
        sql: `SELECT column_name as name, data_type as type, 
                     CASE WHEN is_nullable = 'NO' THEN 1 ELSE 0 END as notnull, 
                     CASE WHEN column_name = 'id' THEN 1 ELSE 0 END as pk 
              FROM information_schema.columns 
              WHERE table_schema = 'public' AND table_name = $1 
              ORDER BY ordinal_position`,
        params: [pragmaMatch[1].toLowerCase()]
      };
    }

    // 2. PostgreSQL schema metadata normalizer
    if (/pg_tables_legacy/i.test(s)) {
      s = s.replace(/pg_tables_legacy/gi, 'information_schema.tables');
    }

    // 3. INSERT OR IGNORE INTO
    if (/INSERT\s+OR\s+IGNORE\s+INTO/i.test(s)) {
      s = s.replace(/INSERT\s+OR\s+IGNORE\s+INTO/gi, 'INSERT INTO');
      if (!/ON\s+CONFLICT/i.test(s)) {
        s += ' ON CONFLICT DO NOTHING';
      }
    }

    // 4. INSERT OR REPLACE INTO
    if (/INSERT\s+OR\s+REPLACE\s+INTO/i.test(s)) {
      s = s.replace(/INSERT\s+OR\s+REPLACE\s+INTO/gi, 'INSERT INTO');
      const colsMatch = s.match(/INSERT\s+INTO\s+([\"\w]+)\s*\(([^)]+)\)/i);
      if (colsMatch && !/ON\s+CONFLICT/i.test(s)) {
        const tbl = colsMatch[1].replace(/[\"']/g, '');
        const cols = colsMatch[2].split(',').map(c => c.trim().replace(/[\"']/g, ''));
        const pkCol = tbl === 'protalk_prompts' ? 'entity_type' : (cols.includes('id') ? 'id' : cols[0]);
        const updateCols = cols.filter(c => c !== pkCol).map(c => `"${c}" = EXCLUDED."${c}"`).join(', ');
        s += ` ON CONFLICT ("${pkCol}") DO UPDATE SET ${updateCols || `"${pkCol}" = EXCLUDED."${pkCol}"`}`;
      }
    }

    // 5. Identity tables handling for file_folders, file_storage, triggers_log, logs
    const identityMatch = s.match(/INSERT\s+INTO\s+([\"\w]+)\s*\(([^)]+)\)/i);
    if (identityMatch && !/OVERRIDING\s+SYSTEM\s+VALUE/i.test(s)) {
      const tbl = identityMatch[1].replace(/[\"']/g, '').toLowerCase();
      const cols = identityMatch[2].split(',').map(c => c.trim().replace(/[\"']/g, '').toLowerCase());
      if (['file_folders', 'file_storage', 'triggers_log', 'logs'].includes(tbl) && cols.includes('id')) {
        s = s.replace(/INSERT\s+INTO\s+([\"\w]+)\s*\(([^)]+)\)/i, `INSERT INTO $1 ($2) OVERRIDING SYSTEM VALUE`);
      }
    }

    // 6. Date & datetime function mappings for PostgreSQL BD ProTalk
    s = s.replace(/DATE\(['"]now['"]\)/gi, "TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD')");
    s = s.replace(/datetime\(['"]now['"]\s*,\s*['"]([+-]?\d+)\s+(day|days|hour|hours|minute|minutes|second|seconds)['"]\)/gi, (_, offset, unit) => {
      const num = Number(offset);
      const op = num < 0 ? '-' : '+';
      return `(CURRENT_TIMESTAMP ${op} INTERVAL '${Math.abs(num)} ${unit}')`;
    });
    s = s.replace(/datetime\(['"]now['"]\)/gi, "CURRENT_TIMESTAMP");
    s = s.replace(/datetime\(([^,]+),\s*['"]\+(\d+)\s+days['"]\)/gi, "($1 + INTERVAL '$2 days')");
    s = s.replace(/datetime\(([^,]+),\s*['"]-(\d+)\s+days['"]\)/gi, "($1 - INTERVAL '$2 days')");

    // 7. Convert ? placeholders to $1, $2, $3...
    let paramIndex = 1;
    s = s.replace(/\?/g, () => `$${paramIndex++}`);

    return { sql: s, params };
  }

  private static isTransientNetworkError(err: any): boolean {
    const msg = String(err?.message || err || '');
    const causeCode = String(err?.cause?.code || err?.code || '');
    return (
      msg.includes('fetch failed') ||
      msg.includes('aborted') ||
      msg.includes('ECONNRESET') ||
      msg.includes('ECONNREFUSED') ||
      msg.includes('ETIMEDOUT') ||
      msg.includes('EAI_AGAIN') ||
      msg.includes('ENOTFOUND') ||
      msg.includes('UND_ERR') ||
      msg.includes('HTTP 502') ||
      msg.includes('HTTP 503') ||
      msg.includes('HTTP 504') ||
      causeCode.startsWith('UND_ERR') ||
      causeCode === 'ECONNREFUSED' ||
      causeCode === 'ETIMEDOUT'
    );
  }

  private async executeQuery(
    sql: string,
    params: any[] = [],
    safeMode = false,
    suppressLog = false,
    suppressTransientNetworkLog = false
  ): Promise<any> {
    const transformed = this.transformSql(sql, this.sanitizeParams(params));
    let lastError: any = null;

    // Retry up to 3 times on transient network failures (skip redundant 10s TCP connect loops on read fallbacks)
    for (let attempt = 1; attempt <= 3; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(this.proxyUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-User-Id': this.userId
          },
          body: JSON.stringify({
            database: this.database,
            query: transformed.sql,
            params: transformed.params,
            safeMode
          }),
          signal: controller.signal
        });

        const data = await res.json();
        if (!res.ok || data.error) {
          throw new Error(data.error || `HTTP ${res.status}: ${res.statusText}`);
        }
        return data;
      } catch (err: any) {
        lastError = err;
        const causeCode = String(err?.cause?.code || err?.code || '');
        const isHardConnectBlock =
          suppressTransientNetworkLog &&
          (causeCode === 'UND_ERR_CONNECT_TIMEOUT' || causeCode === 'ECONNREFUSED' || causeCode === 'ENOTFOUND');
        if (PgDbAdapter.isTransientNetworkError(err) && !isHardConnectBlock) {
          await new Promise(r => setTimeout(r, attempt * 350));
          continue;
        }
        break;
      } finally {
        clearTimeout(timeout);
      }
    }

    const hideNetworkError = suppressTransientNetworkLog && PgDbAdapter.isTransientNetworkError(lastError);
    if (!suppressLog && !hideNetworkError) {
      console.error(`[PostgreSQL Proxy Error:${this.database}]:`, lastError?.message || lastError, 'Query:', transformed.sql.slice(0, 150), 'Params:', transformed.params);
    }
    throw lastError;
  }

  async exec(sql: string, options?: { suppressDdlHook?: boolean }): Promise<void> {
    await this.executeQuery(sql, [], false);
    this.notifyDdlHookIfRelevant(sql, Boolean(options?.suppressDdlHook));
  }

  async queryDirect(sql: string, params: any[] = [], safeMode = false): Promise<any> {
    return this.executeQueryRaw(sql, this.sanitizeParams(params), safeMode, false);
  }

  async run(sql: string, params: any[] = [], options?: { suppressDdlHook?: boolean }): Promise<{ lastID?: any; changes?: any }> {
    const cleanSql = sql.trim().replace(/;+$/, '');
    const match = cleanSql.match(/^\s*INSERT\s+(?:OR\s+(?:REPLACE|IGNORE)\s+)?INTO\s+([\"\w]+)/i);
    const tbl = match ? match[1].replace(/[\"']/g, '').toLowerCase() : '';
    const tablesWithoutId = ['system_settings', 'protalk_prompts', 'db_mirror_state', 'db_mirror_outbox'];

    const transformedBase = this.transformSql(cleanSql, params);
    const shouldAddReturning = Boolean(match && !/RETURNING/i.test(transformedBase.sql) && !tablesWithoutId.includes(tbl));
    const finalQueryToExecute = shouldAddReturning ? `${transformedBase.sql} RETURNING id` : transformedBase.sql;

    try {
      const res = await this.executeQueryRaw(finalQueryToExecute, this.sanitizeParams(transformedBase.params), false, shouldAddReturning);
      let lastID = null;
      if (res.rows && res.rows.length > 0) {
        lastID = res.rows[0].id || null;
      }
      this.notifyDdlHookIfRelevant(cleanSql, Boolean(options?.suppressDdlHook));
      return { lastID, changes: res.rowCount || (res.rows ? res.rows.length : 0) };
    } catch (err) {
      if (shouldAddReturning && !PgDbAdapter.isTransientNetworkError(err)) {
        const res = await this.executeQueryRaw(transformedBase.sql, this.sanitizeParams(transformedBase.params), false, false);
        this.notifyDdlHookIfRelevant(cleanSql, Boolean(options?.suppressDdlHook));
        return { lastID: null, changes: res.rowCount || 0 };
      }
      throw err;
    }
  }

  private async executeQueryRaw(sql: string, params: any[] = [], safeMode = false, suppressLog = false): Promise<any> {
    let lastError: any = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(this.proxyUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-User-Id': this.userId
          },
          body: JSON.stringify({
            database: this.database,
            query: sql,
            params,
            safeMode
          }),
          signal: controller.signal
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          throw new Error(data.error || `HTTP ${res.status}: ${res.statusText}`);
        }
        return data;
      } catch (err: any) {
        lastError = err;
        if (PgDbAdapter.isTransientNetworkError(err)) {
          await new Promise(r => setTimeout(r, attempt * 350));
          continue;
        }
        break;
      } finally {
        clearTimeout(timeout);
      }
    }
    if (!suppressLog) {
      console.error(`[PostgreSQL Proxy Error:${this.database}]:`, lastError?.message || lastError, 'Query:', sql.slice(0, 150), 'Params:', params);
    }
    throw lastError;
  }

  async get(sql: string, params: any[] = []): Promise<any> {
    try {
      const data = await this.executeQuery(sql, params, true, false, true);
      if (data.rows && data.rows.length > 0) {
        return data.rows[0];
      }
      return undefined;
    } catch (err: any) {
      if (!PgDbAdapter.isTransientNetworkError(err)) {
        console.warn('[PostgreSQL get fallback]:', err?.message || err);
      }
      return undefined;
    }
  }

  async all(sql: string, params: any[] = []): Promise<any[]> {
    try {
      const data = await this.executeQuery(sql, params, true, false, true);
      return data.rows || [];
    } catch (err: any) {
      if (!PgDbAdapter.isTransientNetworkError(err)) {
        console.warn('[PostgreSQL all fallback]:', err?.message || err);
      }
      return [];
    }
  }

  /**
   * Stateless connectivity probe with a short single-attempt timeout and no error logging.
   * Never mutates adapter state or blocks subsequent queries.
   */
  async ping(timeoutMs: number = 3500): Promise<boolean> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(this.proxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': this.userId
        },
        body: JSON.stringify({
          database: this.database,
          query: 'SELECT 1 as ok',
          params: [],
          safeMode: true
        }),
        signal: controller.signal
      });
      if (!res.ok) return false;
      const data = await res.json();
      return !data?.error;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }
}

let primaryDbInstance: PgDbAdapter | null = null;
let mirrorDbInstance: PgDbAdapter | null = null;
let dbTargetLogged = false;

export function getPrimaryDb(): PgDbAdapter {
  if (!primaryDbInstance) {
    primaryDbInstance = new PgDbAdapter(PRIMARY_PROXY_URL, PRIMARY_USER_ID, PRIMARY_DATABASE, 'primary');
  }
  return primaryDbInstance;
}

export function getMirrorDb(): PgDbAdapter {
  if (!mirrorDbInstance) {
    mirrorDbInstance = new PgDbAdapter(MIRROR_PROXY_URL, MIRROR_USER_ID, MIRROR_DATABASE, 'mirror');
  }
  return mirrorDbInstance;
}

export async function getDb(): Promise<PgDbAdapter> {
  const target = resolveDbTarget();
  const adapter = target === 'mirror' ? getMirrorDb() : getPrimaryDb();
  if (!dbTargetLogged) {
    dbTargetLogged = true;
    console.log(
      `✅ PostgreSQL ProTalk Adapter initialized (target: ${target}, database: ${adapter.database}, endpoint: ${adapter.getProxyUrl()}).`
    );
  }
  return adapter;
}

export function getDbEnvironmentInfo() {
  const activeTarget = resolveDbTarget();
  const primary = getPrimaryDb();
  const mirror = getMirrorDb();
  return {
    activeTarget,
    isGoogleAiStudio: isGoogleAiStudioRuntime(),
    activeDatabase: activeTarget === 'mirror' ? mirror.database : primary.database,
    activeProxyUrl: activeTarget === 'mirror' ? mirror.getProxyUrl() : primary.getProxyUrl(),
    primary: {
      database: primary.database,
      proxyUrl: primary.getProxyUrl(),
    },
    mirror: {
      database: mirror.database,
      proxyUrl: mirror.getProxyUrl(),
    },
  };
}

export async function handleCorruptionAndReset(): Promise<PgDbAdapter> {
  console.log('ℹ️ PostgreSQL is cloud-managed; resetting connection adapter.');
  primaryDbInstance = null;
  mirrorDbInstance = null;
  dbTargetLogged = false;
  return getDb();
}

export async function recalculateUserBalancesFromTransactions(userId: string): Promise<number> {
  try {
    const db = await getDb();
    const txRows = await db.all(
      "SELECT amount_rr, amount_rub FROM transactions WHERE user_id = $1 AND status = 'completed'",
      [userId]
    );

    let totalRR = 0;
    let earnedRR = 0;
    for (const tx of txRows) {
      const val = Number(tx.amount_rr) || Number(tx.amount_rub) || 0;
      totalRR += val;
      if (val > 0) earnedRR += val;
    }

    await db.run(
      `UPDATE users SET 
        payment_balance = $1, 
        "bonusesEarned" = GREATEST("bonusesEarned", $2)
       WHERE id = $3`,
      [totalRR, earnedRR, userId]
    );

    return totalRR;
  } catch (err: any) {
    console.error(`[recalculateUserBalancesFromTransactions Error for ${userId}]:`, err.message);
    return 0;
  }
}

export async function performDailyDatabaseBackup() {
  console.log('📦 Daily database backup initiated...');
  try {
    const { executeDatabaseBackup } = await import('../server/backup');
    return await executeDatabaseBackup('Регламентный ежедневный бэкап в 03:00 МСК');
  } catch (err: any) {
    console.error('Failed to run daily database backup:', err.message);
  }
}
