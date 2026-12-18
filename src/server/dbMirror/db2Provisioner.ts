import {
  getDbEnvironmentInfo,
  getMirrorDb,
  getPrimaryDb,
  type PgDbAdapter,
} from '../../db/initDb';
import {
  callDb2ManagementApi,
  DB2_DATABASE_NAME,
  DB2_MANAGEMENT_BASE,
  getMirrorSyncToken,
  PROD_WEBHOOK_PRIMARY_URL,
  PROD_WEBHOOK_RESERVE_URL,
} from './config';
import { bootstrapCoreTablesForMirror, ensureMirrorMetaTables } from './coreBootstrap';
import { installOutboxCaptureTriggers } from './dataMirror';
import { installDdlEventTriggers, syncSchemaDirection } from './schemaMirror';

export interface Db2ProvisionResult {
  success: boolean;
  mirrorTablesBootstrapped: number;
  mirrorTriggersInstalled: number;
  primaryTriggersInstalled: number;
  edgeFunction: { ok: boolean; status: number; slug: string; error?: string };
  cronJobs: {
    webhookPrimary: { ok: boolean; status: number; error?: string };
    webhookReserve: { ok: boolean; status: number; error?: string };
    outboxCleanup: { ok: boolean; status: number; error?: string };
  };
  errors: string[];
}

const MIRROR_BRIDGE_EDGE_CODE = `export default async function handler(req, res) {
  const payload = {
    ok: true,
    service: "revozor2-mirror-bridge",
    database: "revozor2",
    method: (req && req.method) ? String(req.method).toUpperCase() : "GET",
    timestamp: new Date().toISOString(),
  };
  if (res && typeof res.json === "function") {
    return typeof res.status === "function" ? res.status(200).json(payload) : res.json(payload);
  }
  return payload;
}`;

