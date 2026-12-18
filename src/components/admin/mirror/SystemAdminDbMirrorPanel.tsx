import React, { useEffect, useState } from 'react';
import {
  Database,
  RefreshCw,
  Zap,
  Server,
  Clock,
  CheckCircle2,
  AlertCircle,
  Play,
  ShieldCheck,
  ArrowLeftRight,
  X,
} from 'lucide-react';

interface DbProbeStats {
  reachable: boolean;
  latencyMs: number;
  tablesCount: number;
  pendingOutbox: number;
  errorOutbox: number;
  pendingSchemaLogs: number;
  needsApprovalSchemaLogs: number;
  ddlEventTriggerActive?: boolean;
  customTriggersCount?: number;
  customFunctionsCount?: number;
  lastSyncAt: string | null;
  initialBulkDone: boolean;
}

interface MirrorStatusPayload {
  success: boolean;
  environment?: {
    activeTarget: 'primary' | 'mirror';
    isGoogleAiStudio: boolean;
    activeDatabase: string;
    activeProxyUrl: string;
    primary: { database: string; proxyUrl: string };
    mirror: { database: string; proxyUrl: string };
  };
  primary?: DbProbeStats;
  mirror?: DbProbeStats;
  triggers?: {
    mirrorSqlTriggersCount: number;
    primarySqlTriggersCount: number;
    db2ApiTriggersCount: number;
  };
  db2Management?: {
    baseUrl: string;
    database: string;
    cronJobs: any[];
    edgeFunctions: any[];
  };
  tableComparison?: Array<{
    table: string;
    primaryRows: number | null;
    mirrorRows: number | null;
  }>;
}

interface OutboxRow {
  seq_id: number;
  origin_db: string;
  table_name: string;
  op: string;
  pk_values_json: string;
  status: string;
  last_error?: string;
  created_at?: string;
}

interface SchemaLogRow {
  id: string;
  origin_db: string;
  table_name?: string;
  ddl_sql: string;
  status: string;
  last_error?: string;
  created_at?: string;
}

interface Props {
  isDarkTheme: boolean;
  onSuccess?: (msg: string) => void;
  onTablesUpdated?: () => void;
}

