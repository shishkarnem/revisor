import type { Express, Request, Response } from 'express';
import { getDb, getMirrorDb, getPrimaryDb } from '../../../src/db/initDb';
import { verifyMirrorSyncToken } from '../../../src/server/dbMirror/config';
import { ensureMirrorMetaTables } from '../../../src/server/dbMirror/coreBootstrap';
import { runMirrorSyncCycle } from '../../../src/server/dbMirror/dataMirror';
import {
  getDbMirrorFullStatus,
  provisionDb2MirrorInfrastructure,
} from '../../../src/server/dbMirror/db2Provisioner';
import { executeDdlWithSyncContext } from '../../../src/server/dbMirror/schemaMirror';

function setNoCache(res: Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
}

export function registerDbMirrorRoutes(app: Express) {
  app.get('/api/system-admin/db-mirror/status', async (_req: Request, res: Response) => {
    setNoCache(res);
    try {
      const status = await getDbMirrorFullStatus();
      return res.json(status);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Ошибка проверки зеркала БД' });
    }
  });

  app.post('/api/system-admin/db-mirror/provision', async (_req: Request, res: Response) => {
    setNoCache(res);
    try {
      const result = await provisionDb2MirrorInfrastructure();
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Ошибка настройки db2' });
    }
  });

  app.post('/api/system-admin/db-mirror/sync', async (req: Request, res: Response) => {
    setNoCache(res);
    try {
      const initialBulk = Boolean(req.body?.initialBulk);
      const forcePrimaryDump = Boolean(req.body?.forcePrimaryDump);
      const result = await runMirrorSyncCycle({
        initialBulk,
        forcePrimaryDump,
        reason: forcePrimaryDump ? 'manual_primary_dump' : initialBulk ? 'manual_bulk' : 'manual',
      });
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Ошибка синхронизации БД' });
    }
  });

  app.get('/api/system-admin/db-mirror/outbox', async (_req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      await ensureMirrorMetaTables(db);
      const rows = await db.all(
        `SELECT seq_id, origin_db, table_name, op, pk_values_json, row_updated_at, status, attempts, last_error, created_at, synced_at
         FROM db_mirror_outbox
         ORDER BY seq_id DESC
         LIMIT 80`
      );
      return res.json({ success: true, database: db.database, rows });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Ошибка чтения outbox' });
    }
  });

  app.get('/api/system-admin/db-mirror/schema-logs', async (_req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      await ensureMirrorMetaTables(db);
      const rows = await db.all(
        `SELECT id, origin_db, ddl_hash, table_name, ddl_sql, status, last_error, created_at, applied_at
         FROM db_mirror_schema_log
         ORDER BY created_at DESC
         LIMIT 80`
      );
      return res.json({ success: true, database: db.database, rows });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Ошибка чтения журнала миграций' });
    }
  });

  app.post('/api/system-admin/db-mirror/schema-logs/:id/approve', async (req: Request, res: Response) => {
    setNoCache(res);
    try {
      const { id } = req.params;
      const primary = getPrimaryDb();
      const mirror = getMirrorDb();
      const activeDb = await getDb();

      const row =
        (await activeDb.get(`SELECT * FROM db_mirror_schema_log WHERE id = ?`, [id])) ||
        (await mirror.get(`SELECT * FROM db_mirror_schema_log WHERE id = ?`, [id]));
      if (!row) {
        return res.status(404).json({ success: false, error: 'Миграция не найдена' });
      }

      const [primaryUp, mirrorUp] = await Promise.all([primary.ping(2500), mirror.ping(2500)]);
      if (!primaryUp || !mirrorUp) {
        return res.status(409).json({
          success: false,
          error: 'Для ручного применения миграции на оба узла должны быть доступны и db, и db2',
        });
      }

      const target = row.origin_db === mirror.database ? primary : mirror;
      await executeDdlWithSyncContext(target, String(row.ddl_sql));
      await activeDb.run(
        `UPDATE db_mirror_schema_log SET status = 'applied', applied_at = NOW(), last_error = NULL WHERE id = ?`,
        [id],
        { suppressDdlHook: true }
      );
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Ошибка применения миграции' });
    }
  });

  app.post('/api/system-admin/db-mirror/schema-logs/:id/skip', async (req: Request, res: Response) => {
    setNoCache(res);
    try {
      const { id } = req.params;
      const db = await getDb();
      await db.run(
        `UPDATE db_mirror_schema_log SET status = 'skipped', applied_at = NOW() WHERE id = ?`,
        [id],
        { suppressDdlHook: true }
      );
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Ошибка пропуска миграции' });
    }
  });

  // Cron webhook invoked by db2.pro-talk.ru; never runs untrusted body SQL, only triggers pull-based sync cycle
  app.post('/api/system-admin/db-mirror/webhook', async (req: Request, res: Response) => {
    setNoCache(res);
    const providedToken = req.headers['x-sync-token'] || req.headers.authorization;
    if (!verifyMirrorSyncToken(providedToken)) {
      return res.status(401).json({ success: false, error: 'Invalid sync token' });
    }
    try {
      const result = await runMirrorSyncCycle({ reason: 'webhook', debounceMs: 15000 });
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Ошибка вебхука синхронизации' });
    }
  });
}