async function measureDbProbe(db: PgDbAdapter) {
  const t0 = Date.now();
  const reachable = await db.ping(2500);
  const latencyMs = Date.now() - t0;
  if (!reachable) {
    return {
      reachable: false,
      latencyMs,
      tablesCount: 0,
      pendingOutbox: 0,
      errorOutbox: 0,
      pendingSchemaLogs: 0,
      needsApprovalSchemaLogs: 0,
      ddlEventTriggerActive: false,
      customTriggersCount: 0,
      customFunctionsCount: 0,
      lastSyncAt: null as string | null,
      initialBulkDone: false,
    };
  }

  const [
    tablesRes,
    outboxPending,
    outboxErr,
    ddlPending,
    ddlApproval,
    syncAtRow,
    bulkRow,
    evTrgRow,
    customTrgRow,
    customFnRow,
  ] = await Promise.all([
    db.get(
      `SELECT COUNT(*) as cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    ),
    db.get(`SELECT COUNT(*) as cnt FROM db_mirror_outbox WHERE status = 'pending'`).catch(() => ({ cnt: 0 })),
    db.get(`SELECT COUNT(*) as cnt FROM db_mirror_outbox WHERE status = 'error'`).catch(() => ({ cnt: 0 })),
    db.get(`SELECT COUNT(*) as cnt FROM db_mirror_schema_log WHERE status = 'pending'`).catch(() => ({ cnt: 0 })),
    db
      .get(`SELECT COUNT(*) as cnt FROM db_mirror_schema_log WHERE status = 'needs_approval'`)
      .catch(() => ({ cnt: 0 })),
    db.get(`SELECT value FROM db_mirror_state WHERE key = 'last_sync_at'`).catch(() => null),
    db.get(`SELECT value FROM db_mirror_state WHERE key = 'initial_bulk_sync_done'`).catch(() => null),
    db
      .get(
        `SELECT COUNT(*) as cnt FROM pg_event_trigger WHERE evtname = 'trg_db_mirror_ddl_event' AND evtenabled <> 'D'`
      )
      .catch(() => ({ cnt: 0 })),
    db
      .get(
        `SELECT COUNT(*) as cnt
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND NOT t.tgisinternal AND t.tgname NOT LIKE 'trg_db_mirror_%'`
      )
      .catch(() => ({ cnt: 0 })),
    db
      .get(
        `SELECT COUNT(*) as cnt
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         JOIN pg_language l ON l.oid = p.prolang
         WHERE n.nspname = 'public' AND l.lanname IN ('plpgsql', 'sql') AND p.proname NOT LIKE 'fn_db_mirror_%'`
      )
      .catch(() => ({ cnt: 0 })),
  ]);

  return {
    reachable: true,
    latencyMs,
    tablesCount: Number(tablesRes?.cnt || 0),
    pendingOutbox: Number(outboxPending?.cnt || 0),
    errorOutbox: Number(outboxErr?.cnt || 0),
    pendingSchemaLogs: Number(ddlPending?.cnt || 0),
    needsApprovalSchemaLogs: Number(ddlApproval?.cnt || 0),
    ddlEventTriggerActive: Number(evTrgRow?.cnt || 0) > 0,
    customTriggersCount: Number(customTrgRow?.cnt || 0),
    customFunctionsCount: Number(customFnRow?.cnt || 0),
    lastSyncAt: syncAtRow?.value ? String(syncAtRow.value) : null,
    initialBulkDone: bulkRow?.value === 'true',
  };
}

export async function provisionDb2MirrorInfrastructure(): Promise<Db2ProvisionResult> {
  const errors: string[] = [];
  const mirror = getMirrorDb();
  const primary = getPrimaryDb();

  let mirrorTablesBootstrapped = 0;
  let mirrorTriggersInstalled = 0;
  let primaryTriggersInstalled = 0;

  const mirrorUp = await mirror.ping(3000);
  if (mirrorUp) {
    await ensureMirrorMetaTables(mirror);
    const boot = await bootstrapCoreTablesForMirror(mirror);
    mirrorTablesBootstrapped = boot.applied;
    errors.push(...boot.errors);

    const trgRes = await installOutboxCaptureTriggers(mirror);
    mirrorTriggersInstalled = trgRes.installed;
    errors.push(...trgRes.errors);
  } else {
    errors.push('Зеркало db2.pro-talk.ru недоступно для первичной инициализации');
  }

  const primaryUp = await primary.ping(2500);
  if (primaryUp) {
    try {
      await ensureMirrorMetaTables(primary);
      const schemaSync = await syncSchemaDirection(primary, mirror);
      errors.push(...schemaSync.errors);

      const trgPrimary = await installOutboxCaptureTriggers(primary);
      primaryTriggersInstalled = trgPrimary.installed;
      errors.push(...trgPrimary.errors);

      const evPrimary = await installDdlEventTriggers(primary);
      if (!evPrimary.ok && evPrimary.error) errors.push(`primary event trigger: ${evPrimary.error}`);
    } catch (err: any) {
      errors.push(`primary triggers: ${err?.message || err}`);
    }
  }

  if (mirrorUp) {
    const evMirror = await installDdlEventTriggers(mirror);
    if (!evMirror.ok && evMirror.error) errors.push(`mirror event trigger: ${evMirror.error}`);
  }

  const edgeRes = await callDb2ManagementApi('/functions', {
    method: 'POST',
    body: {
      name: 'Mirror Bridge',
      slug: 'mirror-bridge',
      runtime: 'edge',
      methods: ['GET', 'POST'],
      code: MIRROR_BRIDGE_EDGE_CODE,
      enabled: true,
    },
  });
  if (!edgeRes.ok) {
    errors.push(`db2 edge function: ${edgeRes.error || edgeRes.status}`);
  }

  const syncToken = getMirrorSyncToken();
  const webhookHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (syncToken) {
    webhookHeaders['X-Sync-Token'] = syncToken;
  }

  const existingCronRes = await callDb2ManagementApi<any[]>('/cron', { method: 'GET' });
  const existingCrons = Array.isArray(existingCronRes.data) ? existingCronRes.data : [];

  const upsertDb2Cron = async (payload: Record<string, any>) => {
    const found = existingCrons.find((c: any) => String(c?.name || '') === payload.name);
    const body = found?.id ? { id: found.id, ...payload } : payload;
    return callDb2ManagementApi('/cron', { method: 'POST', body });
  };

  const cronPrimaryRes = await upsertDb2Cron({
    name: 'mirror-webhook-primary',
    cronExpression: '*/2 * * * *',
    actionType: 'http',
    actionPayload: PROD_WEBHOOK_PRIMARY_URL,
    httpMethod: 'POST',
    httpHeaders: webhookHeaders,
    httpBody: JSON.stringify({ source: 'db2_cron', database: DB2_DATABASE_NAME }),
    enabled: true,
  });
  if (!cronPrimaryRes.ok) {
    errors.push(`db2 cron primary: ${cronPrimaryRes.error || cronPrimaryRes.status}`);
  }

  const cronReserveRes = await upsertDb2Cron({
    name: 'mirror-webhook-reserve',
    cronExpression: '*/5 * * * *',
    actionType: 'http',
    actionPayload: PROD_WEBHOOK_RESERVE_URL,
    httpMethod: 'POST',
    httpHeaders: webhookHeaders,
    httpBody: JSON.stringify({ source: 'db2_cron_reserve', database: DB2_DATABASE_NAME }),
    enabled: true,
  });
  if (!cronReserveRes.ok) {
    errors.push(`db2 cron reserve: ${cronReserveRes.error || cronReserveRes.status}`);
  }

  const cronCleanupRes = await upsertDb2Cron({
    name: 'mirror-outbox-cleanup',
    cronExpression: '0 4 * * *',
    actionType: 'sql',
    actionPayload:
      "DELETE FROM db_mirror_outbox WHERE status IN ('synced', 'skipped') AND created_at < NOW() - INTERVAL '14 days';",
    enabled: true,
  });
  if (!cronCleanupRes.ok) {
    errors.push(`db2 cron cleanup: ${cronCleanupRes.error || cronCleanupRes.status}`);
  }

  return {
    success: errors.length === 0,
    mirrorTablesBootstrapped,
    mirrorTriggersInstalled,
    primaryTriggersInstalled,
    edgeFunction: {
      ok: edgeRes.ok,
      status: edgeRes.status,
      slug: 'mirror-bridge',
      error: edgeRes.error,
    },
    cronJobs: {
      webhookPrimary: { ok: cronPrimaryRes.ok, status: cronPrimaryRes.status, error: cronPrimaryRes.error },
      webhookReserve: { ok: cronReserveRes.ok, status: cronReserveRes.status, error: cronReserveRes.error },
      outboxCleanup: { ok: cronCleanupRes.ok, status: cronCleanupRes.status, error: cronCleanupRes.error },
    },
    errors,
  };
}

export async function getDbMirrorFullStatus() {
  const envInfo = getDbEnvironmentInfo();
  const primary = getPrimaryDb();
  const mirror = getMirrorDb();

  const [primaryStats, mirrorStats, triggersApi, cronApi, fnApi] = await Promise.all([
    measureDbProbe(primary),
    measureDbProbe(mirror),
    callDb2ManagementApi<any[]>('/triggers', { method: 'GET', timeoutMs: 8000 }),
    callDb2ManagementApi<any[]>('/cron', { method: 'GET', timeoutMs: 8000 }),
    callDb2ManagementApi<any[]>('/functions', { method: 'GET', timeoutMs: 8000 }),
  ]);

  let sqlMirrorTriggersCount = 0;
  if (mirrorStats.reachable) {
    const trgRow = await mirror
      .get(
        `SELECT COUNT(DISTINCT trigger_name) as cnt
         FROM information_schema.triggers
         WHERE trigger_schema = 'public' AND trigger_name LIKE 'trg_db_mirror_%'`
      )
      .catch(() => ({ cnt: 0 }));
    sqlMirrorTriggersCount = Number(trgRow?.cnt || 0);
  }

  let sqlPrimaryTriggersCount = 0;
  if (primaryStats.reachable) {
    const trgRow = await primary
      .get(
        `SELECT COUNT(DISTINCT trigger_name) as cnt
         FROM information_schema.triggers
         WHERE trigger_schema = 'public' AND trigger_name LIKE 'trg_db_mirror_%'`
      )
      .catch(() => ({ cnt: 0 }));
    sqlPrimaryTriggersCount = Number(trgRow?.cnt || 0);
  }

  let tableComparison: Array<{ table: string; primaryRows: number | null; mirrorRows: number | null }> = [];
  const fetchExactTableCounts = async (db: PgDbAdapter): Promise<Map<string, number>> => {
    const map = new Map<string, number>();
    const rows = await db
      .all(
        `SELECT table_name,
                (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS row_count
         FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         ORDER BY table_name`
      )
      .catch(() => []);
    for (const r of rows || []) {
      const t = String(r.table_name || '');
      if (t) map.set(t, Number(r.row_count || 0));
    }
    return map;
  };

  if (mirrorStats.reachable) {
    try {
      const [mCounts, pCounts] = await Promise.all([
        fetchExactTableCounts(mirror),
        primaryStats.reachable ? fetchExactTableCounts(primary) : Promise.resolve(new Map<string, number>()),
      ]);
      const allTableNames = Array.from(new Set([...mCounts.keys(), ...pCounts.keys()])).sort();
      tableComparison = allTableNames.map((t) => ({
        table: t,
        primaryRows: primaryStats.reachable && pCounts.has(t) ? (pCounts.get(t) ?? null) : null,
        mirrorRows: mCounts.has(t) ? (mCounts.get(t) ?? null) : null,
      }));
    } catch {
      tableComparison = [];
    }
  }

  return {
    success: true,
    environment: envInfo,
    primary: primaryStats,
    mirror: mirrorStats,
    triggers: {
      mirrorSqlTriggersCount: sqlMirrorTriggersCount,
      primarySqlTriggersCount: sqlPrimaryTriggersCount,
      db2ApiTriggersCount: Array.isArray(triggersApi.data) ? triggersApi.data.length : 0,
    },
    db2Management: {
      baseUrl: DB2_MANAGEMENT_BASE,
      database: DB2_DATABASE_NAME,
      cronJobs: Array.isArray(cronApi.data) ? cronApi.data : [],
      edgeFunctions: Array.isArray(fnApi.data) ? fnApi.data : [],
    },
    tableComparison,
  };
}
