import { getMirrorDb, getPrimaryDb, PgDbAdapter } from '../../db/initDb';
import { EXCLUDED_MIRROR_TABLES, IDENTITY_PK_TABLES, quoteIdent } from './config';
import { bootstrapCoreTablesForMirror, ensureMirrorMetaTables } from './coreBootstrap';
import {
  applyPendingSchemaLogs,
  inspectDatabaseSchema,
  mapPgCastSuffix,
  syncSchemaDirection,
  type TableSchemaInfo,
} from './schemaMirror';

export interface MirrorSyncCycleResult {
  success: boolean;
  skipped?: boolean;
  reason?: string;
  primaryReachable: boolean;
  mirrorReachable: boolean;
  startedAt: string;
  finishedAt: string;
  schemaSync?: {
    primaryToMirror: {
      createdTables: number;
      addedColumns: number;
      alteredColumns: number;
      syncedIndexes: number;
      syncedFunctions: number;
      syncedTriggers: number;
    };
    mirrorToPrimary: {
      createdTables: number;
      addedColumns: number;
      alteredColumns: number;
      syncedIndexes: number;
      syncedFunctions: number;
      syncedTriggers: number;
    };
    ddlLogsMirrorToPrimary: number;
    ddlLogsPrimaryToMirror: number;
  };
  outboxSync?: {
    mirrorToPrimary: { synced: number; skipped: number; errors: number };
    primaryToMirror: { synced: number; skipped: number; errors: number };
  };
  bulkSync?: {
    primaryToMirrorRows: number;
    mirrorToPrimaryRows: number;
  };
  errors: string[];
}

let activeSyncPromise: Promise<MirrorSyncCycleResult> | null = null;
let lastWebhookWakeAt = 0;
let lastOutboxPruneAt = 0;

export function parseRowTimestampMs(raw: any): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  const str = String(raw).trim();
  if (/^\d{10,13}$/.test(str)) {
    const n = Number(str);
    return n > 1e12 ? n : n * 1000;
  }
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function extractRowTimestampMs(row: Record<string, any> | null | undefined): number {
  if (!row || typeof row !== 'object') return 0;
  const candidates = [
    row.updated_at,
    row.updatedAt,
    row.updatedat,
    row.rewritten_at,
    row.created_at,
    row.createdAt,
    row.createdat,
    row.timestamp,
  ];
  for (const c of candidates) {
    const ts = parseRowTimestampMs(c);
    if (ts > 0) return ts;
  }
  return 0;
}

function normalizeParamForColumn(val: any, colType: string, udtName: string): any {
  if (val === undefined || val === null) return null;
  const dt = colType.toLowerCase();
  const udt = udtName.toLowerCase();
  if (typeof val === 'string' && val.trim() === '') {
    if (dt === 'text' || dt === 'character varying' || udt === 'text' || udt === 'varchar') {
      return '';
    }
    return null;
  }
  if (udt === 'bool' || dt === 'boolean') {
    if (typeof val === 'boolean') return val;
    if (val === 1 || val === '1' || String(val).toLowerCase() === 'true' || val === 't') return true;
    if (val === 0 || val === '0' || String(val).toLowerCase() === 'false' || val === 'f') return false;
    return Boolean(val);
  }
  if (dt.includes('timestamp') || udt.includes('timestamp')) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      const ms = val > 1e12 ? val : val * 1000;
      return new Date(ms).toISOString();
    }
    const str = String(val).trim();
    if (/^\d{10,13}$/.test(str)) {
      const n = Number(str);
      return new Date(n > 1e12 ? n : n * 1000).toISOString();
    }
    return str;
  }
  if (udt === 'int8' || dt === 'bigint' || udt === 'int4' || dt === 'integer') {
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Math.trunc(val);
    }
    const str = String(val).trim();
    if (/^-?\d+$/.test(str)) {
      return Number(str);
    }
    const parsedMs = Date.parse(str);
    if (Number.isFinite(parsedMs)) {
      return udt === 'int4' || dt === 'integer' ? Math.floor(parsedMs / 1000) : parsedMs;
    }
    return null;
  }
  if (udt === 'jsonb' || udt === 'json' || dt === 'jsonb' || dt === 'json') {
    return typeof val === 'string' ? val : JSON.stringify(val);
  }
  if (typeof val === 'object' && !(val instanceof Date)) {
    return JSON.stringify(val);
  }
  return val;
}