export const SystemAdminDbMirrorPanel: React.FC<Props> = ({ isDarkTheme, onSuccess, onTablesUpdated }) => {
  const [status, setStatus] = useState<MirrorStatusPayload | null>(null);
  const [outboxRows, setOutboxRows] = useState<OutboxRow[]>([]);
  const [schemaLogs, setSchemaLogs] = useState<SchemaLogRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    action: () => Promise<void>;
  } | null>(null);
  const [activeSubView, setActiveSubView] = useState<'tables' | 'outbox' | 'ddl'>('tables');

  const cardClass = isDarkTheme
    ? 'bg-transparent border border-[#E7C768]/45 text-white shadow-[0_0_26px_rgba(244,238,142,0.14)]'
    : 'bg-transparent border border-amber-900/35 text-amber-950 shadow-[0_4px_20px_rgba(146,104,25,0.10)]';

  const subtleBorderClass = isDarkTheme ? 'border-amber-400/30' : 'border-amber-900/25';
  const mutedTextClass = isDarkTheme ? 'text-[#E7C768]/85' : 'text-amber-900/80';
  const headingTextClass = isDarkTheme ? 'text-[#F4EE8E]' : 'text-amber-950';

  const goldButtonClass = isDarkTheme
    ? 'bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 border border-[#F4EE8E]/60 hover:brightness-105'
    : 'bg-gradient-to-r from-[#E7C768] to-[#C8962E] text-amber-950 border border-amber-900/30 hover:brightness-105';

  const outlineButtonClass = isDarkTheme
    ? 'bg-transparent border border-[#E7C768]/50 text-[#F4EE8E] hover:border-[#F4EE8E]'
    : 'bg-transparent border border-amber-900/40 text-amber-950 hover:border-amber-950';

  const loadAll = async () => {
    setLoading(true);
    try {
      const [stRes, outRes, ddlRes] = await Promise.all([
        fetch(`/api/system-admin/db-mirror/status?_t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`/api/system-admin/db-mirror/outbox?_t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`/api/system-admin/db-mirror/schema-logs?_t=${Date.now()}`, { cache: 'no-store' }),
      ]);
      const stJson = await stRes.json().catch(() => null);
      const outJson = await outRes.json().catch(() => null);
      const ddlJson = await ddlRes.json().catch(() => null);

      if (stJson?.success) setStatus(stJson);
      if (outJson?.success && Array.isArray(outJson.rows)) setOutboxRows(outJson.rows);
      if (ddlJson?.success && Array.isArray(ddlJson.rows)) setSchemaLogs(ddlJson.rows);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const runProvision = async () => {
    setBusyAction('provision');
    try {
      const res = await fetch('/api/system-admin/db-mirror/provision', { method: 'POST' });
      const data = await res.json();
      await loadAll();
      onTablesUpdated?.();
      if (data?.success) {
        onSuccess?.(
          `Зеркало db2 настроено: триггеров ${data.mirrorTriggersInstalled || 0}, Edge и Cron подключены`
        );
      } else {
        onSuccess?.(
          `Настройка завершена с замечаниями: ${(data?.errors || []).slice(0, 2).join('; ')}`
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const runSync = async (initialBulk: boolean, forcePrimaryDump = false) => {
    setBusyAction(forcePrimaryDump ? 'dump' : initialBulk ? 'bulk' : 'sync');
    try {
      const res = await fetch('/api/system-admin/db-mirror/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initialBulk, forcePrimaryDump }),
      });
      const data = await res.json();
      await loadAll();
      onTablesUpdated?.();
      if (data?.skipped) {
        onSuccess?.(data.reason || 'Синхронизация пропущена (одна из баз недоступна)');
      } else if (data?.success) {
        const synced =
          (data.outboxSync?.mirrorToPrimary?.synced || 0) +
          (data.outboxSync?.primaryToMirror?.synced || 0);
        const bulkTotal =
          (data.bulkSync?.primaryToMirrorRows || 0) + (data.bulkSync?.mirrorToPrimaryRows || 0);
        onSuccess?.(
          `Синхронизация выполнена: событий ${synced}${bulkTotal > 0 ? `, перенесено строк ${bulkTotal}` : ''}`
        );
      } else {
        onSuccess?.(`Ошибка синхронизации: ${(data?.errors || []).slice(0, 2).join('; ')}`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDdlDecision = async (id: string, decision: 'approve' | 'skip') => {
    setBusyAction(`${decision}_${id}`);
    try {
      const res = await fetch(`/api/system-admin/db-mirror/schema-logs/${encodeURIComponent(id)}/${decision}`, {
        method: 'POST',
      });
      const data = await res.json();
      await loadAll();
      onTablesUpdated?.();
      if (data?.success) {
        onSuccess?.(decision === 'approve' ? 'Миграция применена' : 'Миграция пропущена');
      } else {
        onSuccess?.(data?.error || 'Не удалось выполнить действие');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const env = status?.environment;
  const primary = status?.primary;
  const mirror = status?.mirror;

  return (
    <div className="space-y-5 text-sm">
      {/* Header & Controls */}
      <div className={`p-4 sm:p-6 rounded-3xl ${cardClass}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className={`text-lg sm:text-xl font-bold flex items-center gap-2 ${headingTextClass}`}>
              <ArrowLeftRight size={20} className="shrink-0" />
              <span>Зеркалирование PostgreSQL (db ↔ db2) и триггеры миграции</span>
            </h2>
            <p className={`text-sm ${mutedTextClass} break-words`}>
              Основной деплой работает с российской базой «raport» (db.pro-talk.ru по 152-ФЗ), а среда Google AI Studio — с зеркалом «revozor2» (db2.pro-talk.ru).
            </p>
            {env && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className={`px-3 py-1 rounded-xl border text-sm font-semibold ${subtleBorderClass}`}>
                  Активный контур: {env.activeTarget === 'mirror' ? 'Зеркало Google AI Studio (revozor2)' : 'Основная база РФ (raport)'}
                </span>
                <span className={`px-3 py-1 rounded-xl border text-sm ${subtleBorderClass}`}>
                  Эндпоинт: {env.activeProxyUrl}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading || Boolean(busyAction)}
              className={`px-4 py-2.5 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${outlineButtonClass}`}
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              <span>Обновить</span>
            </button>

            <button
              type="button"
              onClick={() => void runProvision()}
              disabled={Boolean(busyAction)}
              className={`px-4 py-2.5 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${outlineButtonClass}`}
            >
              <Zap size={16} />
              <span>{busyAction === 'provision' ? 'Настройка db2...' : 'Инициализировать db2 и триггеры'}</span>
            </button>

            <button
              type="button"
              onClick={() => void runSync(false)}
              disabled={Boolean(busyAction)}
              className={`px-4 py-2.5 rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${goldButtonClass}`}
            >
              <Play size={16} />
              <span>{busyAction === 'sync' ? 'Синхронизация...' : 'Синхронизировать очередь'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setConfirmModal({
                  title: 'Полная двусторонняя сверка всех таблиц',
                  message:
                    'Будут сверены схемы, функции, триггеры и перенесены отсутствующие или более свежие записи между базами «raport» (db) и «revozor2» (db2) по принципу последнего обновления.',
                  action: () => runSync(true, false),
                })
              }
              disabled={Boolean(busyAction)}
              className={`px-4 py-2.5 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${outlineButtonClass}`}
            >
              <ShieldCheck size={16} />
              <span>{busyAction === 'bulk' ? 'Сверка...' : 'Полная сверка всех строк'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setConfirmModal({
                  title: 'Перенос полного дампа db → db2',
                  message:
                    'Синхронизирует схему, функции и триггеры, а также перезапишет отличающиеся исторические строки в зеркале «revozor2» (db2) эталонными данными из «raport» (db).',
                  action: () => runSync(true, true),
                })
              }
              disabled={Boolean(busyAction)}
              className={`px-4 py-2.5 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${outlineButtonClass}`}
            >
              <Database size={16} />
              <span>{busyAction === 'dump' ? 'Перенос дампа...' : 'Полный дамп db → db2'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Dual Node Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={`p-4 sm:p-5 rounded-3xl space-y-3 ${cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className={`text-base font-bold flex items-center gap-2 ${headingTextClass}`}>
              <Server size={18} />
              <span>Основная база РФ: raport (db.pro-talk.ru)</span>
            </h3>
            <span className={`px-2.5 py-1 rounded-xl border text-sm font-semibold ${subtleBorderClass}`}>
              {primary?.reachable ? (
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={15} /> Доступна ({primary.latencyMs} мс)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-rose-500">
                  <AlertCircle size={15} /> Недоступна из текущей среды
                </span>
              )}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Таблиц в схеме</div>
              <div className="text-base font-bold">{primary?.tablesCount ?? '—'}</div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Триггеров захвата</div>
              <div className="text-base font-bold">{status?.triggers?.primarySqlTriggersCount ?? 0}</div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Очередь outbox</div>
              <div className="text-base font-bold">{primary?.pendingOutbox ?? 0}</div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Функции / триггеры БД</div>
              <div className="text-base font-bold">
                {primary?.customFunctionsCount ?? 0} / {primary?.customTriggersCount ?? 0}
              </div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Событийный триггер схемы</div>
              <div className="text-base font-bold">
                {primary?.ddlEventTriggerActive ? 'Активен' : 'Не установлен'}
              </div>
            </div>
          </div>
        </div>

        <div className={`p-4 sm:p-5 rounded-3xl space-y-3 ${cardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className={`text-base font-bold flex items-center gap-2 ${headingTextClass}`}>
              <Database size={18} />
              <span>Зеркало Google AI Studio: revozor2 (db2)</span>
            </h3>
            <span className={`px-2.5 py-1 rounded-xl border text-sm font-semibold ${subtleBorderClass}`}>
              {mirror?.reachable ? (
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={15} /> Доступна ({mirror.latencyMs} мс)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-rose-500">
                  <AlertCircle size={15} /> Недоступна
                </span>
              )}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Таблиц в схеме</div>
              <div className="text-base font-bold">{mirror?.tablesCount ?? '—'}</div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Триггеров захвата</div>
              <div className="text-base font-bold">{status?.triggers?.mirrorSqlTriggersCount ?? 0}</div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Очередь outbox</div>
              <div className="text-base font-bold">{mirror?.pendingOutbox ?? 0}</div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Последняя синхронизация</div>
              <div className="text-sm font-semibold break-words">
                {mirror?.lastSyncAt ? new Date(mirror.lastSyncAt).toLocaleString('ru-RU') : 'Ожидает запуска на сервере'}
              </div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Функции / триггеры БД</div>
              <div className="text-base font-bold">
                {mirror?.customFunctionsCount ?? 0} / {mirror?.customTriggersCount ?? 0}
              </div>
            </div>
            <div className={`p-3 rounded-2xl border ${subtleBorderClass}`}>
              <div className={mutedTextClass}>Событийный триггер схемы</div>
              <div className="text-base font-bold">
                {mirror?.ddlEventTriggerActive ? 'Активен' : 'Не установлен'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edge Functions & Cron jobs on db2 */}
      <div className={`p-4 sm:p-5 rounded-3xl space-y-3 ${cardClass}`}>
        <h3 className={`text-base font-bold flex items-center gap-2 ${headingTextClass}`}>
          <Clock size={18} />
          <span>Инфраструктура db2 (Edge-функции и Cron-вебхуки)</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={`p-3.5 rounded-2xl border space-y-2 ${subtleBorderClass}`}>
            <div className={`font-bold ${headingTextClass}`}>
              Edge-функции ({status?.db2Management?.edgeFunctions?.length || 0})
            </div>
            {(status?.db2Management?.edgeFunctions || []).length === 0 ? (
              <div className={mutedTextClass}>Нет развернутых функций — нажмите «Инициализировать db2 и триггеры».</div>
            ) : (
              (status?.db2Management?.edgeFunctions || []).map((fn: any, idx: number) => (
                <div key={fn.id || fn.slug || idx} className={`p-2.5 rounded-xl border ${subtleBorderClass} flex items-center justify-between gap-2 flex-wrap`}>
                  <span className="font-semibold">{fn.name || fn.slug} ({fn.slug})</span>
                  <span>{fn.enabled === false ? 'Отключена' : 'Активна'}</span>
                </div>
              ))
            )}
          </div>

          <div className={`p-3.5 rounded-2xl border space-y-2 ${subtleBorderClass}`}>
            <div className={`font-bold ${headingTextClass}`}>
              Cron-задачи db2 ({status?.db2Management?.cronJobs?.length || 0})
            </div>
            {(status?.db2Management?.cronJobs || []).length === 0 ? (
              <div className={mutedTextClass}>Задачи не настроены — нажмите «Инициализировать db2 и триггеры».</div>
            ) : (
              (status?.db2Management?.cronJobs || []).map((c: any, idx: number) => (
                <div key={c.id || c.name || idx} className={`p-2.5 rounded-xl border ${subtleBorderClass} space-y-1`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold">{c.name}</span>
                    <span>{c.cronExpression} · {c.enabled === false ? 'Выкл' : 'Вкл'}</span>
                  </div>
                  <div className={`text-sm break-all ${mutedTextClass}`}>{c.actionType}: {c.actionPayload}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Subview Switcher (Mobile vertical / wrapped bubbles without horizontal scroll) */}
      <div className={`p-4 sm:p-5 rounded-3xl space-y-4 ${cardClass}`}>
        <div className="flex flex-col sm:flex-row flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveSubView('tables')}
            className={`px-4 py-2 rounded-2xl font-semibold cursor-pointer transition-all ${
              activeSubView === 'tables' ? goldButtonClass : outlineButtonClass
            }`}
          >
            Сверка таблиц ({status?.tableComparison?.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubView('outbox')}
            className={`px-4 py-2 rounded-2xl font-semibold cursor-pointer transition-all ${
              activeSubView === 'outbox' ? goldButtonClass : outlineButtonClass
            }`}
          >
            Очередь изменений outbox ({outboxRows.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubView('ddl')}
            className={`px-4 py-2 rounded-2xl font-semibold cursor-pointer transition-all ${
              activeSubView === 'ddl' ? goldButtonClass : outlineButtonClass
            }`}
          >
            Журнал миграций схемы ({schemaLogs.length})
          </button>
        </div>

        {activeSubView === 'tables' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {(status?.tableComparison || []).map((item) => (
              <div key={item.table} className={`p-3 rounded-2xl border ${subtleBorderClass} space-y-1`}>
                <div className={`font-bold break-all ${headingTextClass}`}>{item.table}</div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className={mutedTextClass}>raport: {item.primaryRows ?? '—'}</span>
                  <span className={mutedTextClass}>revozor2: {item.mirrorRows ?? '—'}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeSubView === 'outbox' && (
          <div className="space-y-2.5">
            {outboxRows.length === 0 ? (
              <div className={mutedTextClass}>Очередь событий пока пуста.</div>
            ) : (
              outboxRows.map((row) => (
                <div key={row.seq_id} className={`p-3 rounded-2xl border ${subtleBorderClass} space-y-1`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`font-bold ${headingTextClass}`}>
                      #{row.seq_id} · {row.origin_db} · {row.table_name} ({row.op})
                    </span>
                    <span className="font-semibold">{row.status}</span>
                  </div>
                  <div className={`text-sm break-all ${mutedTextClass}`}>{row.pk_values_json}</div>
                  {row.last_error && <div className="text-sm text-rose-500 break-words">{row.last_error}</div>}
                </div>
              ))
            )}
          </div>
        )}

        {activeSubView === 'ddl' && (
          <div className="space-y-2.5">
            {schemaLogs.length === 0 ? (
              <div className={mutedTextClass}>Журнал миграций схемы пока пуст.</div>
            ) : (
              schemaLogs.map((row) => (
                <div key={row.id} className={`p-3.5 rounded-2xl border ${subtleBorderClass} space-y-2`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`font-bold ${headingTextClass}`}>
                      {row.origin_db} · {row.table_name || 'схема'}
                    </span>
                    <span className="font-semibold">{row.status}</span>
                  </div>
                  <pre className={`text-sm whitespace-pre-wrap break-all font-mono ${mutedTextClass}`}>
                    {row.ddl_sql}
                  </pre>
                  {row.last_error && <div className="text-sm text-rose-500 break-words">{row.last_error}</div>}
                  {(row.status === 'needs_approval' || row.status === 'error' || row.status === 'pending') && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmModal({
                            title: 'Подтверждение миграции схемы',
                            message: `Выполнить миграцию «${row.id}» на второй узел базы данных?`,
                            action: () => handleDdlDecision(row.id, 'approve'),
                          })
                        }
                        className={`px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer ${goldButtonClass}`}
                      >
                        Применить миграцию
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDdlDecision(row.id, 'skip')}
                        className={`px-3.5 py-1.5 rounded-xl font-semibold cursor-pointer ${outlineButtonClass}`}
                      >
                        Пропустить
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Custom Transparent Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md">
          <div
            className={`w-full max-w-md rounded-3xl p-6 space-y-4 border ${
              isDarkTheme
                ? 'bg-[#1A0F02]/80 border-[#E7C768]/60 text-white shadow-[0_0_36px_rgba(244,238,142,0.28)]'
                : 'bg-[#FFFBF5]/85 border-amber-900/40 text-amber-950 shadow-2xl'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h4 className={`text-base font-bold ${headingTextClass}`}>{confirmModal.title}</h4>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="p-1.5 rounded-xl cursor-pointer"
                aria-label="Закрыть"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-sm leading-relaxed">{confirmModal.message}</p>
            <div className="flex flex-col sm:flex-row justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className={`px-4 py-2 rounded-xl font-semibold cursor-pointer ${outlineButtonClass}`}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmModal.action;
                  setConfirmModal(null);
                  await fn();
                }}
                className={`px-4 py-2 rounded-xl font-bold cursor-pointer ${goldButtonClass}`}
              >
                Подтвердить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
