import cron from 'node-cron';
import fs from 'fs';
import path from 'path';
import { getDb } from '../db/initDb';
import { executeDatabaseBackup } from '../server/backup';
import {
  sendTelegramMessage,
  sendTelegramRichMessage,
  buildCronReportAlertRichPayload,
  isTelegramClientError,
  resolveCompanyScope,
  resolveCompanyDirector,
  resolveCompanyActiveEmployees,
  normalizeChatId,
  formatTelegramUsername
} from '../server/telegram';
import { runAutonomousTaskHealthCheck } from '../server/taskManager';
import { processPendingOffboardingJobs } from '../server/offboarding/runner';
import { auditReportWithAiAndTasks, generateCompanyRevisorInsights } from '../server/revisor/aiMentor';
import { runProactiveTaskMonitor, sendMorningAndEveningDigests } from '../server/revisor/proactiveMonitor';
import { sendWebPushToUser } from '../../server/routes/push/service';
import { syncSavRssFeed } from '../server/blog/savRssSync';
import { runMirrorSyncCycle } from '../server/dbMirror/dataMirror';
import {
  acquireDistributedCronLock,
  releaseDistributedCronLock,
  claimHourlyDedupSlot,
  insertInAppNotificationOnce,
} from '../server/dedup/notificationGuard';

let isReminderCheckRunning = false;

const GENERIC_REMINDER_BOILERPLATE = /^Внимание!\s*Напоминаем о необходимости сдать отчет\.?$/i;