const upgradedCaptureFnForDb = new Set<string>();

export async function installOutboxCaptureTriggers(
  db: PgDbAdapter,
  options?: { onlyMissing?: boolean }
): Promise<{ installed: number; errors: string[] }> {
  await ensureMirrorMetaTables(db);

  const onlyMissing = Boolean(options?.onlyMissing);
  const schemaMap = await inspectDatabaseSchema(db);
  const existingTriggerTables = new Set<string>();

  if (onlyMissing) {
    const existingRows = await db
      .all(
        `SELECT DISTINCT event_object_table AS table_name
         FROM information_schema.triggers
         WHERE trigger_schema = 'public' AND trigger_name LIKE 'trg_db_mirror_%'`
      )
      .catch(() => []);
    for (const r of existingRows || []) {
      if (r?.table_name) existingTriggerTables.add(String(r.table_name));
    }
  }

  let fnReady = false;
  if (onlyMissing && upgradedCaptureFnForDb.has(db.database)) {
    const fnCheck = await db
      .get(`SELECT 1 AS ok FROM pg_proc WHERE proname = 'fn_db_mirror_capture' LIMIT 1`)
      .catch(() => null);
    fnReady = Boolean(fnCheck?.ok);
  } else if (onlyMissing) {
    const fnDefRow = await db
      .get(`SELECT pg_get_functiondef(oid) AS def FROM pg_proc WHERE proname = 'fn_db_mirror_capture' LIMIT 1`)
      .catch(() => null);
    const fnDef = String(fnDefRow?.def || '');
    if (fnDef.includes('protalk_chat_busy') && fnDef.includes('notification_dedup_locks')) {
      fnReady = true;
      upgradedCaptureFnForDb.add(db.database);
    }
  }

  if (!fnReady) {
    await db.queryDirect(
      `CREATE OR REPLACE FUNCTION fn_db_mirror_capture() RETURNS TRIGGER AS $$
      DECLARE
        v_origin TEXT;
        v_pk_cols TEXT[];
        v_row_json JSONB;
        v_pk_json JSONB := '{}'::jsonb;
        v_col TEXT;
        v_updated TEXT;
        v_setting_key TEXT;
      BEGIN
        IF current_setting('app.sync_origin', true) = 'mirror_sync' THEN
          RETURN COALESCE(NEW, OLD);
        END IF;

        IF TG_TABLE_NAME IN ('db_mirror_outbox', 'db_mirror_schema_log', 'db_mirror_state', 'notification_dedup_locks', 'triggers_log') THEN
          RETURN COALESCE(NEW, OLD);
        END IF;

        v_origin := current_database();
        v_pk_cols := string_to_array(COALESCE(NULLIF(TG_ARGV[0], ''), 'id'), ',');

        IF TG_OP = 'DELETE' THEN
          v_row_json := to_jsonb(OLD);
        ELSE
          v_row_json := to_jsonb(NEW);
        END IF;

        IF TG_TABLE_NAME = 'system_settings' THEN
          v_setting_key := COALESCE(v_row_json ->> 'key', '');
          IF v_setting_key ~ '^(rss_item_rw:|rss_ext_active:|rss_rw_cool:|rss_rw_retry_cnt:|protalk_chat_busy:|cron_exec:|mirror_|last_sync_)' THEN
            RETURN COALESCE(NEW, OLD);
          END IF;
        END IF;

        FOREACH v_col IN ARRAY v_pk_cols LOOP
          IF jsonb_exists(v_row_json, v_col) THEN
            v_pk_json := jsonb_set(v_pk_json, ARRAY[v_col], COALESCE(v_row_json -> v_col, 'null'::jsonb), true);
          END IF;
        END LOOP;

        v_updated := COALESCE(
          v_row_json ->> 'updated_at',
          v_row_json ->> 'updatedAt',
          v_row_json ->> 'updatedat',
          v_row_json ->> 'rewritten_at',
          v_row_json ->> 'created_at',
          v_row_json ->> 'createdAt',
          v_row_json ->> 'timestamp',
          to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        );

        INSERT INTO db_mirror_outbox (
          origin_db, table_name, op, pk_cols_json, pk_values_json, row_json, row_updated_at, status
        ) VALUES (
          v_origin,
          TG_TABLE_NAME,
          TG_OP,
          to_json(v_pk_cols)::text,
          v_pk_json::text,
          CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE v_row_json::text END,
          v_updated,
          'pending'
        );

        RETURN COALESCE(NEW, OLD);
      END;
      $$ LANGUAGE plpgsql;`,
      [],
      false
    );
    upgradedCaptureFnForDb.add(db.database);
  }

  for (const excludedTbl of EXCLUDED_MIRROR_TABLES) {
    if (onlyMissing && !existingTriggerTables.has(excludedTbl)) continue;
    const exclTrg = quoteIdent(`trg_db_mirror_${excludedTbl}`);
    await db
      .queryDirect(`DROP TRIGGER IF EXISTS ${exclTrg} ON ${quoteIdent(excludedTbl)}`, [], false)
      .catch(() => {});
  }

  let installed = 0;
  const errors: string[] = [];

  for (const [tableName, info] of schemaMap.entries()) {
    if (EXCLUDED_MIRROR_TABLES.has(tableName) || info.primaryKeys.length === 0) continue;
    if (onlyMissing && existingTriggerTables.has(tableName)) continue;

    const pkArg = info.primaryKeys.join(',').replace(/'/g, '');
    const trgName = quoteIdent(`trg_db_mirror_${tableName}`);
    const qTable = quoteIdent(tableName);
    try {
      await db.queryDirect(
        `DROP TRIGGER IF EXISTS ${trgName} ON ${qTable};
         CREATE TRIGGER ${trgName}
         AFTER INSERT OR UPDATE OR DELETE ON ${qTable}
         FOR EACH ROW EXECUTE FUNCTION fn_db_mirror_capture('${pkArg}');`,
        [],
        false
      );
      installed++;
    } catch (err: any) {
      errors.push(`${tableName}: ${err?.message || err}`);
    }
  }

  return { installed, errors };
}

async function upsertRowWithSyncContext(
  target: PgDbAdapter,
  tableInfo: TableSchemaInfo,
  row: Record<string, any>
): Promise<void> {
  const validCols = tableInfo.columns.filter(c => Object.prototype.hasOwnProperty.call(row, c.column_name));
  if (validCols.length === 0) return;

  const pkCols = tableInfo.primaryKeys.filter(pk => validCols.some(c => c.column_name === pk));
  const hasIdentityPk =
    IDENTITY_PK_TABLES.has(tableInfo.tableName) ||
    tableInfo.columns.some(c => c.is_identity === 'YES');

  const quotedCols = validCols.map(c => quoteIdent(c.column_name)).join(', ');
  const selectExprs = validCols.map((c, idx) => `$${idx + 1}${mapPgCastSuffix(c)}`).join(', ');
  const params = validCols.map(c => normalizeParamForColumn(row[c.column_name], c.data_type, c.udt_name));

  const overridingClause = hasIdentityPk ? ' OVERRIDING SYSTEM VALUE' : '';
  let conflictClause = '';
  if (pkCols.length > 0) {
    const quotedPks = pkCols.map(quoteIdent).join(', ');
    const updateCols = validCols
      .filter(c => !pkCols.includes(c.column_name))
      .map(c => `${quoteIdent(c.column_name)} = EXCLUDED.${quoteIdent(c.column_name)}`);
    conflictClause =
      updateCols.length > 0
        ? ` ON CONFLICT (${quotedPks}) DO UPDATE SET ${updateCols.join(', ')}`
        : ` ON CONFLICT (${quotedPks}) DO NOTHING`;
  }

  const sql = `WITH _cfg AS MATERIALIZED (SELECT set_config('app.sync_origin', 'mirror_sync', true) AS ok)
INSERT INTO ${quoteIdent(tableInfo.tableName)} (${quotedCols})${overridingClause}
SELECT ${selectExprs} FROM _cfg${conflictClause}`;

  await target.queryDirect(sql, params, false);
}

async function upsertRowsBatchWithSyncContext(
  target: PgDbAdapter,
  tableInfo: TableSchemaInfo,
  rows: Record<string, any>[]
): Promise<void> {
  if (rows.length === 0) return;
  if (rows.length === 1) {
    await upsertRowWithSyncContext(target, tableInfo, rows[0]);
    return;
  }

  const validCols = tableInfo.columns.filter(c => Object.prototype.hasOwnProperty.call(rows[0], c.column_name));
  if (validCols.length === 0) return;

  const pkCols = tableInfo.primaryKeys.filter(pk => validCols.some(c => c.column_name === pk));
  const hasIdentityPk =
    IDENTITY_PK_TABLES.has(tableInfo.tableName) ||
    tableInfo.columns.some(c => c.is_identity === 'YES');

  const quotedCols = validCols.map(c => quoteIdent(c.column_name)).join(', ');
  const aliasCols = validCols.map((_, idx) => `c${idx}`).join(', ');
  const selectCols = validCols.map((_, idx) => `v.c${idx}`).join(', ');

  const params: any[] = [];
  const valueTuples: string[] = [];
  let pIdx = 1;

  for (const row of rows) {
    const rowExprs: string[] = [];
    for (const c of validCols) {
      rowExprs.push(`$${pIdx++}${mapPgCastSuffix(c)}`);
      params.push(normalizeParamForColumn(row[c.column_name], c.data_type, c.udt_name));
    }
    valueTuples.push(`(${rowExprs.join(', ')})`);
  }

  const overridingClause = hasIdentityPk ? ' OVERRIDING SYSTEM VALUE' : '';
  let conflictClause = '';
  if (pkCols.length > 0) {
    const quotedPks = pkCols.map(quoteIdent).join(', ');
    const updateCols = validCols
      .filter(c => !pkCols.includes(c.column_name))
      .map(c => `${quoteIdent(c.column_name)} = EXCLUDED.${quoteIdent(c.column_name)}`);
    conflictClause =
      updateCols.length > 0
        ? ` ON CONFLICT (${quotedPks}) DO UPDATE SET ${updateCols.join(', ')}`
        : ` ON CONFLICT (${quotedPks}) DO NOTHING`;
  }

  const sql = `WITH _cfg AS MATERIALIZED (SELECT set_config('app.sync_origin', 'mirror_sync', true) AS ok)
INSERT INTO ${quoteIdent(tableInfo.tableName)} (${quotedCols})${overridingClause}
SELECT ${selectCols} FROM _cfg CROSS JOIN (VALUES ${valueTuples.join(', ')}) AS v(${aliasCols})${conflictClause}`;

  try {
    await target.queryDirect(sql, params, false);
  } catch {
    for (const r of rows) {
      await upsertRowWithSyncContext(target, tableInfo, r);
    }
  }
}

async function deleteRowWithSyncContext(
  target: PgDbAdapter,
  tableInfo: TableSchemaInfo,
  pkValues: Record<string, any>
): Promise<void> {
  const pkCols = tableInfo.primaryKeys.filter(pk => pkValues[pk] !== undefined && pkValues[pk] !== null);
  if (pkCols.length === 0) return;

  const whereParts: string[] = [];
  const params: any[] = [];
  pkCols.forEach((pk, idx) => {
    const colInfo = tableInfo.columns.find(c => c.column_name === pk);
    const cast = colInfo ? mapPgCastSuffix(colInfo) : '::text';
    whereParts.push(`${quoteIdent(pk)} = $${idx + 1}${cast}`);
    params.push(colInfo ? normalizeParamForColumn(pkValues[pk], colInfo.data_type, colInfo.udt_name) : pkValues[pk]);
  });

  const sql = `WITH _cfg AS MATERIALIZED (SELECT set_config('app.sync_origin', 'mirror_sync', true) AS ok)
DELETE FROM ${quoteIdent(tableInfo.tableName)}
USING _cfg
WHERE ${whereParts.join(' AND ')}`;

  await target.queryDirect(sql, params, false);
}

async function fetchTargetExistingRow(
  target: PgDbAdapter,
  tableInfo: TableSchemaInfo,
  rowOrPk: Record<string, any>
): Promise<Record<string, any> | null> {
  const pkCols = tableInfo.primaryKeys.filter(pk => rowOrPk[pk] !== undefined && rowOrPk[pk] !== null);
  if (pkCols.length === 0) return null;

  const whereParts: string[] = [];
  const params: any[] = [];
  pkCols.forEach((pk, idx) => {
    const colInfo = tableInfo.columns.find(c => c.column_name === pk);
    const cast = colInfo ? mapPgCastSuffix(colInfo) : '::text';
    whereParts.push(`${quoteIdent(pk)} = $${idx + 1}${cast}`);
    params.push(colInfo ? normalizeParamForColumn(rowOrPk[pk], colInfo.data_type, colInfo.udt_name) : rowOrPk[pk]);
  });

  const res = await target.get(
    `SELECT * FROM ${quoteIdent(tableInfo.tableName)} WHERE ${whereParts.join(' AND ')} LIMIT 1`,
    params
  );
  return res || null;
}

export async function replayOutboxBatch(
  source: PgDbAdapter,
  target: PgDbAdapter,
  limit = 150
): Promise<{ synced: number; skipped: number; errors: number; errorMessages: string[] }> {
  await Promise.all([ensureMirrorMetaTables(source), ensureMirrorMetaTables(target)]);
  const targetSchema = await inspectDatabaseSchema(target);

  const events = await source.all(
    `SELECT seq_id, table_name, op, pk_cols_json, pk_values_json, row_json, row_updated_at
     FROM db_mirror_outbox
     WHERE status = 'pending' AND origin_db = $1
     ORDER BY seq_id ASC
     LIMIT $2`,
    [source.database, limit]
  );

  let synced = 0;
  let skipped = 0;
  let errors = 0;
  const errorMessages: string[] = [];

  for (const ev of events) {
    const tName = String(ev.table_name || '');
    const tableInfo = targetSchema.get(tName);
    if (!tableInfo || EXCLUDED_MIRROR_TABLES.has(tName)) {
      skipped++;
      await source.run(
        `UPDATE db_mirror_outbox SET status = 'skipped', synced_at = NOW() WHERE seq_id = $1`,
        [ev.seq_id],
        { suppressDdlHook: true }
      );
      continue;
    }

    try {
      const op = String(ev.op || '').toUpperCase();
      if (op === 'DELETE') {
        const pkVals = ev.pk_values_json ? JSON.parse(ev.pk_values_json) : {};
        await deleteRowWithSyncContext(target, tableInfo, pkVals);
        synced++;
      } else {
        const rowData = ev.row_json ? JSON.parse(ev.row_json) : null;
        if (!rowData) {
          skipped++;
        } else {
          const existingTarget = await fetchTargetExistingRow(target, tableInfo, rowData);
          const isBlogPosts = tName === 'blog_posts';
          const incomingAiRewritten = Boolean(rowData?.ai_rewritten);
          const targetAiRewritten = Boolean(existingTarget?.ai_rewritten);

          if (isBlogPosts && existingTarget && targetAiRewritten && !incomingAiRewritten) {
            skipped++;
            await source.run(
              `UPDATE db_mirror_outbox SET status = 'skipped', synced_at = NOW(), last_error = 'target ai_rewritten protected' WHERE seq_id = $1`,
              [ev.seq_id],
              { suppressDdlHook: true }
            );
            continue;
          }

          const forceUpgradeBlogAi = isBlogPosts && existingTarget && incomingAiRewritten && !targetAiRewritten;
          const incomingTs = Math.max(parseRowTimestampMs(ev.row_updated_at), extractRowTimestampMs(rowData));
          const targetTs = extractRowTimestampMs(existingTarget);
          if (!forceUpgradeBlogAi && existingTarget && targetTs > 0 && incomingTs > 0 && targetTs > incomingTs) {
            skipped++;
            await source.run(
              `UPDATE db_mirror_outbox SET status = 'skipped', synced_at = NOW(), last_error = 'target row newer (LWW)' WHERE seq_id = $1`,
              [ev.seq_id],
              { suppressDdlHook: true }
            );
            continue;
          }
          await upsertRowWithSyncContext(target, tableInfo, rowData);
          synced++;
        }
      }

      await source.run(
        `UPDATE db_mirror_outbox SET status = 'synced', synced_at = NOW(), last_error = NULL WHERE seq_id = $1`,
        [ev.seq_id],
        { suppressDdlHook: true }
      );
    } catch (err: any) {
      errors++;
      const msg = String(err?.message || err);
      errorMessages.push(`${tName}#${ev.seq_id}: ${msg}`);
      await source.run(
        `UPDATE db_mirror_outbox SET status = CASE WHEN attempts >= 4 THEN 'error' ELSE 'pending' END, attempts = attempts + 1, last_error = $1 WHERE seq_id = $2`,
        [msg.slice(0, 500), ev.seq_id],
        { suppressDdlHook: true }
      );
    }
  }

  return { synced, skipped, errors, errorMessages };
}

function canonicalCellValue(val: any, colType: string, udtName: string): string {
  if (val === null || val === undefined) return 'NULL';
  const dt = colType.toLowerCase();
  const udt = udtName.toLowerCase();
  if (dt.includes('timestamp') || udt.includes('timestamp')) {
    const ms = parseRowTimestampMs(val);
    return ms > 0 ? `TS:${ms}` : String(val);
  }
  if (udt === 'bool' || dt === 'boolean') {
    if (val === true || val === 1 || val === '1' || val === 'true' || val === 't') return 'B:1';
    return 'B:0';
  }
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function rowsDifferForSync(
  srcRow: Record<string, any>,
  dstRow: Record<string, any>,
  columns: Array<{ column_name: string; data_type: string; udt_name: string }>
): boolean {
  for (const col of columns) {
    const k = col.column_name;
    if (!Object.prototype.hasOwnProperty.call(srcRow, k)) continue;
    const a = canonicalCellValue(srcRow[k], col.data_type, col.udt_name);
    const b = canonicalCellValue(dstRow[k], col.data_type, col.udt_name);
    if (a !== b) return true;
  }
  return false;
}

function buildCanonicalSelectQuery(info: TableSchemaInfo): string {
  const exprs = info.columns.map((c) => {
    const q = quoteIdent(c.column_name);
    if (c.data_type === 'timestamp without time zone') {
      return `to_char(${q}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${q}`;
    }
    if (c.data_type === 'timestamp with time zone') {
      return `to_char(${q} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${q}`;
    }
    return q;
  });
  return `SELECT ${exprs.join(', ')} FROM ${quoteIdent(info.tableName)}`;
}

export async function runBulkTableSync(
  source: PgDbAdapter,
  target: PgDbAdapter,
  options?: { forceOverwrite?: boolean }
): Promise<{ rowsSynced: number; errors: string[] }> {
  const forceOverwrite = Boolean(options?.forceOverwrite);
  const [srcSchema, dstSchema] = await Promise.all([
    inspectDatabaseSchema(source),
    inspectDatabaseSchema(target),
  ]);

  let rowsSynced = 0;
  const errors: string[] = [];

  const syncCandidates = Array.from(srcSchema.entries())
    .map(([tableName, srcInfo]) => ({ tableName, srcInfo, dstInfo: dstSchema.get(tableName) }))
    .filter(
      (item): item is { tableName: string; srcInfo: TableSchemaInfo; dstInfo: TableSchemaInfo } =>
        Boolean(item.dstInfo) &&
        !EXCLUDED_MIRROR_TABLES.has(item.tableName) &&
        item.dstInfo!.primaryKeys.length > 0
    );

  const TABLE_CONCURRENCY = 4;
  for (let tIdx = 0; tIdx < syncCandidates.length; tIdx += TABLE_CONCURRENCY) {
    const tableBatch = syncCandidates.slice(tIdx, tIdx + TABLE_CONCURRENCY);
    await Promise.all(
      tableBatch.map(async ({ tableName, srcInfo, dstInfo }) => {
        try {
          const srcRows = await source.all(buildCanonicalSelectQuery(srcInfo));
          if (!srcRows || srcRows.length === 0) return;

          const dstRows = await target.all(buildCanonicalSelectQuery(dstInfo));
          const pkCols = dstInfo.primaryKeys;
          const buildKey = (r: Record<string, any>) => pkCols.map(k => String(r?.[k] ?? '')).join('::');

          const dstByKey = new Map<string, Record<string, any>>();
          for (const dr of dstRows || []) {
            dstByKey.set(buildKey(dr), dr);
          }

          const isBlogPosts = tableName === 'blog_posts';
          const rowsToUpsert: Record<string, any>[] = [];
          for (const sr of srcRows) {
            const key = buildKey(sr);
            if (!key) continue;
            const existing = dstByKey.get(key);
            if (existing) {
              const srcAiRewritten = Boolean(sr?.ai_rewritten);
              const dstAiRewritten = Boolean(existing?.ai_rewritten);
              if (isBlogPosts && dstAiRewritten && !srcAiRewritten) {
                continue;
              }
              if (isBlogPosts && srcAiRewritten && !dstAiRewritten) {
                // Always upgrade un-rewritten target post with AI-rewritten post
              } else if (forceOverwrite) {
                if (!rowsDifferForSync(sr, existing, dstInfo.columns)) {
                  continue;
                }
              } else {
                const srcTs = extractRowTimestampMs(sr);
                const dstTs = extractRowTimestampMs(existing);
                if (dstTs >= srcTs && dstTs > 0) {
                  continue;
                }
                if (srcTs === 0 && dstTs === 0) {
                  continue;
                }
              }
            }
            rowsToUpsert.push(sr);
          }

          const maxRowsPerBatch = Math.max(1, Math.min(80, Math.floor(800 / Math.max(1, dstInfo.columns.length))));
          for (let i = 0; i < rowsToUpsert.length; i += maxRowsPerBatch) {
            const chunk = rowsToUpsert.slice(i, i + maxRowsPerBatch);
            await upsertRowsBatchWithSyncContext(target, dstInfo, chunk);
            rowsSynced += chunk.length;
          }

          if (rowsToUpsert.length > 0 && IDENTITY_PK_TABLES.has(tableName)) {
            await target
              .exec(
                `SELECT setval(pg_get_serial_sequence('${tableName}', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM ${quoteIdent(tableName)}), 1), 1), true)`,
                { suppressDdlHook: true }
              )
              .catch(() => {});
          }
        } catch (err: any) {
          errors.push(`bulk ${tableName}: ${err?.message || err}`);
        }
      })
    );
  }

  return { rowsSynced, errors };
}

export async function runMirrorSyncCycle(options?: {
  initialBulk?: boolean;
  forcePrimaryDump?: boolean;
  reason?: string;
  debounceMs?: number;
}): Promise<MirrorSyncCycleResult> {
  if (options?.debounceMs && Date.now() - lastWebhookWakeAt < options.debounceMs) {
    const nowIso = new Date().toISOString();
    return {
      success: true,
      skipped: true,
      reason: 'debounced',
      primaryReachable: false,
      mirrorReachable: false,
      startedAt: nowIso,
      finishedAt: nowIso,
      errors: [],
    };
  }
  if (options?.reason === 'webhook') {
    lastWebhookWakeAt = Date.now();
  }

  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async (): Promise<MirrorSyncCycleResult> => {
    const startedAt = new Date().toISOString();
    const errors: string[] = [];
    const primary = getPrimaryDb();
    const mirror = getMirrorDb();

    const [primaryReachable, mirrorReachable] = await Promise.all([
      primary.ping(2500),
      mirror.ping(2500),
    ]);

    if (!primaryReachable || !mirrorReachable) {
      return {
        success: true,
        skipped: true,
        reason: !primaryReachable
          ? 'Основная база (db.pro-talk.ru) недоступна из текущей среды'
          : 'Зеркало (db2.pro-talk.ru) временно недоступно',
        primaryReachable,
        mirrorReachable,
        startedAt,
        finishedAt: new Date().toISOString(),
        errors,
      };
    }

    try {
      await Promise.all([ensureMirrorMetaTables(primary), ensureMirrorMetaTables(mirror)]);
      await bootstrapCoreTablesForMirror(mirror);

      const p2mSchema = await syncSchemaDirection(primary, mirror);
      const m2pSchema = await syncSchemaDirection(mirror, primary);
      errors.push(...p2mSchema.errors, ...m2pSchema.errors);

      const ddlM2P = await applyPendingSchemaLogs(mirror, primary);
      const ddlP2M = await applyPendingSchemaLogs(primary, mirror);
      errors.push(...ddlM2P.errors, ...ddlP2M.errors);

      await Promise.all([
        installOutboxCaptureTriggers(primary, { onlyMissing: true }),
        installOutboxCaptureTriggers(mirror, { onlyMissing: true }),
      ]);

      const m2pOutbox = await replayOutboxBatch(mirror, primary, 200);
      const p2mOutbox = await replayOutboxBatch(primary, mirror, 200);
      errors.push(...m2pOutbox.errorMessages, ...p2mOutbox.errorMessages);

      // Hourly self-cleaning of synced/skipped outbox rows (> 24h) to keep table lean
      if (Date.now() - lastOutboxPruneAt > 60 * 60 * 1000) {
        lastOutboxPruneAt = Date.now();
        await Promise.allSettled([
          primary.run(
            `DELETE FROM db_mirror_outbox WHERE status IN ('synced', 'skipped') AND created_at < NOW() - INTERVAL '24 hours'`,
            [],
            { suppressDdlHook: true }
          ),
          mirror.run(
            `DELETE FROM db_mirror_outbox WHERE status IN ('synced', 'skipped') AND created_at < NOW() - INTERVAL '24 hours'`,
            [],
            { suppressDdlHook: true }
          ),
        ]);
      }

      const initialFlag = await primary
        .get(`SELECT value FROM db_mirror_state WHERE key = 'initial_bulk_sync_done'`)
        .catch(() => null);

      const shouldRunBulk = Boolean(
        options?.forcePrimaryDump || options?.initialBulk || initialFlag?.value !== 'true'
      );

      let bulkP2M = 0;
      let bulkM2P = 0;
      if (shouldRunBulk) {
        if (options?.forcePrimaryDump) {
          const resP2M = await runBulkTableSync(primary, mirror, { forceOverwrite: true });
          bulkP2M = resP2M.rowsSynced;
          errors.push(...resP2M.errors);
        } else {
          const resP2M = await runBulkTableSync(primary, mirror);
          const resM2P = await runBulkTableSync(mirror, primary);
          bulkP2M = resP2M.rowsSynced;
          bulkM2P = resM2P.rowsSynced;
          errors.push(...resP2M.errors, ...resM2P.errors);
        }

        const nowIso = new Date().toISOString();
        await Promise.all([
          primary.run(
            `INSERT INTO db_mirror_state (key, value, updated_at) VALUES ('initial_bulk_sync_done', 'true', NOW())
             ON CONFLICT (key) DO UPDATE SET value = 'true', updated_at = NOW()`,
            [],
            { suppressDdlHook: true }
          ),
          mirror.run(
            `INSERT INTO db_mirror_state (key, value, updated_at) VALUES ('initial_bulk_sync_done', 'true', NOW())
             ON CONFLICT (key) DO UPDATE SET value = 'true', updated_at = NOW()`,
            [],
            { suppressDdlHook: true }
          ),
          primary.run(
            `INSERT INTO db_mirror_state (key, value, updated_at) VALUES ('last_sync_at', $1, NOW())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
            [nowIso],
            { suppressDdlHook: true }
          ),
          mirror.run(
            `INSERT INTO db_mirror_state (key, value, updated_at) VALUES ('last_sync_at', $1, NOW())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
            [nowIso],
            { suppressDdlHook: true }
          ),
        ]);
      } else {
        const nowIso = new Date().toISOString();
        await Promise.all([
          primary.run(
            `INSERT INTO db_mirror_state (key, value, updated_at) VALUES ('last_sync_at', $1, NOW())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
            [nowIso],
            { suppressDdlHook: true }
          ),
          mirror.run(
            `INSERT INTO db_mirror_state (key, value, updated_at) VALUES ('last_sync_at', $1, NOW())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
            [nowIso],
            { suppressDdlHook: true }
          ),
        ]);
      }

      return {
        success: errors.length === 0,
        reason: options?.reason || 'scheduled',
        primaryReachable,
        mirrorReachable,
        startedAt,
        finishedAt: new Date().toISOString(),
        schemaSync: {
          primaryToMirror: {
            createdTables: p2mSchema.createdTables.length,
            addedColumns: p2mSchema.addedColumns.length,
            alteredColumns: p2mSchema.alteredColumns.length,
            syncedIndexes: p2mSchema.syncedIndexes.length,
            syncedFunctions: p2mSchema.syncedFunctions.length,
            syncedTriggers: p2mSchema.syncedTriggers.length,
          },
          mirrorToPrimary: {
            createdTables: m2pSchema.createdTables.length,
            addedColumns: m2pSchema.addedColumns.length,
            alteredColumns: m2pSchema.alteredColumns.length,
            syncedIndexes: m2pSchema.syncedIndexes.length,
            syncedFunctions: m2pSchema.syncedFunctions.length,
            syncedTriggers: m2pSchema.syncedTriggers.length,
          },
          ddlLogsMirrorToPrimary: ddlM2P.applied,
          ddlLogsPrimaryToMirror: ddlP2M.applied,
        },
        outboxSync: {
          mirrorToPrimary: {
            synced: m2pOutbox.synced,
            skipped: m2pOutbox.skipped,
            errors: m2pOutbox.errors,
          },
          primaryToMirror: {
            synced: p2mOutbox.synced,
            skipped: p2mOutbox.skipped,
            errors: p2mOutbox.errors,
          },
        },
        ...(shouldRunBulk
          ? { bulkSync: { primaryToMirrorRows: bulkP2M, mirrorToPrimaryRows: bulkM2P } }
          : {}),
        errors,
      };
    } catch (err: any) {
      errors.push(err?.message || String(err));
      return {
        success: false,
        primaryReachable,
        mirrorReachable,
        startedAt,
        finishedAt: new Date().toISOString(),
        errors,
      };
    }
  })().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}
