import { getDb } from "../db/initDb";
import { claimHourlyDedupSlot, releaseDedupSlot } from "./dedup/notificationGuard";
import { sendTelegramDocument, sendTelegramMessage, getTelegramBotConfig, isTelegramClientError } from "./telegram";

export interface DatabaseBackupResult {
  success: boolean;
  totalRows: number;
  tablesCount: number;
  filename: string;
  fileSizeBytes?: number;
  error?: string;
  usedFallback?: boolean;
  skippedDuplicate?: boolean;
}

async function fetchAllRowsPaginated(db: any, table: string): Promise<any[]> {
  try {
    const countRow = await db.get(`SELECT COUNT(*)::bigint AS cnt FROM "${table}"`).catch(() => null);
    const total = Number(countRow?.cnt || 0);
    if (!Number.isFinite(total) || total <= 450) {
      return (await db.all(`SELECT * FROM "${table}"`)) || [];
    }

    const collected: any[] = [];
    const chunkSize = 400;
    for (let offset = 0; offset < total; offset += chunkSize) {
      const part = await db.all(`SELECT * FROM "${table}" ORDER BY 1 ASC LIMIT ${chunkSize} OFFSET ${offset}`);
      if (!Array.isArray(part) || part.length === 0) break;
      collected.push(...part);
      if (part.length < chunkSize) break;
    }
    return collected;
  } catch {
    return (await db.all(`SELECT * FROM "${table}"`)) || [];
  }
}