export async function checkReportRemindersAndDeadlines() {
  if (isReminderCheckRunning) return;
  isReminderCheckRunning = true;

  try {
    const db = await getDb();
    if (db.targetRole === 'mirror') return;
    if (!(await db.ping(2500))) return;
    // Keep 55s distributed lock (no early release) so multiple replicas never fire in the same minute window
    const cronLockToken = await acquireDistributedCronLock(db, 'cron-report-reminders', 55);
    if (!cronLockToken) return;
    const templates = await db.all("SELECT * FROM report_templates WHERE is_active = 1");
    if (!templates || templates.length === 0) return;

    const appBase = (process.env.APP_URL || 'https://ii-rr.ru').replace(/\/+$/, '');

    type PendingPersonalAlert = {
      emp: any;
      triggerType: 'REMINDER' | 'DEADLINE';
      dateKey: string;
      timezone: string;
      deadlineStr: string;
      items: Array<{
        tplId: string;
        tplTitle: string;
        reminderMsg: string;
        logKey: string;
        sendTg: boolean;
        sendInApp: boolean;
        fillUrl: string;
      }>;
    };

    type PendingGroupAlert = {
      chatId: string;
      triggerType: 'REMINDER' | 'DEADLINE';
      dateKey: string;
      timezone: string;
      deadlineStr: string;
      items: Array<{
        tplId: string;
        tplTitle: string;
        reminderMsg: string;
        fillUrl: string;
      }>;
    };

    type PendingOverdueBatch = {
      targetChat: string;
      companyKey: string;
      dateKey: string;
      timezone: string;
      deadlineStr: string;
      templateTitles: string[];
      overdueLogKeys: Array<{ logKey: string; tplId: string }>;
      empMap: Map<string, { emp: any; missingTitles: string[] }>;
    };

    const personalBatches = new Map<string, PendingPersonalAlert>();
    const groupBatches = new Map<string, PendingGroupAlert>();
    const overdueBatches = new Map<string, PendingOverdueBatch>();
    const allLogsToMark: Array<{ logKey: string; tplId: string; empId: string; dateKey: string; channel: string }> = [];

    for (const tpl of templates) {
      const tz = tpl.timezone || 'Europe/Moscow';
      let hours = 0;
      let minutes = 0;
      let dayOfWeek = '';
      let dayOfMonth = 1;
      let dateKey = '';

      try {
        const now = new Date();
        const formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: tz,
          hour: 'numeric',
          minute: 'numeric',
          weekday: 'short',
          day: '2-digit',
          year: 'numeric',
          month: '2-digit',
          hour12: false
        });
        const parts = formatter.formatToParts(now);
        const map: Record<string, string> = {};
        for (const p of parts) map[p.type] = p.value;
        hours = parseInt(map.hour || '0', 10);
        minutes = parseInt(map.minute || '0', 10);
        dayOfWeek = (map.weekday || '').toLowerCase();
        dayOfMonth = parseInt(map.day || '1', 10);
        const year = map.year || String(now.getUTCFullYear());
        const month = String(map.month || '01').padStart(2, '0');
        const day = String(map.day || '01').padStart(2, '0');
        dateKey = `${year}-${month}-${day}`;
      } catch {
        const now = new Date();
        const msk = new Date(now.getTime() + 3 * 3600 * 1000);
        hours = msk.getUTCHours();
        minutes = msk.getUTCMinutes();
        dayOfMonth = msk.getUTCDate();
        dateKey = msk.toISOString().slice(0, 10);
        const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
        dayOfWeek = days[msk.getUTCDay()];
      }

      const tplType = tpl.type || 'PLAN_DAY';
      if (tplType === 'WEEKLY') {
        let scheduleDays: string[] = ['fri'];
        try {
          scheduleDays = typeof tpl.schedule_days === 'string' ? JSON.parse(tpl.schedule_days) : (tpl.schedule_days || ['fri']);
        } catch {}
        const isTodayScheduled = scheduleDays.some((d) => d.toLowerCase().startsWith(dayOfWeek.slice(0, 3)));
        if (!isTodayScheduled) continue;
      } else if (tplType === 'MONTHLY') {
        const targetDay = tpl.monthly_day || 25;
        if (dayOfMonth !== targetDay) continue;
      }

      let deadlineHours = 18;
      let deadlineMinutes = 0;
      if (tpl.schedule_mode === 'work_schedule') {
        if (tplType === 'PLAN_DAY') {
          deadlineHours = 10;
          deadlineMinutes = 0;
        } else {
          deadlineHours = 18;
          deadlineMinutes = 0;
        }
      } else if (tpl.deadline_time) {
        const [dh, dm] = String(tpl.deadline_time).split(':').map((v: string) => parseInt(v, 10));
        if (!isNaN(dh)) deadlineHours = dh;
        if (!isNaN(dm)) deadlineMinutes = dm;
      }

      const deadlineStr = `${String(deadlineHours).padStart(2, '0')}:${String(deadlineMinutes).padStart(2, '0')}`;
      const deadlineTotalMinutes = deadlineHours * 60 + deadlineMinutes;
      const currentTotalMinutes = hours * 60 + minutes;

      let reminderTargetMinutes = deadlineTotalMinutes - (tpl.reminderMinutes || 15);
      if (tpl.reminder_mode === 'custom_time' && tpl.reminder_time) {
        const [rh, rm] = String(tpl.reminder_time).split(':').map((v: string) => parseInt(v, 10));
        if (!isNaN(rh) && !isNaN(rm)) {
          reminderTargetMinutes = rh * 60 + rm;
        }
      }

      const overdueTargetMinutes = deadlineTotalMinutes + 15;

      const isReminderTime = currentTotalMinutes >= reminderTargetMinutes && currentTotalMinutes <= reminderTargetMinutes + 1;
      const isDeadlineTime = currentTotalMinutes >= deadlineTotalMinutes && currentTotalMinutes <= deadlineTotalMinutes + 1;
      const isOverdueTime = currentTotalMinutes >= overdueTargetMinutes && currentTotalMinutes <= overdueTargetMinutes + 1;

      if (!isReminderTime && !isDeadlineTime && !isOverdueTime) continue;

      const scope = await resolveCompanyScope(db, tpl.company_id, tpl.director_id);
      if (!scope.canonicalCompanyId && !scope.directorId) {
        continue;
      }

      const companyKey = scope.canonicalCompanyId || `dir-${scope.directorId}`;
      const aliasPh = scope.aliases.map(() => '?').join(', ');
      let routingRules: any[] = [];
      if (scope.isFlagship) {
        routingRules = await db.all(
          `SELECT * FROM telegram_routing_rules
           WHERE is_active = 1
             AND (${aliasPh ? `company_id IN (${aliasPh}) OR ` : ''}company_id IS NULL OR company_id = '')`,
          scope.aliases
        );
      } else if (scope.aliases.length > 0 || scope.directorId) {
        const conds: string[] = [];
        const rParams: any[] = [];
        if (scope.aliases.length > 0) {
          conds.push(`company_id IN (${aliasPh})`);
          rParams.push(...scope.aliases);
        }
        if (scope.directorId) {
          conds.push(`director_id = ?`);
          rParams.push(scope.directorId);
        }
        routingRules = await db.all(
          `SELECT * FROM telegram_routing_rules WHERE is_active = 1 AND (${conds.join(' OR ')})`,
          rParams
        );
      }

      const matchingRules = routingRules.filter((r: any) => {
        if (!r.template_ids || r.template_ids === '["all"]' || r.template_ids === 'all') return true;
        try {
          const arr = typeof r.template_ids === 'string' ? JSON.parse(r.template_ids) : r.template_ids;
          if (Array.isArray(arr)) {
            return arr.includes('all') || arr.map(String).includes(String(tpl.id));
          }
        } catch {}
        return false;
      });

      let targetEmpIds: string[] = [];
      let targetDeptIds: string[] = [];
      try {
        targetEmpIds = typeof tpl.target_employees === 'string' ? JSON.parse(tpl.target_employees) : (tpl.target_employees || []);
      } catch {}
      try {
        targetDeptIds = typeof tpl.target_departments === 'string' ? JSON.parse(tpl.target_departments) : (tpl.target_departments || []);
      } catch {}

      const targetEmployees = await resolveCompanyActiveEmployees(
        db,
        scope,
        Array.isArray(targetEmpIds) ? targetEmpIds.map(String) : [],
        Array.isArray(targetDeptIds) ? targetDeptIds.map(String) : []
      );

      // 1 & 2. REMINDER (-15m) & DEADLINE
      if (isReminderTime || isDeadlineTime) {
        const triggerType: 'REMINDER' | 'DEADLINE' = isDeadlineTime ? 'DEADLINE' : 'REMINDER';

        let tgDestinations: any[] = [];
        try {
          tgDestinations = typeof tpl.telegram_destinations === 'string' ? JSON.parse(tpl.telegram_destinations) : (tpl.telegram_destinations || []);
        } catch {}

        for (const emp of targetEmployees) {
          const empUserId = emp.user_id || emp.id;
          const alreadySubmitted = await db.get(
            `
            SELECT id FROM reports 
            WHERE (templateId = ? OR templateTitle = ?) 
              AND (employeeId = ? OR employee_id = ? OR employeeId = ? OR employee_id = ?) 
              AND (
                date(timestamp) = ? 
                OR CAST(timestamp AS TEXT) LIKE ? 
                OR targetDate = ?
                OR (createdAt IS NOT NULL AND date(createdAt) = ?)
              )
            LIMIT 1
          `,
            [tpl.id, tpl.title, emp.id, emp.id, empUserId, empUserId, dateKey, `${dateKey}%`, dateKey, dateKey]
          );
          if (alreadySubmitted) continue;

          const logKey = `log-${tpl.id}-${emp.id}-${triggerType}-${dateKey}`;
          const alreadySent = await db.get(
            'SELECT id FROM report_reminder_logs WHERE (id = ? OR (template_id = ? AND employee_id = ? AND date_key = ? AND channel = ?))',
            [logKey, tpl.id, emp.id, dateKey, triggerType]
          );
          if (alreadySent) continue;

          let sendTg = tpl.send_telegram_reminder !== 0;
          let sendInApp = tpl.send_inapp_notification !== 0;

          if (matchingRules.length > 0) {
            for (const r of matchingRules) {
              if (r.send_telegram === 0) sendTg = false;
              if (r.notify_inapp === 0) sendInApp = false;
              if (triggerType === 'REMINDER' && r.reminder_15m_tg === 0) sendTg = false;
              if (triggerType === 'REMINDER' && r.reminder_15m_inapp === 0) sendInApp = false;
              if (triggerType === 'DEADLINE' && r.deadline_tg === 0) sendTg = false;
              if (triggerType === 'DEADLINE' && r.deadline_inapp === 0) sendInApp = false;
            }
          }

          const rawReminderText = String(tpl.reminderText || '').trim();
          const reminderMsg =
            rawReminderText && !GENERIC_REMINDER_BOILERPLATE.test(rawReminderText)
              ? rawReminderText
              : triggerType === 'DEADLINE'
                ? `Время сдачи отчета «${tpl.title}» истекает! Пожалуйста, сдайте отчет.`
                : `Напоминаем о необходимости сдать отчет «${tpl.title}» за 15 минут до дедлайна.`;

          const fillUrl = `${appBase}/cabinet/raport/fill/${encodeURIComponent(tpl.id)}`;
          const recipientBatchKey = `${emp.telegram_id || emp.id}::${companyKey}::${triggerType}::${dateKey}`;

          if (!personalBatches.has(recipientBatchKey)) {
            personalBatches.set(recipientBatchKey, {
              emp,
              triggerType,
              dateKey,
              timezone: tz,
              deadlineStr,
              items: []
            });
          }
          const pBatch = personalBatches.get(recipientBatchKey)!;
          if (!pBatch.items.some((x) => x.tplId === tpl.id)) {
            pBatch.items.push({
              tplId: tpl.id,
              tplTitle: tpl.title,
              reminderMsg,
              logKey,
              sendTg,
              sendInApp,
              fillUrl
            });
          }

          for (const dest of tgDestinations) {
            const validDestChatId = normalizeChatId(dest.chatId, scope.directorId, scope.isFlagship);
            if (validDestChatId && dest.sendReminder !== false && sendTg) {
              const gKey = `${validDestChatId}::${companyKey}::${triggerType}::${dateKey}`;
              if (!groupBatches.has(gKey)) {
                groupBatches.set(gKey, {
                  chatId: validDestChatId,
                  triggerType,
                  dateKey,
                  timezone: tz,
                  deadlineStr,
                  items: []
                });
              }
              const gBatch = groupBatches.get(gKey)!;
              if (!gBatch.items.some((x) => x.tplId === tpl.id)) {
                gBatch.items.push({
                  tplId: tpl.id,
                  tplTitle: tpl.title,
                  reminderMsg,
                  fillUrl
                });
              }
            }
          }

          allLogsToMark.push({ logKey, tplId: tpl.id, empId: emp.id, dateKey, channel: triggerType });
        }
      }

      // 3. OVERDUE LIST (+15 minutes after deadline)
      if (isOverdueTime) {
        const overdueLogKey = `log-${tpl.id}-ALL_OVERDUE-OVERDUE_15MIN-${dateKey}`;
        const alreadySentOverdue = await db.get(
          "SELECT id FROM report_reminder_logs WHERE (id = ? OR (template_id = ? AND employee_id = 'ALL_OVERDUE' AND date_key = ? AND channel = 'OVERDUE_15MIN'))",
          [overdueLogKey, tpl.id, dateKey]
        );

        if (!alreadySentOverdue) {
          let sendOverdue = tpl.overdue_15m_tg !== 0;
          if (matchingRules.length > 0) {
            const hasExplicitOverdueRule = matchingRules.some((r: any) => r.overdue_15m_tg === 1);
            if (hasExplicitOverdueRule) sendOverdue = true;
          }

          if (sendOverdue) {
            const unsubmittedEmployees: any[] = [];
            for (const emp of targetEmployees) {
              const empUserId = emp.user_id || emp.id;
              const alreadySubmitted = await db.get(
                `
                SELECT id FROM reports 
                WHERE (templateId = ? OR templateTitle = ?) 
                  AND (employeeId = ? OR employee_id = ? OR employeeId = ? OR employee_id = ?) 
                  AND (
                    date(timestamp) = ? 
                    OR CAST(timestamp AS TEXT) LIKE ? 
                    OR targetDate = ?
                    OR (createdAt IS NOT NULL AND date(createdAt) = ?)
                  )
                LIMIT 1
              `,
                [tpl.id, tpl.title, emp.id, emp.id, empUserId, empUserId, dateKey, `${dateKey}%`, dateKey, dateKey]
              );

              if (!alreadySubmitted) {
                unsubmittedEmployees.push(emp);
              }
            }

            const overdueTargetChats = new Set<string>();
            const directorTarget = await resolveCompanyDirector(db, scope);
            const activeOverdueRules = matchingRules.filter(
              (r: any) => Number(r.send_telegram) !== 0 && Number(r.overdue_15m_tg) !== 0
            );

            for (const r of activeOverdueRules) {
              const explicitChat = normalizeChatId(r.target_chat_id, r.target_user_id || scope.directorId, scope.isFlagship);
              if (explicitChat) {
                overdueTargetChats.add(explicitChat);
                continue;
              }
              const destType = String(r.destination_type || '').toLowerCase();
              if (r.target_user_id && destType !== 'employee_direct') {
                const targetUser = await db
                  .get('SELECT id, telegram_id FROM users WHERE id = ? LIMIT 1', [r.target_user_id])
                  .catch(() => null);
                const userChat = normalizeChatId(targetUser?.telegram_id, targetUser?.id || r.target_user_id, scope.isFlagship);
                if (userChat) overdueTargetChats.add(userChat);
              } else if (destType === 'director' || destType === 'director_direct' || destType === 'manager') {
                if (directorTarget?.telegramId) overdueTargetChats.add(directorTarget.telegramId);
              }
            }

            // Include explicit non-employee template group/director destinations configured on the template
            let tplDests: any[] = [];
            try {
              tplDests = typeof tpl.telegram_destinations === 'string' ? JSON.parse(tpl.telegram_destinations) : (tpl.telegram_destinations || []);
            } catch {}
            for (const dest of Array.isArray(tplDests) ? tplDests : []) {
              if (dest?.sendOverdue === false || dest?.type === 'employee_direct') continue;
              const destChat = normalizeChatId(dest?.chatId, scope.directorId, scope.isFlagship);
              if (destChat) overdueTargetChats.add(destChat);
            }

            // Fallback ONLY to THIS company's director profile Telegram ID (NEVER default 169262990)
            const overdueDisabledByRules = matchingRules.length > 0 && activeOverdueRules.length === 0;
            if (overdueTargetChats.size === 0 && !overdueDisabledByRules && directorTarget?.telegramId) {
              overdueTargetChats.add(directorTarget.telegramId);
            }

            if (unsubmittedEmployees.length > 0 && overdueTargetChats.size > 0) {
              for (const targetChat of overdueTargetChats) {
                const batchKey = `${targetChat}::${companyKey}::${dateKey}`;
                if (!overdueBatches.has(batchKey)) {
                  overdueBatches.set(batchKey, {
                    targetChat,
                    companyKey,
                    dateKey,
                    timezone: tz,
                    deadlineStr,
                    templateTitles: [],
                    overdueLogKeys: [],
                    empMap: new Map()
                  });
                }
                const oBatch = overdueBatches.get(batchKey)!;
                if (!oBatch.templateTitles.includes(tpl.title)) {
                  oBatch.templateTitles.push(tpl.title);
                }
                if (!oBatch.overdueLogKeys.some((k) => k.logKey === overdueLogKey)) {
                  oBatch.overdueLogKeys.push({ logKey: overdueLogKey, tplId: tpl.id });
                }
                for (const emp of unsubmittedEmployees) {
                  const empKey = String(emp.id || emp.user_id || emp.name);
                  if (!oBatch.empMap.has(empKey)) {
                    oBatch.empMap.set(empKey, { emp, missingTitles: [] });
                  }
                  const entry = oBatch.empMap.get(empKey)!;
                  if (!entry.missingTitles.includes(tpl.title)) {
                    entry.missingTitles.push(tpl.title);
                  }
                }
              }
            } else {
              allLogsToMark.push({
                logKey: overdueLogKey,
                tplId: tpl.id,
                empId: 'ALL_OVERDUE',
                dateKey,
                channel: 'OVERDUE_15MIN'
              });
            }
          }
        }
      }
    }

    // Persist reminder logs BEFORE dispatching so parallel or delayed ticks never re-pick the same items
    for (const logItem of allLogsToMark) {
      await db.run(
        `INSERT INTO report_reminder_logs (id, template_id, employee_id, date_key, channel, sent_at)
         VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT (id) DO NOTHING`,
        [logItem.logKey, logItem.tplId, logItem.empId, logItem.dateKey, logItem.channel]
      ).catch(() => {});
    }

    // Dispatch consolidated personal reminders / deadlines (MAX 1 per employee per hour/type)
    for (const batch of personalBatches.values()) {
      const remHourlyKey = `rem_personal:${batch.emp.id}:${batch.triggerType}:${batch.dateKey}`;
      const hourlyClaim = await claimHourlyDedupSlot(db, remHourlyKey, {
        kind: 'report_reminder',
        target: String(batch.emp.id),
        ttlSeconds: 3600,
      });
      if (!hourlyClaim.allowed) continue;

      const uniqueTitles = Array.from(new Set(batch.items.map((i) => i.tplTitle)));
      const anyTg = batch.items.some((i) => i.sendTg);
      const anyInApp = batch.items.some((i) => i.sendInApp);
      const primaryItem = batch.items[0];
      const mergedMsg =
        uniqueTitles.length > 1
          ? `Требуется сдать отчеты (${uniqueTitles.length} шт.): ${uniqueTitles.map((t) => `«${t}»`).join(', ')}.`
          : primaryItem.reminderMsg;

      if (anyInApp) {
        const notifId = 'notif-rem-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const remTitle =
          batch.triggerType === 'DEADLINE'
            ? uniqueTitles.length > 1
              ? `Дедлайн отчетов (${uniqueTitles.length})`
              : `Дедлайн отчета: ${uniqueTitles[0]}`
            : uniqueTitles.length > 1
              ? `Напоминание об отчетах (${uniqueTitles.length})`
              : `Напоминание об отчете: ${uniqueTitles[0]}`;
        const remPath = primaryItem.fillUrl.replace(appBase, '') || '/cabinet/raport';
        await insertInAppNotificationOnce(db, {
          id: notifId,
          userId: String(batch.emp.id),
          title: remTitle,
          message: mergedMsg,
          type: 'REPORT_REMINDER',
          actionUrl: remPath,
          dedupKey: `inapp_rem:${batch.emp.id}:${batch.triggerType}:${batch.dateKey}`,
          ttlSeconds: 3600,
        });
        sendWebPushToUser(db, String(batch.emp.id), {
          title: remTitle,
          body: mergedMsg,
          url: remPath,
          tag: `rem_batch_${batch.triggerType}_${batch.dateKey}`,
          category: 'reports',
          dedupKey: `push_rem:${batch.emp.id}:${batch.triggerType}:${batch.dateKey}`,
          dedupTtlSeconds: 3600,
        }).catch(() => {});
      }

      if (anyTg && batch.emp.telegram_id) {
        const reminderRich = buildCronReportAlertRichPayload({
          kind: batch.triggerType === 'DEADLINE' ? 'deadline' : 'reminder',
          templateTitle: uniqueTitles[0] || 'Рапорт',
          templateTitles: uniqueTitles,
          deadlineTime: batch.deadlineStr,
          timezone: batch.timezone,
          employeeName: batch.emp.name,
          reminderMessage: mergedMsg,
          actionUrl: primaryItem.fillUrl,
          actionButtons: batch.items.slice(0, 3).map((item, idx) => ({
            text: batch.items.length > 1 ? `📝 ${idx + 1}. ${item.tplTitle.slice(0, 22)}` : '📝 Заполнить отчет',
            url: item.fillUrl
          }))
        });
        try {
          const sendRes = await sendTelegramRichMessage({
            chatId: batch.emp.telegram_id,
            blocks: reminderRich.blocks,
            markdown: reminderRich.fallbackMarkdown,
            buttons: reminderRich.buttonsString,
            dedupKey: `tg_rem_personal:${batch.triggerType}:${batch.dateKey}`,
            dedupTtlSeconds: 3600,
          });
          if (!sendRes.ok && !isTelegramClientError(sendRes.error)) {
            console.warn(`[Cron Telegram Reminder Warning for ${batch.emp.name}]:`, sendRes.error);
          }
        } catch (tgErr: any) {
          if (!isTelegramClientError(tgErr.message)) {
            console.warn(`[Cron Telegram Reminder Error for ${batch.emp.name}]:`, tgErr.message);
          }
        }
      }
    }

    // Dispatch consolidated group reminders / deadlines
    for (const gBatch of groupBatches.values()) {
      const grpHourlyKey = `rem_group:${gBatch.chatId}:${gBatch.triggerType}:${gBatch.dateKey}`;
      const grpClaim = await claimHourlyDedupSlot(db, grpHourlyKey, {
        kind: 'report_group_reminder',
        target: gBatch.chatId,
        ttlSeconds: 3600,
      });
      if (!grpClaim.allowed) continue;

      const uniqueTitles = Array.from(new Set(gBatch.items.map((i) => i.tplTitle)));
      const primaryItem = gBatch.items[0];
      const reminderRich = buildCronReportAlertRichPayload({
        kind: gBatch.triggerType === 'DEADLINE' ? 'deadline' : 'reminder',
        templateTitle: uniqueTitles[0] || 'Рапорт',
        templateTitles: uniqueTitles,
        deadlineTime: gBatch.deadlineStr,
        timezone: gBatch.timezone,
        employeeName: 'Команда',
        reminderMessage:
          uniqueTitles.length > 1
            ? `Срок сдачи отчетов: ${uniqueTitles.map((t) => `«${t}»`).join(', ')}.`
            : primaryItem.reminderMsg,
        actionUrl: primaryItem.fillUrl,
        actionButtons: gBatch.items.slice(0, 3).map((item, idx) => ({
          text: gBatch.items.length > 1 ? `📝 ${idx + 1}. ${item.tplTitle.slice(0, 22)}` : '📝 Заполнить отчет',
          url: item.fillUrl
        }))
      });
      try {
        await sendTelegramRichMessage({
          chatId: gBatch.chatId,
          blocks: reminderRich.blocks,
          markdown: reminderRich.fallbackMarkdown,
          buttons: reminderRich.buttonsString,
          dedupKey: `tg_rem_group:${gBatch.triggerType}:${gBatch.dateKey}`,
          dedupTtlSeconds: 3600,
        });
      } catch (destErr: any) {
        if (!isTelegramClientError(destErr.message)) {
          console.warn('[Cron Telegram Group Reminder Error]:', destErr.message);
        }
      }
    }

    // Dispatch consolidated overdue summaries (MAX 1 per director/chat/company across all due templates)
    for (const oBatch of overdueBatches.values()) {
      for (const k of oBatch.overdueLogKeys) {
        await db.run(
          `INSERT INTO report_reminder_logs (id, template_id, employee_id, date_key, channel, sent_at)
           VALUES (?, ?, 'ALL_OVERDUE', ?, 'OVERDUE_15MIN', CURRENT_TIMESTAMP)
           ON CONFLICT (id) DO NOTHING`,
          [k.logKey, k.tplId, oBatch.dateKey]
        ).catch(() => {});
      }

      const overdueHourlyKey = `rem_overdue:${oBatch.targetChat}:${oBatch.companyKey}:${oBatch.dateKey}`;
      const overdueClaim = await claimHourlyDedupSlot(db, overdueHourlyKey, {
        kind: 'report_overdue_summary',
        target: oBatch.targetChat,
        ttlSeconds: 3600,
      });
      if (!overdueClaim.allowed) continue;

      const mappedOverdue = Array.from(oBatch.empMap.values()).map(({ emp, missingTitles }) => {
        const systemUrl = `${appBase}/cabinet/company?employeeId=${encodeURIComponent(emp.id)}`;
        const tgLabel = emp.telegramUsername || formatTelegramUsername(emp, 'не указан');
        return {
          name: emp.name,
          profileUrl: systemUrl,
          tgLabel,
          missingReportsText: oBatch.templateTitles.length > 1 ? missingTitles.join(', ') : undefined
        };
      });

      const overdueRich = buildCronReportAlertRichPayload({
        kind: 'overdue_list',
        templateTitle: oBatch.templateTitles[0] || 'Рапорт',
        templateTitles: oBatch.templateTitles,
        deadlineTime: oBatch.deadlineStr,
        timezone: oBatch.timezone,
        unsubmittedEmployees: mappedOverdue,
        actionUrl: `${appBase}/cabinet/analytics`
      });

      try {
        const sendRes = await sendTelegramRichMessage({
          chatId: oBatch.targetChat,
          blocks: overdueRich.blocks,
          markdown: overdueRich.fallbackMarkdown,
          buttons: overdueRich.buttonsString,
          dedupKey: `tg_overdue:${oBatch.companyKey}:${oBatch.dateKey}`,
          dedupTtlSeconds: 3600,
        });
        if (!sendRes.ok && !isTelegramClientError(sendRes.error)) {
          console.warn(`[Cron Overdue List Telegram Warning to ${oBatch.targetChat}]:`, sendRes.error);
        }
      } catch (oe: any) {
        if (!isTelegramClientError(oe.message)) {
          console.warn(`[Cron Overdue List Telegram Error to ${oBatch.targetChat}]:`, oe.message);
        }
      }
    }
  } catch (err: any) {
    console.error('[Cron Report Reminders Error]:', err.message);
  } finally {
    isReminderCheckRunning = false;
  }
}

