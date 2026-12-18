import crypto from 'crypto';
import { PgDbAdapter, resolveDbTarget } from '../../db/initDb';
import { EXCLUDED_MIRROR_TABLES, isValidPgIdentifier, quoteIdent } from './config';
import { ensureMirrorMetaTables } from './coreBootstrap';

export interface ColumnSchemaInfo {
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: string;
  column_default: string | null;
  is_identity: string;
}

export interface TableSchemaInfo {
  tableName: string;
  columns: ColumnSchemaInfo[];
  primaryKeys: string[];
}

export interface SchemaSyncResult {
  createdTables: string[];
  addedColumns: Array<{ table: string; column: string; type: string }>;
  alteredColumns: Array<{ table: string; column: string; type: string }>;
  syncedIndexes: string[];
  syncedFunctions: string[];
  syncedTriggers: string[];
  errors: string[];
}

let ddlHookInstalled = false;

export function installDdlTrackingHook(): void {
  if (ddlHookInstalled) return;
  ddlHookInstalled = true;

  PgDbAdapter.setDdlHook((adapter, rawSql) => {
    const normalized = rawSql.replace(/\s+/g, ' ').trim();
    if (!normalized) return;

    const ddlHash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 40);
    const tblMatch = normalized.match(/(?:CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?|ALTER\s+TABLE\s+)["']?([a-zA-Z0-9_]+)["']?/i);
    const tableName = tblMatch ? tblMatch[1].toLowerCase() : null;
    if (tableName && EXCLUDED_MIRROR_TABLES.has(tableName)) return;

    const id = `ddl_${ddlHash.slice(0, 20)}`;
    const originDb = adapter.database;

    void (async () => {
      try {
        await ensureMirrorMetaTables(adapter);
        await adapter.run(
          `INSERT INTO db_mirror_schema_log (id, origin_db, ddl_hash, table_name, ddl_sql, status)
           VALUES ($1, $2, $3, $4, $5, 'pending')
           ON CONFLICT (ddl_hash) DO NOTHING`,
          [id, originDb, ddlHash, tableName, normalized],
          { suppressDdlHook: true }
        );
      } catch {
        // never interrupt caller query
      }
    })();
  });
}

function makeDollarTag(sql: string): string {
  let tag = '$mirror_ddl$';
  let i = 1;
  while (sql.includes(tag)) {
    tag = `$mirror_ddl_${i++}$`;
  }
  return tag;
}

export async function executeDdlWithSyncContext(target: PgDbAdapter, ddlSql: string): Promise<void> {
  const clean = String(ddlSql || '').trim();
  if (!clean) return;
  const tag = makeDollarTag(clean);
  const block = `DO $mirror_sync$
BEGIN
  PERFORM set_config('app.sync_origin', 'mirror_sync', true);
  EXECUTE ${tag}${clean}${tag};
END $mirror_sync$;`;
  await target.queryDirect(block, [], false);
}

export async function installDdlEventTriggers(db: PgDbAdapter): Promise<{ ok: boolean; error?: string }> {
  await ensureMirrorMetaTables(db);
  try {
    await db.queryDirect(
      `CREATE OR REPLACE FUNCTION fn_db_mirror_ddl_event() RETURNS event_trigger AS $$
      DECLARE
        cmd RECORD;
        v_ddl TEXT;
        v_origin TEXT := current_database();
        v_hash TEXT;
        v_tbl TEXT;
      BEGIN
        IF current_setting('app.sync_origin', true) = 'mirror_sync' THEN
          RETURN;
        END IF;

        FOR cmd IN SELECT * FROM pg_event_trigger_ddl_commands() LOOP
          IF cmd.schema_name IS DISTINCT FROM 'public' THEN
            CONTINUE;
          END IF;
          IF cmd.object_identity ILIKE '%db_mirror_%'
             OR cmd.object_identity ILIKE '%fn_db_mirror_%'
             OR cmd.object_identity ILIKE '%trg_db_mirror_%' THEN
            CONTINUE;
          END IF;

          v_ddl := NULL;
          v_tbl := NULL;

          IF cmd.object_type = 'function' THEN
            v_ddl := pg_get_functiondef(cmd.objid);
          ELSIF cmd.object_type = 'trigger' THEN
            v_ddl := pg_get_triggerdef(cmd.objid, true);
          ELSIF cmd.object_type = 'index' THEN
            v_ddl := pg_get_indexdef(cmd.objid);
          ELSIF cmd.object_type IN ('table', 'table column') THEN
            v_tbl := split_part(replace(replace(cmd.object_identity, 'public.', ''), '"', ''), '.', 1);
            v_ddl := format('-- ddl_event:%s:%s:%s', cmd.command_tag, cmd.object_type, cmd.object_identity);
          END IF;

          IF v_ddl IS NOT NULL THEN
            v_hash := md5(v_origin || ':' || COALESCE(v_ddl, '') || ':' || COALESCE(cmd.command_tag, ''));
            INSERT INTO db_mirror_schema_log (id, origin_db, ddl_hash, table_name, ddl_sql, status)
            VALUES (
              'ev_' || substr(v_hash, 1, 20),
              v_origin,
              v_hash,
              v_tbl,
              v_ddl,
              CASE WHEN cmd.object_type IN ('function', 'trigger', 'index') THEN 'pending' ELSE 'schema_sync_needed' END
            )
            ON CONFLICT (ddl_hash) DO UPDATE SET
              status = EXCLUDED.status,
              created_at = NOW(),
              last_error = NULL;
          END IF;
        END LOOP;
      END;
      $$ LANGUAGE plpgsql;`,
      [],
      false
    );

    await db.queryDirect(
      `DROP EVENT TRIGGER IF EXISTS trg_db_mirror_ddl_event;
       CREATE EVENT TRIGGER trg_db_mirror_ddl_event
       ON ddl_command_end
       WHEN TAG IN (
         'CREATE TABLE', 'ALTER TABLE',
         'CREATE INDEX', 'CREATE FUNCTION',
         'CREATE TRIGGER'
       )
       EXECUTE FUNCTION fn_db_mirror_ddl_event();`,
      [],
      false
    );

    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export function isAdditiveSafeDdl(sql: string): boolean {
  const s = sql.trim();
  if (/^--\s*ddl_event:/i.test(s)) return true;
  if (/\b(?:DROP\s+(?:DATABASE|SCHEMA|TABLE|COLUMN)|TRUNCATE)\b/i.test(s)) {
    return false;
  }
  if (/^(?:DROP|TRUNCATE|DELETE)\b/i.test(s)) {
    return false;
  }
  return (
    /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/i.test(s) ||
    /^ALTER\s+TABLE\s+["a-zA-Z0-9_]+\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\b/i.test(s) ||
    /^CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(s) ||
    /^CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\b/i.test(s) ||
    /^CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\b/i.test(s)
  );
}

export function mapPgColumnSqlType(col: ColumnSchemaInfo): string {
  const dt = String(col.data_type || '').toLowerCase();
  const udt = String(col.udt_name || '').toLowerCase();
  if (dt === 'array' || udt.startsWith('_')) {
    const base = udt.slice(1) || 'text';
    return `${base}[]`;
  }
  if (dt === 'character varying') return 'TEXT';
  if (dt === 'timestamp without time zone') return 'TIMESTAMP';
  if (dt === 'timestamp with time zone') return 'TIMESTAMPTZ';
  if (dt === 'bigint' || udt === 'int8') return 'BIGINT';
  if (dt === 'integer' || udt === 'int4') return 'INTEGER';
  if (dt === 'smallint' || udt === 'int2') return 'SMALLINT';
  if (dt === 'boolean' || udt === 'bool') return 'BOOLEAN';
  if (dt === 'double precision' || udt === 'float8') return 'DOUBLE PRECISION';
  if (dt === 'real' || udt === 'float4') return 'REAL';
  if (dt === 'numeric') return 'NUMERIC';
  if (dt === 'jsonb') return 'JSONB';
  if (dt === 'json') return 'JSON';
  if (dt === 'date') return 'DATE';
  if (dt === 'uuid') return 'UUID';
  return 'TEXT';
}

export function mapPgCastSuffix(col: ColumnSchemaInfo): string {
  const dt = String(col.data_type || '').toLowerCase();
  const udt = String(col.udt_name || '').toLowerCase();
  if (udt === 'bool' || dt === 'boolean') return '::boolean';
  if (udt === 'int2' || dt === 'smallint') return '::smallint';
  if (udt === 'int4' || dt === 'integer') return '::integer';
  if (udt === 'int8' || dt === 'bigint') return '::bigint';
  if (udt === 'float4' || dt === 'real') return '::real';
  if (udt === 'float8' || dt === 'double precision') return '::double precision';
  if (udt === 'numeric' || dt === 'numeric') return '::numeric';
  if (udt === 'timestamp' || dt === 'timestamp without time zone') return '::timestamp';
  if (udt === 'timestamptz' || dt === 'timestamp with time zone') return '::timestamptz';
  if (udt === 'date' || dt === 'date') return '::date';
  if (udt === 'jsonb' || dt === 'jsonb') return '::jsonb';
  if (udt === 'json' || dt === 'json') return '::json';
  if (udt === 'uuid' || dt === 'uuid') return '::uuid';
  if (udt.startsWith('_') || dt === 'array') return `::${udt.slice(1) || 'text'}[]`;
  return '::text';
}

export async function inspectDatabaseSchema(db: PgDbAdapter): Promise<Map<string, TableSchemaInfo>> {
  const [tableRows, colRows, pkRows] = await Promise.all([
    db.all(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name ASC`
    ),
    db.all(
      `SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default, is_identity
       FROM information_schema.columns
       WHERE table_schema = 'public'
       ORDER BY table_name ASC, ordinal_position ASC`
    ),
    db.all(
      `SELECT tc.table_name, kcu.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
       WHERE tc.table_schema = 'public'
         AND tc.constraint_type = 'PRIMARY KEY'
       ORDER BY tc.table_name ASC, kcu.ordinal_position ASC`
    ),
  ]);

  const map = new Map<string, TableSchemaInfo>();
  for (const r of tableRows) {
    const tName = String(r.table_name || '');
    if (!isValidPgIdentifier(tName) || EXCLUDED_MIRROR_TABLES.has(tName)) continue;
    map.set(tName, { tableName: tName, columns: [], primaryKeys: [] });
  }

  for (const c of colRows) {
    const tName = String(c.table_name || '');
    const cName = String(c.column_name || '');
    const entry = map.get(tName);
    if (!entry || !isValidPgIdentifier(cName)) continue;
    entry.columns.push({
      column_name: cName,
      data_type: String(c.data_type || 'text'),
      udt_name: String(c.udt_name || 'text'),
      is_nullable: String(c.is_nullable || 'YES'),
      column_default: c.column_default !== null && c.column_default !== undefined ? String(c.column_default) : null,
      is_identity: String(c.is_identity || 'NO'),
    });
  }

  for (const pk of pkRows) {
    const tName = String(pk.table_name || '');
    const cName = String(pk.column_name || '');
    const entry = map.get(tName);
    if (!entry || !isValidPgIdentifier(cName)) continue;
    if (!entry.primaryKeys.includes(cName)) {
      entry.primaryKeys.push(cName);
    }
  }

  for (const entry of map.values()) {
    if (entry.primaryKeys.length === 0) {
      const colSet = new Set(entry.columns.map(c => c.column_name));
      if (colSet.has('id')) entry.primaryKeys.push('id');
      else if (colSet.has('entity_type')) entry.primaryKeys.push('entity_type');
      else if (colSet.has('key')) entry.primaryKeys.push('key');
      else if (entry.columns[0]) entry.primaryKeys.push(entry.columns[0].column_name);
    }
  }

  return map;
}

function buildCreateTableSql(info: TableSchemaInfo): string {
  const colDefs: string[] = [];
  for (const col of info.columns) {
    const qCol = quoteIdent(col.column_name);
    const sqlType = mapPgColumnSqlType(col);
    if (col.is_identity === 'YES') {
      colDefs.push(`${qCol} ${sqlType} GENERATED ALWAYS AS IDENTITY`);
      continue;
    }
    let def = `${qCol} ${sqlType}`;
    if (col.column_default && !/nextval\(/i.test(col.column_default)) {
      def += ` DEFAULT ${col.column_default}`;
    } else if (col.column_default && /nextval\(/i.test(col.column_default) && sqlType === 'BIGINT') {
      def = `${qCol} BIGSERIAL`;
    } else if (col.column_default && /nextval\(/i.test(col.column_default) && sqlType === 'INTEGER') {
      def = `${qCol} SERIAL`;
    }
    if (col.is_nullable === 'NO' && info.primaryKeys.includes(col.column_name)) {
      def += ' NOT NULL';
    }
    colDefs.push(def);
  }
  if (info.primaryKeys.length > 0) {
    colDefs.push(`PRIMARY KEY (${info.primaryKeys.map(quoteIdent).join(', ')})`);
  }
  return `CREATE TABLE IF NOT EXISTS ${quoteIdent(info.tableName)} (\n  ${colDefs.join(',\n  ')}\n)`;
}

function buildSafeColumnTypeAlter(
  tableName: string,
  srcCol: ColumnSchemaInfo,
  dstCol: ColumnSchemaInfo,
  forcePrimaryAlign: boolean
): string | null {
  const srcType = mapPgColumnSqlType(srcCol);
  const dstType = mapPgColumnSqlType(dstCol);
  if (srcType === dstType) return null;

  const qTbl = quoteIdent(tableName);
  const qCol = quoteIdent(srcCol.column_name);

  // Widening conversions safe in both directions
  if (srcType === 'BIGINT' && (dstType === 'INTEGER' || dstType === 'SMALLINT')) {
    return `ALTER TABLE ${qTbl} ALTER COLUMN ${qCol} TYPE BIGINT USING ${qCol}::bigint`;
  }
  if (
    srcType === 'DOUBLE PRECISION' &&
    (dstType === 'NUMERIC' || dstType === 'REAL' || dstType === 'INTEGER' || dstType === 'BIGINT' || dstType === 'SMALLINT')
  ) {
    return `ALTER TABLE ${qTbl} ALTER COLUMN ${qCol} TYPE DOUBLE PRECISION USING ${qCol}::double precision`;
  }
  if (srcType === 'TIMESTAMPTZ' && dstType === 'TIMESTAMP') {
    return `ALTER TABLE ${qTbl} ALTER COLUMN ${qCol} TYPE TIMESTAMPTZ USING ${qCol} AT TIME ZONE 'UTC'`;
  }
  if (srcType === 'TEXT' && dstType !== 'TEXT' && dstCol.is_identity !== 'YES') {
    return `ALTER TABLE ${qTbl} ALTER COLUMN ${qCol} TYPE TEXT USING ${qCol}::text`;
  }
  if (forcePrimaryAlign && dstCol.is_identity !== 'YES') {
    if (srcType === 'TIMESTAMP' && dstType === 'TIMESTAMPTZ') {
      return `ALTER TABLE ${qTbl} ALTER COLUMN ${qCol} TYPE TIMESTAMP USING ${qCol} AT TIME ZONE 'UTC'`;
    }
    if (srcType === 'BIGINT' && dstType === 'NUMERIC') {
      return `ALTER TABLE ${qTbl} ALTER COLUMN ${qCol} TYPE BIGINT USING round(${qCol})::bigint`;
    }
    if (srcType === 'BIGINT' && dstType === 'TEXT') {
      return `ALTER TABLE ${qTbl} ALTER COLUMN ${qCol} TYPE BIGINT USING NULLIF(regexp_replace(${qCol}, '[^0-9-]', '', 'g'), '')::bigint`;
    }
  }
  return null;
}

function normalizeSqlDef(def: string): string {
  return String(def || '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function syncSchemaDirection(
  source: PgDbAdapter,
  target: PgDbAdapter
): Promise<SchemaSyncResult> {
  const result: SchemaSyncResult = {
    createdTables: [],
    addedColumns: [],
    alteredColumns: [],
    syncedIndexes: [],
    syncedFunctions: [],
    syncedTriggers: [],
    errors: [],
  };

  const [srcMap, dstMap] = await Promise.all([
    inspectDatabaseSchema(source),
    inspectDatabaseSchema(target),
  ]);

  const forcePrimaryAlign = source.targetRole === 'primary' && target.targetRole === 'mirror';

  for (const [tableName, srcInfo] of srcMap.entries()) {
    const dstInfo = dstMap.get(tableName);
    if (!dstInfo) {
      try {
        const ddl = buildCreateTableSql(srcInfo);
        await executeDdlWithSyncContext(target, ddl);
        result.createdTables.push(tableName);
      } catch (err: any) {
        result.errors.push(`create ${tableName}: ${err?.message || err}`);
      }
      continue;
    }

    const dstColByName = new Map(dstInfo.columns.map(c => [c.column_name, c]));
    for (const col of srcInfo.columns) {
      const existingCol = dstColByName.get(col.column_name);
      if (!existingCol) {
        if (col.is_identity === 'YES') continue;
        const sqlType = mapPgColumnSqlType(col);
        let alterSql = `ALTER TABLE ${quoteIdent(tableName)} ADD COLUMN IF NOT EXISTS ${quoteIdent(col.column_name)} ${sqlType}`;
        if (col.column_default && !/nextval\(/i.test(col.column_default)) {
          alterSql += ` DEFAULT ${col.column_default}`;
        }
        try {
          await executeDdlWithSyncContext(target, alterSql);
          result.addedColumns.push({ table: tableName, column: col.column_name, type: sqlType });
        } catch (err: any) {
          result.errors.push(`alter ${tableName}.${col.column_name}: ${err?.message || err}`);
        }
        continue;
      }

      const typeAlterSql = buildSafeColumnTypeAlter(tableName, col, existingCol, forcePrimaryAlign);
      if (typeAlterSql) {
        try {
          await executeDdlWithSyncContext(target, typeAlterSql);
          result.alteredColumns.push({ table: tableName, column: col.column_name, type: mapPgColumnSqlType(col) });
        } catch (err: any) {
          result.errors.push(`alterType ${tableName}.${col.column_name}: ${err?.message || err}`);
        }
      }
    }
  }

  // Sync non-PK indexes
  try {
    const idxQuery = `SELECT tablename, indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public' AND indexname NOT LIKE '%_pkey'
      ORDER BY tablename, indexname`;
    const [srcIdxRows, dstIdxRows] = await Promise.all([source.all(idxQuery), target.all(idxQuery)]);
    const dstIdxNames = new Set((dstIdxRows || []).map((r: any) => String(r.indexname || '')));
    for (const r of srcIdxRows || []) {
      const idxName = String(r.indexname || '');
      const tbl = String(r.tablename || '');
      if (!idxName || EXCLUDED_MIRROR_TABLES.has(tbl) || dstIdxNames.has(idxName)) continue;
      let def = String(r.indexdef || '').trim();
      def = def.replace(/^CREATE\s+(UNIQUE\s+)?INDEX\s+/i, 'CREATE $1INDEX IF NOT EXISTS ');
      try {
        await executeDdlWithSyncContext(target, def);
        result.syncedIndexes.push(idxName);
      } catch (err: any) {
        result.errors.push(`index ${idxName}: ${err?.message || err}`);
      }
    }
  } catch (err: any) {
    result.errors.push(`indexes inspect: ${err?.message || err}`);
  }

  // Sync PL/pgSQL & SQL functions (excluding internal mirror helper functions)
  try {
    const fnQuery = `SELECT p.proname, pg_get_functiondef(p.oid) AS def
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_language l ON l.oid = p.prolang
      WHERE n.nspname = 'public'
        AND l.lanname IN ('plpgsql', 'sql')
        AND p.proname NOT LIKE 'fn_db_mirror_%'
      ORDER BY p.proname`;
    const [srcFnRows, dstFnRows] = await Promise.all([source.all(fnQuery), target.all(fnQuery)]);
    const dstFnByName = new Map<string, string>();
    for (const r of dstFnRows || []) {
      dstFnByName.set(String(r.proname || ''), normalizeSqlDef(r.def));
    }

    for (const r of srcFnRows || []) {
      const fnName = String(r.proname || '');
      const def = String(r.def || '').trim();
      if (!fnName || !def) continue;
      const dstNorm = dstFnByName.get(fnName);
      const shouldCreateOrUpdate = !dstNorm || (forcePrimaryAlign && dstNorm !== normalizeSqlDef(def));
      if (!shouldCreateOrUpdate) continue;
      try {
        await executeDdlWithSyncContext(target, def);
        result.syncedFunctions.push(fnName);
      } catch (err: any) {
        result.errors.push(`function ${fnName}: ${err?.message || err}`);
      }
    }
  } catch (err: any) {
    result.errors.push(`functions inspect: ${err?.message || err}`);
  }

  // Sync custom business triggers (excluding trg_db_mirror_*)
  try {
    const trgQuery = `SELECT c.relname AS tbl, t.tgname, pg_get_triggerdef(t.oid, true) AS def
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND NOT t.tgisinternal
        AND t.tgname NOT LIKE 'trg_db_mirror_%'
      ORDER BY c.relname, t.tgname`;
    const [srcTrgRows, dstTrgRows] = await Promise.all([source.all(trgQuery), target.all(trgQuery)]);
    const dstTrgByKey = new Map<string, string>();
    for (const r of dstTrgRows || []) {
      dstTrgByKey.set(`${r.tbl}::${r.tgname}`, normalizeSqlDef(r.def));
    }

    for (const r of srcTrgRows || []) {
      const tbl = String(r.tbl || '');
      const tgName = String(r.tgname || '');
      const def = String(r.def || '').trim();
      if (!tbl || !tgName || !def || EXCLUDED_MIRROR_TABLES.has(tbl)) continue;
      const key = `${tbl}::${tgName}`;
      const dstNorm = dstTrgByKey.get(key);
      const shouldCreateOrUpdate = !dstNorm || (forcePrimaryAlign && dstNorm !== normalizeSqlDef(def));
      if (!shouldCreateOrUpdate) continue;
      try {
        await executeDdlWithSyncContext(
          target,
          `DROP TRIGGER IF EXISTS ${quoteIdent(tgName)} ON ${quoteIdent(tbl)}; ${def}`
        );
        result.syncedTriggers.push(`${tbl}.${tgName}`);
      } catch (err: any) {
        result.errors.push(`trigger ${tbl}.${tgName}: ${err?.message || err}`);
      }
    }
  } catch (err: any) {
    result.errors.push(`triggers inspect: ${err?.message || err}`);
  }

  void resolveDbTarget();
  return result;
}

export async function applyPendingSchemaLogs(
  source: PgDbAdapter,
  target: PgDbAdapter
): Promise<{ applied: number; needsApproval: number; errors: string[] }> {
  await Promise.all([ensureMirrorMetaTables(source), ensureMirrorMetaTables(target)]);

  const pending = await source.all(
    `SELECT id, ddl_hash, table_name, ddl_sql, status
     FROM db_mirror_schema_log
     WHERE origin_db = $1 AND status IN ('pending', 'schema_sync_needed')
     ORDER BY created_at ASC
     LIMIT 100`,
    [source.database]
  );

  let applied = 0;
  let needsApproval = 0;
  const errors: string[] = [];

  for (const row of pending) {
    const sql = String(row.ddl_sql || '').trim();
    if (!sql) continue;

    if (row.status === 'schema_sync_needed' || /^--\s*ddl_event:/i.test(sql)) {
      await source.run(
        `UPDATE db_mirror_schema_log SET status = 'applied', applied_at = NOW(), last_error = NULL WHERE id = $1`,
        [row.id],
        { suppressDdlHook: true }
      );
      applied++;
      continue;
    }

    if (!isAdditiveSafeDdl(sql)) {
      needsApproval++;
      await source.run(
        `UPDATE db_mirror_schema_log SET status = 'needs_approval', last_error = $1 WHERE id = $2`,
        ['Требуется ручное подтверждение (не является безопасной аддитивной миграцией)', row.id],
        { suppressDdlHook: true }
      );
      continue;
    }

    try {
      let execSql = sql;
      const trgMatch = sql.match(/^CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\s+("?[\w]+"?)\s+.*?\s+ON\s+(?:public\.)?("?[\w]+"?)/i);
      if (trgMatch) {
        const tg = trgMatch[1].replace(/"/g, '');
        const tb = trgMatch[2].replace(/"/g, '');
        if (isValidPgIdentifier(tg) && isValidPgIdentifier(tb)) {
          execSql = `DROP TRIGGER IF EXISTS ${quoteIdent(tg)} ON ${quoteIdent(tb)}; ${sql}`;
        }
      }
      await executeDdlWithSyncContext(target, execSql);
      await source.run(
        `UPDATE db_mirror_schema_log SET status = 'applied', applied_at = NOW(), last_error = NULL WHERE id = $1`,
        [row.id],
        { suppressDdlHook: true }
      );
      await target.run(
        `INSERT INTO db_mirror_schema_log (id, origin_db, ddl_hash, table_name, ddl_sql, status, applied_at)
         VALUES ($1, $2, $3, $4, $5, 'applied', NOW())
         ON CONFLICT (ddl_hash) DO NOTHING`,
        [row.id, source.database, row.ddl_hash, row.table_name, sql],
        { suppressDdlHook: true }
      );
      applied++;
    } catch (err: any) {
      const msg = String(err?.message || err);
      errors.push(`${row.id}: ${msg}`);
      await source.run(
        `UPDATE db_mirror_schema_log SET status = 'error', last_error = $1 WHERE id = $2`,
        [msg.slice(0, 500), row.id],
        { suppressDdlHook: true }
      );
    }
  }

  return { applied, needsApproval, errors };
}
