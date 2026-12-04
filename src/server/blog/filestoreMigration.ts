import fs from 'fs';
import path from 'path';
import os from 'os';
import type { PgDbAdapter } from '../../db/initDb';
import { emitDbChange } from '../realtimeEvents';

/**
 * Replaces legacy `http(s)://filestore.pro-talk.ru/<path>` links with
 * `https://file.pro-talk.ru/tgf/<path>` everywhere while preserving `/up` upload endpoint if encountered.
 */
export function normalizeProTalkFileUrl(input: string): string {
  if (!input || typeof input !== 'string') return input;
  if (!input.toLowerCase().includes('filestore.pro-talk.ru')) return input;
  return input.replace(
    /https?:\/\/filestore\.pro-talk\.ru\/(?!up(?:\b|\/|$))/gi,
    'https://file.pro-talk.ru/tgf/'
  );
}

let migrationExecuted = false;
let migrationInFlight: Promise<{ updatedRows: number; tables: string[] }> | null = null;

function purgeBrokenFileCacheEntries(): void {
  try {
    const cacheDir = path.join(os.tmpdir(), 'ii-rr-file-cache');
    if (!fs.existsSync(cacheDir)) return;
    const files = fs.readdirSync(cacheDir);
    for (const fileName of files) {
      const fullPath = path.join(cacheDir, fileName);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && stat.size < 2048) {
          const head = fs.readFileSync(fullPath, 'utf-8').trimStart();
          if (head.startsWith('<html') || head.startsWith('<!DOCTYPE') || head.includes('502 Bad Gateway')) {
            fs.unlinkSync(fullPath);
          }
        }
      } catch {
        // Ignore single file cache errors
      }
    }
  } catch {
    // Ignore cache directory errors
  }
}

export async function migrateFilestoreUrlsInDatabase(
  db: PgDbAdapter,
  force = false
): Promise<{ updatedRows: number; tables: string[] }> {
  if (migrationExecuted && !force) {
    return { updatedRows: 0, tables: [] };
  }
  if (migrationInFlight) {
    return migrationInFlight;
  }

  migrationInFlight = (async () => {
    purgeBrokenFileCacheEntries();

    const columns = await db
      .all(
        `SELECT table_name, column_name, data_type
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND data_type IN ('text', 'character varying', 'json', 'jsonb')
           AND table_name NOT IN ('logs', 'backups', 'triggers_log')
         ORDER BY table_name, ordinal_position`
      )
      .catch(() => []);

    const colsByTable = new Map<string, Array<{ name: string; dataType: string }>>();
    for (const col of columns || []) {
      const tName = String(col.table_name || '');
      const cName = String(col.column_name || '');
      const dType = String(col.data_type || 'text');
      if (!tName || !cName) continue;
      if (!colsByTable.has(tName)) colsByTable.set(tName, []);
      colsByTable.get(tName)!.push({ name: cName, dataType: dType });
    }

    let totalUpdatedRows = 0;
    const touchedTables: string[] = [];

    for (const [tableName, tableCols] of colsByTable.entries()) {
      if (tableCols.length === 0) continue;

      const anyColMatch = tableCols
        .map((c) => `"${c.name}"::text ILIKE '%filestore.pro-talk.ru/%'`)
        .join(' OR ');

      const tableHit = await db
        .get(`SELECT COUNT(*) AS cnt FROM "${tableName}" WHERE ${anyColMatch}`)
        .catch(() => ({ cnt: 0 }));

      if (Number(tableHit?.cnt || 0) <= 0) {
        continue;
      }

      for (const col of tableCols) {
        try {
          const rows = await db.all(
            `SELECT ctid::text AS _ctid, "${col.name}"::text AS raw_val
             FROM "${tableName}"
             WHERE "${col.name}"::text ILIKE '%filestore.pro-talk.ru/%'`
          );

          if (!rows || rows.length === 0) continue;

          let updatedInCol = 0;
          for (const row of rows) {
            const rawVal = row?.raw_val;
            const ctid = row?._ctid;
            if (typeof rawVal !== 'string' || !ctid) continue;

            const normalizedVal = normalizeProTalkFileUrl(rawVal);
            if (normalizedVal === rawVal) continue;

            if (col.dataType === 'json' || col.dataType === 'jsonb') {
              await db.run(
                `UPDATE "${tableName}" SET "${col.name}" = $1::${col.dataType} WHERE ctid = $2::tid`,
                [normalizedVal, ctid]
              );
            } else {
              await db.run(
                `UPDATE "${tableName}" SET "${col.name}" = $1 WHERE ctid = $2::tid`,
                [normalizedVal, ctid]
              );
            }
            updatedInCol += 1;
          }

          if (updatedInCol > 0) {
            totalUpdatedRows += updatedInCol;
            if (!touchedTables.includes(tableName)) {
              touchedTables.push(tableName);
            }
          }
        } catch (colErr) {
          console.warn(`[Filestore Migration] Skipped ${tableName}.${col.name}:`, colErr);
        }
      }
    }

    migrationExecuted = true;
    for (const tbl of touchedTables) {
      emitDbChange(tbl, 'update', 'filestore-url-migration');
    }

    if (totalUpdatedRows > 0) {
      console.log(
        `[Filestore Migration] ✅ Replaced filestore.pro-talk.ru/ -> file.pro-talk.ru/tgf/ across ${touchedTables.join(', ')} (${totalUpdatedRows} column updates)`
      );
    }

    return { updatedRows: totalUpdatedRows, tables: touchedTables };
  })().finally(() => {
    migrationInFlight = null;
  });

  return migrationInFlight;
}