export async function executeDatabaseBackup(
  reason = "Автоматический бэкап",
  options?: { skipDedup?: boolean }
): Promise<DatabaseBackupResult> {
  let dedupKey = "";
  let dedupToken: string | null = null;
  let dedupDb: any = null;

  try {
    const db = await getDb();
    dedupDb = db;
    const now = new Date();
    const mskTime = new Date(now.getTime() + 3 * 3600 * 1000);
    const mskDateKey = mskTime.toISOString().slice(0, 10);
    const mskTimeStr = mskTime.toISOString().replace("T", " ").substring(0, 19) + " Мск";
    const fileTimestamp = mskTime.toISOString().replace(/[:.]/g, "-").substring(0, 19);
    const filename = `db_backup_${fileTimestamp}.json`;

    if (!options?.skipDedup) {
      dedupKey = `auto_db_backup_daily:${mskDateKey}`;
      const claim = await claimHourlyDedupSlot(db, dedupKey, {
        kind: "backup",
        target: "telegram",
        ttlSeconds: 12 * 3600,
      });
      if (!claim.allowed) {
        console.log(`[Database Backup] Duplicate automatic backup skipped for ${mskDateKey}`);
        return {
          success: true,
          skippedDuplicate: true,
          totalRows: 0,
          tablesCount: 0,
          filename: "",
        };
      }
      dedupToken = claim.token;
    }

    // Fetch all public base tables from PostgreSQL BD ProTalk
    const tableRows = await db.all(
      "SELECT table_name as name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name ASC"
    );
    const allowedTables = (tableRows || []).map((r: any) => r.name || r.table_name).filter(Boolean);

    let appVersion = "v.1.67";
    try {
      await db.run("CREATE TABLE IF NOT EXISTS system_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");
      const vRow = await db.get("SELECT value FROM system_settings WHERE key = 'app_version'");
      if (vRow?.value) {
        appVersion = vRow.value;
      } else {
        await db.run("INSERT INTO system_settings (key, value) VALUES ('app_version', 'v.1.67') ON CONFLICT (key) DO NOTHING");
      }
    } catch {
      // fallback to default
    }

    const backupData: Record<string, any> = {
      meta: {
        app: "ИИ Рапорт и ИИ Ревизор",
        version: appVersion,
        engine: "PostgreSQL BD ProTalk (raport)",
        exportedAt: now.getTime(),
        exportedAtMSK: mskTimeStr,
        reason
      },
      schemas: {},
      tables: {}
    };

    let totalRows = 0;
    let tablesWithData = 0;
    const tableCounts: Array<{ name: string; count: number }> = [];

    for (const table of allowedTables) {
      try {
        const rows = await fetchAllRowsPaginated(db, table);
        const schema = await db.all(
          `SELECT column_name as name, data_type as type, is_nullable FROM information_schema.columns WHERE table_name = ? ORDER BY ordinal_position`,
          [table]
        );
        const len = (rows || []).length;
        backupData.tables[table] = rows || [];
        backupData.schemas[table] = schema || [];
        totalRows += len;
        if (len > 0) {
          tablesWithData++;
          tableCounts.push({ name: table, count: len });
        }
      } catch {
        backupData.tables[table] = [];
        backupData.schemas[table] = [];
      }
    }

    tableCounts.sort((a, b) => b.count - a.count);
    const topTablesText = tableCounts
      .slice(0, 5)
      .map((t) => `• <code>${t.name}</code>: ${t.count.toLocaleString("ru-RU")}`)
      .join("\n");

    const fileBuffer = Buffer.from(JSON.stringify(backupData, null, 2), "utf-8");

    const caption =
      `📦 <b>Резервная копия базы данных PostgreSQL ProTalk («raport»)</b>\n\n` +
      `🏷 Версия: <b>${appVersion}</b>\n` +
      `📌 Причина: <i>${reason}</i>\n` +
      `🕒 Время (Мск): <code>${mskTimeStr}</code>\n` +
      `📑 Таблиц: <b>${allowedTables.length}</b> (с данными: <b>${tablesWithData}</b>)\n` +
      `📊 Всего записей: <b>${totalRows.toLocaleString("ru-RU")}</b>\n` +
      `💾 Размер файла: <b>${(fileBuffer.length / 1024).toFixed(1)} кб</b>` +
      (topTablesText ? `\n\n📈 Топ-5 таблиц по объёму:\n${topTablesText}` : "");

    const config = await getTelegramBotConfig();
    const adminId = config.adminTelegramId || "169262990";

    const result = await sendTelegramDocument({
      chatId: adminId,
      fileBuffer,
      filename,
      caption
    });

    // Log to triggers_log
    try {
      await db.run(
        "INSERT INTO triggers_log (triggerName, tableName, action, details) VALUES (?, ?, ?, ?)",
        [
          "telegram_json_backup",
          "database",
          result.ok ? "BACKUP_SUCCESS" : "BACKUP_ERROR",
          `Бэкап '${filename}' (${(fileBuffer.length / 1024).toFixed(1)} кб, строк: ${totalRows}). Статус: ${result.ok ? "Отправлен в Telegram" : result.error}`
        ]
      );
    } catch {
      // ignore log error
    }

    if (!result.ok) {
      if (dedupKey && dedupToken) {
        await releaseDedupSlot(db, dedupKey, dedupToken).catch(() => {});
      }
      if (!isTelegramClientError(result.error)) {
        await sendTelegramMessage({
          chatId: adminId,
          text: `⚠️ <b>Ошибка отправки бэкапа базы данных!</b>\n\nПричина: <code>${result.error || "Неизвестная ошибка"}</code>\nФайл: <code>${filename}</code>\nСтрок: <b>${totalRows}</b>`,
          skipHourlyDedup: true,
        });
      }
      return {
        success: false,
        totalRows,
        tablesCount: allowedTables.length,
        filename,
        fileSizeBytes: fileBuffer.length,
        error: result.error
      };
    }

    return {
      success: true,
      totalRows,
      tablesCount: allowedTables.length,
      filename,
      fileSizeBytes: fileBuffer.length,
      usedFallback: result.usedFallback
    };
  } catch (error: any) {
    if (dedupDb && dedupKey && dedupToken) {
      await releaseDedupSlot(dedupDb, dedupKey, dedupToken).catch(() => {});
    }
    console.error("[Database Backup] Fatal execution error:", error);
    return {
      success: false,
      totalRows: 0,
      tablesCount: 0,
      filename: "",
      error: error.message
    };
  }
}