export function initBackupCronJob() {
  console.log('[Cron] Daily Telegram Backup consolidated to 03:00 MSK (Europe/Moscow)');
}

let cronSchedulerStarted = false;

export function startCronScheduler() {
  if (cronSchedulerStarted) {
    return;
  }
  cronSchedulerStarted = true;
  console.log('⏰ Starting background Cron Scheduler (Node.js + PostgreSQL BD ProTalk)...');
  initBackupCronJob();

  // Job 1: Every 15 minutes - Report Quality Audit & AI Review
  cron.schedule('*/15 * * * *', async () => {
    let lockDb: any = null;
    let cronLock: string | null = null;
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      lockDb = db;
      cronLock = await acquireDistributedCronLock(db, 'cron-1-audit', 300);
      if (!cronLock) return;
      const now = new Date().toISOString();
      console.log(`[Cron Job 1] Executing Report Audit at ${now}...`);
      
      const unreviewedReports = await db.all('SELECT * FROM reports WHERE qualityScore = 0 OR qualityScore IS NULL LIMIT 15');
      let updatedCount = 0;
      let linkedCount = 0;
      for (const report of unreviewedReports) {
        try {
          const auditClaim = await claimHourlyDedupSlot(db, `ai_report_audit:${report.id}`, {
            kind: 'ai_audit',
            target: String(report.id),
            ttlSeconds: 3600,
          });
          if (!auditClaim.allowed) continue;
          const audit = await auditReportWithAiAndTasks(db, report);
          updatedCount++;
          linkedCount += audit.linkedTaskIds.length;
        } catch (repErr: any) {
          console.warn(`[Cron Job 1] Audit skipped for ${report.id}:`, repErr?.message);
        }
      }

      await db.run(
        'UPDATE cron_jobs SET lastRun = ?, lastResult = ? WHERE id = ?',
        [now, `ИИ проверил отчетов: ${updatedCount} (связей с задачами: ${linkedCount})`, 'cron-1']
      );
    } catch (err: any) {
      console.error('[Cron Job 1 Error]:', err.message);
    } finally {
      if (lockDb && cronLock) await releaseDistributedCronLock(lockDb, 'cron-1-audit', cronLock);
    }
  });

  // Job 2: Hourly Project Deadline Check (writes trigger audit at most once per day per overdue task)
  cron.schedule('0 * * * *', async () => {
    let lockDb: any = null;
    let cronLock: string | null = null;
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      lockDb = db;
      cronLock = await acquireDistributedCronLock(db, 'cron-2-deadlines', 300);
      if (!cronLock) return;
      const now = new Date().toISOString();
      console.log(`[Cron Job 2] Executing Project & Task Deadline Check at ${now}...`);
      
      const activeTasks = await db.all("SELECT * FROM tasks WHERE status != 'completed'");
      const todayStr = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
      let delayedCount = 0;

      for (const t of activeTasks) {
        if (t.deadLine && t.deadLine < todayStr) {
          delayedCount++;
          const logClaim = await claimHourlyDedupSlot(db, `trig_deadline:${t.id}:${todayStr}`, {
            kind: 'triggers_dedup',
            target: String(t.id),
            ttlSeconds: 82800,
          });
          if (logClaim.allowed) {
            await db.run(
              'INSERT INTO triggers_log (triggerName, tableName, action, details) VALUES (?, ?, ?, ?)',
              ['cron_deadline_check', 'tasks', 'WARNING', `Task ${t.id} '${t.title}' passed deadline (${t.deadLine})`]
            );
          }
        }
      }

      await db.run(
        'UPDATE cron_jobs SET lastRun = ?, lastResult = ? WHERE id = ?',
        [now, `Проверено задач. Выявлено просроченных: ${delayedCount}`, 'cron-2']
      );
    } catch (err: any) {
      console.error('[Cron Job 2 Error]:', err.message);
    } finally {
      if (lockDb && cronLock) await releaseDistributedCronLock(lockDb, 'cron-2-deadlines', cronLock);
    }
  });

  // Job 3: Daily midnight (MSK) Log & Ephemeral DB Garbage Cleanup
  cron.schedule('0 0 * * *', async () => {
    let lockDb: any = null;
    let cronLock: string | null = null;
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      lockDb = db;
      cronLock = await acquireDistributedCronLock(db, 'cron-3-cleanup', 600);
      if (!cronLock) return;
      const now = new Date().toISOString();
      const cutoff7dIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const outboxCutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const expiredLockMs = Date.now() - 3600 * 1000;
      console.log(`[Cron Job 3] Executing Daily Log & Outbox Cleanup at ${now}...`);
      
      const resTrig = await db.run(
        `DELETE FROM triggers_log WHERE (created_at IS NOT NULL AND created_at < ?::timestamptz) OR (timestamp IS NOT NULL AND timestamp != '' AND timestamp < ?)`,
        [cutoff7dIso, cutoff7dIso]
      ).catch(() => ({ changes: 0 }));

      const resLocks = await db.run(
        `DELETE FROM notification_dedup_locks WHERE expires_at_ms IS NOT NULL AND expires_at_ms < ?`,
        [expiredLockMs]
      ).catch(() => ({ changes: 0 }));

      let outboxDeleted = 0;
      const resOutboxP = await db.run(
        `DELETE FROM db_mirror_outbox WHERE status IN ('synced', 'skipped') AND created_at < ?::timestamptz`,
        [outboxCutoffIso]
      ).catch(() => ({ changes: 0 }));
      outboxDeleted += Number(resOutboxP.changes || 0);

      try {
        const { getMirrorDb } = await import('../db/initDb');
        const mirror = getMirrorDb();
        if (await mirror.ping(2000)) {
          const resOutboxM = await mirror.run(
            `DELETE FROM db_mirror_outbox WHERE status IN ('synced', 'skipped') AND created_at < ?::timestamptz`,
            [outboxCutoffIso]
          ).catch(() => ({ changes: 0 }));
          outboxDeleted += Number(resOutboxM.changes || 0);
        }
      } catch {
        // ignore mirror cleanup if offline
      }

      const totalRemoved = Number(resTrig.changes || 0) + Number(resLocks.changes || 0) + outboxDeleted;
      await db.run(
        'UPDATE cron_jobs SET lastRun = ?, lastResult = ? WHERE id = ?',
        [now, `Очистка завершена. Удалено устаревших записей: ${totalRemoved}`, 'cron-3']
      );
    } catch (err: any) {
      console.error('[Cron Job 3 Error]:', err.message);
    } finally {
      if (lockDb && cronLock) await releaseDistributedCronLock(lockDb, 'cron-3-cleanup', cronLock);
    }
  }, { timezone: 'Europe/Moscow' });

  // Job 4: Single Daily 03:00 AM MSK Automatic PostgreSQL Database Backup
  cron.schedule('0 3 * * *', async () => {
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      const mskDateKey = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
      const cronLock = await acquireDistributedCronLock(db, `cron-4-backup-${mskDateKey}`, 7200);
      if (!cronLock) return;
      console.log(`[Cron Job 4] 💾 Automatic daily 03:00 MSK PostgreSQL DB backup initiated (${mskDateKey})...`);
      const res = await executeDatabaseBackup("Ежедневный регламентный бэкап PostgreSQL в 03:00 Мск");
      if (!res.skippedDuplicate) {
        const resultText = res.success
          ? `Успешно отправлен в Telegram (${res.totalRows} строк, ${res.tablesCount} табл.)`
          : `Ошибка отправки: ${res.error}`;
        await db.run(
          'UPDATE cron_jobs SET lastRun = ?, lastResult = ? WHERE id IN (?, ?)',
          [new Date().toISOString(), resultText, 'cron-4', 'cron-6']
        ).catch(() => {});
      }
    } catch (err: any) {
      console.error('[Cron Job 4 Error]:', err.message);
    }
  }, { timezone: 'Europe/Moscow' });

  // Job 5: Daily 00:00 (Midnight) Past Schedule Locker
  cron.schedule('0 0 * * *', async () => {
    let lockDb: any = null;
    let cronLock: string | null = null;
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      lockDb = db;
      cronLock = await acquireDistributedCronLock(db, 'cron-5-schedule-lock', 600);
      if (!cronLock) return;
      const now = new Date().toISOString();
      const todayStr = now.slice(0, 10);
      console.log(`[Cron Job 5] 🔒 Locking past shifts at ${now}...`);
      
      const res = await db.run(
        "UPDATE employee_shifts SET is_locked = 1 WHERE shift_date < ? AND is_locked = 0",
        [todayStr]
      );
      const lockedCount = res.changes || 0;
      
      await db.run(
        'UPDATE cron_jobs SET lastRun = ?, lastResult = ? WHERE id = ?',
        [now, `Успешно зафиксировано прошедших смен: ${lockedCount}`, 'cron-5']
      );

      if (lockedCount > 0) {
        await db.run(
          'INSERT INTO triggers_log (triggerName, tableName, action, details) VALUES (?, ?, ?, ?)',
          ['cron_midnight_schedule_lock', 'employee_shifts', 'LOCK_PAST', `Зафиксировано смен прошедших дней: ${lockedCount}`]
        );
      }
    } catch (err: any) {
      console.error('[Cron Job 5 Error]:', err.message);
    } finally {
      if (lockDb && cronLock) await releaseDistributedCronLock(lockDb, 'cron-5-schedule-lock', cronLock);
    }
  });

  // Job 6: Every minute - Report Reminders and Deadlines Check
  cron.schedule('* * * * *', async () => {
    try {
      await checkReportRemindersAndDeadlines();
    } catch (err: any) {
      console.error('[Cron Job 6 Error]:', err.message);
    }
  });

  // Job 7: Every 5 minutes - Proactive AI Revisor Task Cadence, Risk, Stagnation & Dependency Monitor
  cron.schedule('*/5 * * * *', async () => {
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      const summary = await runProactiveTaskMonitor(db);
      await db.run(
        'UPDATE cron_jobs SET lastRun = ?, lastResult = ? WHERE id = ?',
        [
          new Date().toISOString(),
          `Проверено: ${summary.scanned}, чекинов: ${summary.checkinsSent}, напоминаний: ${summary.remindersSent}, эскалаций: ${summary.escalationsSent}`,
          'cron-7'
        ]
      ).catch(() => {});
    } catch (err: any) {
      console.error('[Cron Job 7 Proactive Monitor Error]:', err.message);
    }
  });

  // Job 7b: Every 15 minutes - Morning Employee Focus Brief & Evening Executive Digest (outbound-only)
  cron.schedule('*/15 * * * *', async () => {
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      await sendMorningAndEveningDigests(db);
    } catch (err: any) {
      console.error('[Cron Job 7b Digest Error]:', err.message);
    }
  });

  // Job 7c: Weekly Monday 09:00 AM - Systemic Company Bottlenecks & Improvement Insights
  cron.schedule('0 9 * * 1', async () => {
    let lockDb: any = null;
    let cronLock: string | null = null;
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      lockDb = db;
      cronLock = await acquireDistributedCronLock(db, 'cron-7c-insights', 600);
      if (!cronLock) return;
      const weekKey = new Date().toISOString().slice(0, 10);
      const companies = await db.all('SELECT DISTINCT company_id FROM tasks WHERE company_id IS NOT NULL').catch(() => []);
      for (const c of companies) {
        if (c.company_id) {
          const claim = await claimHourlyDedupSlot(db, `ai_weekly_insights:${c.company_id}:${weekKey}`, {
            kind: 'ai_insights',
            target: String(c.company_id),
            ttlSeconds: 3600,
          });
          if (!claim.allowed) continue;
          await generateCompanyRevisorInsights(db, String(c.company_id)).catch(() => {});
        }
      }
    } catch (err: any) {
      console.error('[Cron Job 7c Weekly Insights Error]:', err.message);
    } finally {
      if (lockDb && cronLock) await releaseDistributedCronLock(lockDb, 'cron-7c-insights', cronLock);
    }
  });

  // Keep reference to legacy helper exported for manual invocations if needed
  void runAutonomousTaskHealthCheck;

  // Job 8: Daily at 02:00 AM - Tariff Active Seats Audit & Auto-Renewal Check
  cron.schedule('0 2 * * *', async () => {
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      const now = new Date();
      const todayIso = now.toISOString().slice(0, 10);
      const cronLock = await acquireDistributedCronLock(db, `cron-8-tariff-${todayIso}`, 3600);
      if (!cronLock) return;
      console.log(`[Cron Job 8] 💳 Running Tariff & Active Seats Audit at ${todayIso}...`);

      const directors = await db.all(
        "SELECT id, email, name, company_id, payment_balance, revizor_paid_until, recruiter_paid_until, revisor_seats_current, revisor_seats_next_period, auto_renew, auto_renewal_enabled FROM users WHERE role IN ('DIRECTOR', 'SUPER_ADMIN') OR director_id IS NULL"
      );

      for (const dir of directors) {
        // Count ONLY active staff (paused and dismissed are excluded from tariff billing!)
        const activeEmpRow = await db.get(
          `SELECT COUNT(DISTINCT id) as cnt FROM employees WHERE (director_id = ? OR company_id = ?) AND (status = 'active' OR status IS NULL OR status = '')`,
          [dir.id, dir.company_id || `com-${dir.id}`]
        );
        const activeSeats = Math.max(1, activeEmpRow?.cnt || 1);

        // Update active seats on director record
        await db.run(
          "UPDATE users SET active_employees_count = ?, revisor_seats_next_period = COALESCE(revisor_seats_next_period, ?), recruiter_seats_next_period = COALESCE(recruiter_seats_next_period, ?) WHERE id = ?",
          [activeSeats, activeSeats, activeSeats, dir.id]
        );

        // Check if Revisor subscription expires today
        if (dir.revizor_paid_until && dir.revizor_paid_until.slice(0, 10) <= todayIso) {
          const seatsToRenew = dir.revisor_seats_next_period || activeSeats;
          const costRR = seatsToRenew * 690;
          const currentBal = Number(dir.payment_balance || 0);
          const hasExplicitPermission = Boolean(dir.auto_renew === 1 || dir.auto_renewal_enabled === 1 || dir.auto_renew === true);

          if (!hasExplicitPermission) {
            const alertClaim = await claimHourlyDedupSlot(db, `tariff_exp_alert:${dir.id}:${todayIso}`, {
              kind: 'tariff_expiry',
              target: String(dir.id),
              ttlSeconds: 72000,
            });
            if (!alertClaim.allowed) continue;

            console.log(`[Cron Job 8] ℹ️ Auto-renew permission NOT granted for ${dir.email}. Balance deduction prohibited.`);
            const notifId = `notif_exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            const expBody = `Срок действия тарифа ИИ Ревизор истекает сегодня. Вы можете продлить его вручную в разделе «Тарифы». Автоматическое списание без вашего подтверждения отключено.`;
            await insertInAppNotificationOnce(db, {
              id: notifId,
              userId: String(dir.id),
              title: 'Срок тарифа завершается',
              message: expBody,
              type: 'tariff',
              actionUrl: '/cabinet/tariff',
              dedupKey: `inapp_tariff_exp:${dir.id}:${todayIso}`,
              ttlSeconds: 72000,
            });
            sendWebPushToUser(db, String(dir.id), {
              title: 'Срок тарифа завершается',
              body: expBody,
              url: '/cabinet/tariff',
              tag: `tariff_exp_${dir.id}`,
              category: 'system',
              dedupKey: `push_tariff_exp:${dir.id}:${todayIso}`,
              dedupTtlSeconds: 72000,
            }).catch(() => {});
          } else if (currentBal >= costRR) {
            // Auto-renew for 1 month only when user explicitly enabled it
            const nextExpires = new Date(now.getTime() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
            const txId = `tx_cron_renew_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            
            await db.run(
              `INSERT INTO transactions (id, user_id, amount, amount_rub, amount_rr, currency, type, description, status, timestamp)
               VALUES (?, ?, ?, 0, ?, 'RR', 'debit', ?, 'completed', ?)`,
              [
                txId,
                dir.id,
                -costRR,
                -costRR,
                `Автопродление тарифа ИИ Ревизор на 1 месяц (${seatsToRenew} активных сотр. × 690 RR = -${costRR} RR).`,
                Date.now()
              ]
            );

            await db.run(
              `UPDATE users SET 
                payment_balance = payment_balance - ?,
                revizor_paid_until = ?,
                revisor_expires_at = ?,
                revizor_seats_current = ?,
                projects_used = 0,
                tasks_used = 0
               WHERE id = ?`,
              [costRR, nextExpires, nextExpires, seatsToRenew, dir.id]
            );

            console.log(`[Cron Job 8] ✅ Subscription renewed with explicit permission for ${dir.email}: ${seatsToRenew} seats, -${costRR} RR.`);
          } else {
            console.log(`[Cron Job 8] ⚠️ Insufficient RR balance for ${dir.email} to auto-renew (${currentBal} < ${costRR} RR).`);
          }
        }
      }
    } catch (err: any) {
      console.error('[Cron Job 8 Error]:', err.message);
    }
  });

  // Job 9: Every minute - Background Offboarding Queue & Stale Job Recovery
  cron.schedule('* * * * *', async () => {
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(2500))) return;
      await processPendingOffboardingJobs(db);
    } catch (err: any) {
      console.warn('[Cron Job 9 Offboarding Warning]:', err?.message || err);
    }
  });

  // Recover any interrupted offboarding jobs shortly after server startup
  setTimeout(async () => {
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') return;
      if (!(await db.ping(3000))) return;
      await processPendingOffboardingJobs(db);
    } catch {}
  }, 5000);

  // Job 10: Every 10 minutes - Sync SAV AI RSS 2.0 blog articles into blog_posts (primary node only; mirror receives synced posts via db_mirror)
  cron.schedule('*/10 * * * *', async () => {
    try {
      const db = await getDb();
      if (db.targetRole === 'mirror') {
        return;
      }
      if (!(await db.ping(2500))) return;
      const res = await syncSavRssFeed({ limit: 100, maxRewritesPerRun: 3, minIntervalSeconds: 540 });
      if (res.success) {
        if (res.added > 0 || res.updated > 0 || res.rewritten > 0) {
          console.log(
            `[Cron Job 10 SAV RSS] ✅ Synced (${res.domain}): +${res.added} added, ${res.updated} updated, ${res.rewritten} AI-rewritten, ${res.skipped} skipped`
          );
        }
      } else {
        console.warn('[Cron Job 10 SAV RSS] ⚠️ Sync failed:', res.error);
      }
    } catch (err: any) {
      console.warn('[Cron Job 10 SAV RSS Warning]:', err?.message || err);
    }
  });

  // Job 11: Every 2 minutes - Bidirectional PostgreSQL Mirror Sync (raport <-> revozor2)
  cron.schedule('*/2 * * * *', async () => {
    try {
      const res = await runMirrorSyncCycle({ reason: 'cron_2m' });
      if (!res.skipped && res.outboxSync) {
        const syncedTotal = res.outboxSync.mirrorToPrimary.synced + res.outboxSync.primaryToMirror.synced;
        if (res.errors.length > 0) {
          console.warn(`[Cron Job 11 DB Mirror] synced=${syncedTotal}, issues=${res.errors.length}:`, res.errors.slice(0, 2));
        } else if (syncedTotal > 0) {
          console.log(`[Cron Job 11 DB Mirror] synced=${syncedTotal}, ok`);
        }
      }
    } catch (err: any) {
      console.warn('[Cron Job 11 DB Mirror Warning]:', err?.message || err);
    }
  });
}
