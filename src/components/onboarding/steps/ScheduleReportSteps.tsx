import React, { useState, useEffect } from 'react';
import { Sparkles, Calendar, FileText, BellRing, Check, Loader2, Trash2, Pause, Play, Send } from 'lucide-react';
import { OnboardingPayload, StepDefinition } from '../types';
import { AudioField } from '../../voice/AudioField';
import { MiniAudioField } from '../../voice/MiniAudioField';
import { useOnboardingStore } from '../../../store/useOnboardingStore';
import { filterActiveEmployees } from '../../../utils/filters/employeeFilters';
import { TelegramGroupSetupCard } from '../shared/TelegramGroupSetupCard';

interface StepProps {
  step: StepDefinition;
  data: OnboardingPayload;
  isLightTheme: boolean;
  onJumpToTab: (tabId: string) => void;
}

const REPORT_DEST_LABELS: Record<string, string> = {
  employee_direct: 'Лично автору рапорта (ЛС)',
  director: 'Руководителю в личные сообщения',
  direct: 'Конкретному сотруднику в Telegram',
  group: 'В групповой чат Telegram',
  channel: 'В Telegram-канал',
};

export const ScheduleReportSteps: React.FC<StepProps> = ({ step, data, isLightTheme }) => {
  const { runAiAction, isProcessingAi } = useOnboardingStore();
  const userId = data.user_id;
  const mySched = data.context.mySchedule || {};
  const reportTemplates = data.context.reportTemplates || [];
  const reportRules = data.context.reportRules || [];
  const savedChats = data.context.savedChats || [];
  const activeEmployees = filterActiveEmployees(data.context.employees || []);

  const [schedPrompt, setSchedPrompt] = useState('');
  const [pattern, setPattern] = useState<string>(mySched.pattern_type || '5/2');
  const [workStart, setWorkStart] = useState<string>(mySched.default_work_start || '09:00');
  const [workEnd, setWorkEnd] = useState<string>(mySched.default_work_end || '18:00');

  const [reportPrompt, setReportPrompt] = useState('');
  const [reportTitle, setReportTitle] = useState('Ежедневный рапорт смены');
  const [deadlineTime, setDeadlineTime] = useState('18:00');

  // Step 8: full Cabinet parity for report routing rules
  const [ruleTitle, setRuleTitle] = useState('Авто-доставка рапортов руководителю');
  const [templateScope, setTemplateScope] = useState<'all' | 'specific'>('all');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(reportTemplates[0]?.id || '');
  const [destType, setDestType] = useState<'employee_direct' | 'director' | 'direct' | 'group' | 'channel'>('director');
  const [reportFormat, setReportFormat] = useState<'full' | 'brief'>('full');
  const [targetUserId, setTargetUserId] = useState<string>(activeEmployees[0]?.id || '');
  const [targetChatId, setTargetChatId] = useState<string>(savedChats[0]?.chat_id || '');
  const [sendOnSubmit, setSendOnSubmit] = useState(true);
  const [sendReminder, setSendReminder] = useState(true);
  const [reminder15mTg, setReminder15mTg] = useState(true);
  const [overdue15mTg, setOverdue15mTg] = useState(true);
  const [reviewRequestTg, setReviewRequestTg] = useState(true);
  const [reviewResultTg, setReviewResultTg] = useState(true);
  const [sendTelegram, setSendTelegram] = useState(true);
  const [notifyInapp, setNotifyInapp] = useState(true);
  const [testNotice, setTestNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedTemplateId && reportTemplates.length > 0) {
      setSelectedTemplateId(reportTemplates[0].id);
    }
  }, [reportTemplates, selectedTemplateId]);

  useEffect(() => {
    if (!targetChatId && savedChats.length > 0) {
      setTargetChatId(savedChats[0].chat_id);
    }
  }, [savedChats, targetChatId]);

  useEffect(() => {
    if (!targetUserId && activeEmployees.length > 0) {
      setTargetUserId(String(activeEmployees[0].id));
    }
  }, [activeEmployees, targetUserId]);

  const cardClass = isLightTheme
    ? 'rounded-2xl border border-amber-700/35 bg-[#FFFBF5]/85 p-4 text-amber-950'
    : 'rounded-2xl border border-[#E7C768]/35 bg-[#1A0F02]/55 p-4 text-amber-100';

  const inputClass = isLightTheme
    ? 'w-full rounded-xl border border-amber-700/40 bg-[#FFFBF5]/90 px-3.5 py-2.5 text-sm text-amber-950 placeholder-amber-900/45 focus:outline-none focus:border-amber-800'
    : 'w-full rounded-xl border border-[#E7C768]/35 bg-[#140A01]/65 px-3.5 py-2.5 text-sm text-white placeholder-amber-200/35 focus:outline-none focus:border-[#F4EE8E]';

  const checkCardClass = isLightTheme
    ? 'flex items-center gap-2.5 cursor-pointer p-2.5 rounded-xl border border-amber-700/30 bg-amber-100/35 text-sm'
    : 'flex items-center gap-2.5 cursor-pointer p-2.5 rounded-xl border border-[#E7C768]/25 bg-[#140A01]/40 text-sm';

  // STEP: SCHEDULES / SCHEDULE
  if (step.id === 'schedules' || step.id === 'schedule') {
    return (
      <div className="space-y-4 w-full min-w-0">
        <div className={cardClass}>
          <div className="flex flex-wrap gap-2 mb-4">
            {['5/2', '2/2', '3/3', '6/1'].map((pat) => (
              <button
                key={pat}
                type="button"
                onClick={() => setPattern(pat)}
                className={`px-4 py-2 rounded-xl border text-sm font-bold cursor-pointer transition-all ${
                  pattern === pat
                    ? 'bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 border-amber-400 shadow'
                    : isLightTheme
                    ? 'border-amber-700/40 text-amber-950 hover:bg-amber-100'
                    : 'border-[#E7C768]/35 text-amber-100 hover:bg-amber-400/10'
                }`}
              >
                Режим {pat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm font-bold mb-1.5">Начало смены</label>
              <input type="time" value={workStart} onChange={(e) => setWorkStart(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">Окончание смены</label>
              <input type="time" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} className={inputClass} />
            </div>
          </div>

          <AudioField
            label="Или продиктуйте график голосом для ИИ-диспетчера"
            value={schedPrompt}
            onChange={setSchedPrompt}
            placeholder={step.voicePlaceholder}
            isLightTheme={isLightTheme}
            compactVoiceButton={true}
            minHeight="120px"
          />

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isProcessingAi}
              onClick={() =>
                runAiAction(userId, step.id, {
                  action: schedPrompt.trim() ? 'ai_generate' : 'save',
                  input: schedPrompt,
                  payload: { pattern_type: pattern, work_start: workStart, work_end: workEnd },
                })
              }
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-sm shadow-md hover:brightness-105 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isProcessingAi ? <Loader2 size={16} className="animate-spin" /> : schedPrompt.trim() ? <Sparkles size={16} /> : <Calendar size={16} />}
              <span>{schedPrompt.trim() ? (step.aiButtonLabel || 'Применить через ИИ') : 'Сохранить график смен'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // STEP: REPORTS (DIRECTOR)
  if (step.id === 'reports') {
    return (
      <div className="space-y-4 w-full min-w-0">
        <div className={cardClass}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <MiniAudioField
              label="Название шаблона отчета"
              value={reportTitle}
              onChange={setReportTitle}
              placeholder="Ежедневный рапорт"
              isLightTheme={isLightTheme}
              showPlayer={false}
            />
            <div>
              <label className="block text-sm font-bold mb-1.5">Дедлайн сдачи</label>
              <input type="time" value={deadlineTime} onChange={(e) => setDeadlineTime(e.target.value)} className={inputClass} />
            </div>
          </div>

          <AudioField
            label="Надиктуйте голосом, что сотрудники должны писать в рапорте — ИИ создаст поля"
            value={reportPrompt}
            onChange={setReportPrompt}
            placeholder={step.voicePlaceholder}
            isLightTheme={isLightTheme}
            compactVoiceButton={true}
            minHeight="130px"
          />

          <div className="mt-3">
            <button
              type="button"
              disabled={isProcessingAi}
              onClick={() =>
                runAiAction(userId, 'reports', {
                  action: 'ai_generate',
                  input: reportPrompt,
                  payload: { title: reportTitle, deadline_time: deadlineTime },
                })
              }
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-sm shadow-md hover:brightness-105 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isProcessingAi ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
              <span>{step.aiButtonLabel}</span>
            </button>
          </div>
        </div>

        <div className={cardClass}>
          <div className="text-sm font-bold flex items-center gap-2 mb-2.5">
            <FileText size={16} />
            <span>Активные шаблоны отчетов ({reportTemplates.length})</span>
          </div>
          {reportTemplates.length === 0 ? (
            <p className="text-sm opacity-80">Шаблоны еще не созданы.</p>
          ) : (
            <div className="space-y-2">
              {reportTemplates.map((t: any) => (
                <div key={t.id} className={`rounded-xl border p-3 text-sm ${isLightTheme ? 'border-amber-700/30 bg-amber-100/40' : 'border-[#E7C768]/25 bg-[#140A01]/40'}`}>
                  <div className="font-bold break-words">{t.title}</div>
                  <div className="text-sm opacity-80 mt-0.5">Дедлайн: {t.deadline_time || '18:00'}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // STEP: REPORT RULES
  const handleSendTestRule = async (rule: any) => {
    const target = rule.target_chat_id || data.context.user?.telegram_id || '';
    if (!target) {
      setTestNotice('Укажите Telegram ID в профиле или выберите группу/канал для отправки теста.');
      return;
    }
    try {
      const res = await fetch('/api/telegram/send-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: target,
          text: `🔔 Тестовая проверка правила рапортов «${rule.title}».\nМаршрутизация в Telegram настроена и активна.`,
        }),
      });
      const json = await res.json();
      setTestNotice(res.ok && json.success ? `Тестовое сообщение отправлено (${target}).` : json.error || 'Не удалось отправить тест.');
    } catch {
      setTestNotice('Ошибка сети при проверке Telegram.');
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <div className={cardClass}>
        <div className="space-y-4">
          <MiniAudioField
            label="Название правила уведомлений *"
            value={ruleTitle}
            onChange={setRuleTitle}
            placeholder="Отправка рапортов директору и в группу отдела"
            isLightTheme={isLightTheme}
            showPlayer={false}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-1.5">Охват шаблонов рапортов</label>
              <select
                value={templateScope}
                onChange={(e) => setTemplateScope(e.target.value as 'all' | 'specific')}
                className={inputClass}
              >
                <option value="all" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                  Все рапорты компании ({reportTemplates.length})
                </option>
                <option value="specific" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                  Конкретный шаблон рапорта
                </option>
              </select>
            </div>

            {templateScope === 'specific' && (
              <div>
                <label className="block text-sm font-bold mb-1.5">Выберите шаблон рапорта</label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className={inputClass}
                >
                  {reportTemplates.length === 0 ? (
                    <option value="">Шаблоны не созданы</option>
                  ) : (
                    reportTemplates.map((t: any) => (
                      <option key={t.id} value={t.id} className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                        {t.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold mb-1.5">Куда отправлять уведомления</label>
              <select
                value={destType}
                onChange={(e) => setDestType(e.target.value as any)}
                className={inputClass}
              >
                <option value="director" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Лично руководителю (ЛС)</option>
                <option value="employee_direct" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Лично автору рапорта (ЛС)</option>
                <option value="direct" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Конкретному сотруднику в Telegram</option>
                <option value="group" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>В групповой чат Telegram</option>
                <option value="channel" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>В Telegram-канал</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-bold mb-1.5">Формат сообщения</label>
              <select
                value={reportFormat}
                onChange={(e) => setReportFormat(e.target.value as 'full' | 'brief')}
                className={inputClass}
              >
                <option value="full" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Полный рапорт с показателями</option>
                <option value="brief" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Краткая сводка + оценка ИИ</option>
              </select>
            </div>

            {destType === 'direct' && (
              <div className="sm:col-span-2">
                <label className="block text-sm font-bold mb-1.5">Получатель из команды</label>
                <select
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className={inputClass}
                >
                  {activeEmployees.map((emp: any) => (
                    <option key={emp.id} value={emp.id} className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                      {emp.name} ({emp.position || emp.role || 'Сотрудник'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(destType === 'group' || destType === 'channel') && (
              <div className="sm:col-span-2">
                <label className="block text-sm font-bold mb-1.5">Выберите привязанный чат / группу</label>
                <select
                  value={targetChatId}
                  onChange={(e) => setTargetChatId(e.target.value)}
                  className={inputClass}
                >
                  <option value="">-- Выберите или привяжите чат ниже --</option>
                  {savedChats.map((c: any) => (
                    <option key={c.id} value={c.chat_id} className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                      {c.title || c.chat_id} ({c.chat_id})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Event Triggers Grid */}
          <div className="space-y-2 pt-2 border-t border-amber-500/20">
            <div className="text-sm font-bold">События и каналы доставки</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className={checkCardClass}>
                <input type="checkbox" checked={sendOnSubmit} onChange={(e) => setSendOnSubmit(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>При сдаче рапорта сотрудником</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={sendReminder} onChange={(e) => setSendReminder(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Напоминания о дедлайне рапорта</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={reminder15mTg} onChange={(e) => setReminder15mTg(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Предупреждение за 15 мин до срока</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={overdue15mTg} onChange={(e) => setOverdue15mTg(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Уведомление о просрочке (+15 мин)</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={reviewRequestTg} onChange={(e) => setReviewRequestTg(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Запрос проверки руководителем</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={reviewResultTg} onChange={(e) => setReviewResultTg(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Результат и оценка ИИ / руководителя</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={sendTelegram} onChange={(e) => setSendTelegram(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Отправлять в Telegram</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={notifyInapp} onChange={(e) => setNotifyInapp(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Уведомления внутри кабинета</span>
              </label>
            </div>
          </div>

          <button
            type="button"
            disabled={isProcessingAi || !ruleTitle.trim() || ((destType === 'group' || destType === 'channel') && !targetChatId)}
            onClick={() =>
              runAiAction(userId, 'report_rules', {
                action: 'save',
                payload: {
                  title: ruleTitle.trim(),
                  template_ids: templateScope === 'specific' && selectedTemplateId ? [selectedTemplateId] : ['all'],
                  destination_type: destType,
                  report_format: reportFormat,
                  target_user_id: destType === 'direct' ? targetUserId : undefined,
                  target_chat_id: destType === 'group' || destType === 'channel' ? targetChatId : undefined,
                  send_on_submit: sendOnSubmit,
                  send_reminder: sendReminder,
                  reminder_15m_tg: reminder15mTg,
                  overdue_15m_tg: overdue15mTg,
                  review_request_tg: reviewRequestTg,
                  review_result_tg: reviewResultTg,
                  send_telegram: sendTelegram,
                  notify_inapp: notifyInapp,
                },
              })
            }
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-sm shadow-md hover:brightness-105 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isProcessingAi ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            <span>Сохранить правило рапортов</span>
          </button>
        </div>
      </div>

      {/* Group/Channel setup with instructions */}
      <TelegramGroupSetupCard
        userId={userId}
        savedChats={savedChats}
        isLightTheme={isLightTheme}
        selectedChatId={targetChatId}
        onSelectChat={(chatId) => {
          setTargetChatId(chatId);
          if (destType !== 'group' && destType !== 'channel') {
            setDestType('group');
          }
        }}
        title="Подключить группу / канал Telegram для отчетов"
      />

      {testNotice && (
        <div className={`rounded-xl border px-3.5 py-2.5 text-sm break-words ${
          isLightTheme ? 'border-amber-700/40 bg-amber-100/70 text-amber-950' : 'border-[#E7C768]/45 bg-amber-500/10 text-[#F4EE8E]'
        }`}>
          {testNotice}
        </div>
      )}

      {/* Existing reportRules with toggle, test ping, delete */}
      <div className={cardClass}>
        <div className="text-sm font-bold flex items-center gap-2 mb-2.5">
          <BellRing size={16} />
          <span>Активные правила рапортов ({reportRules.length})</span>
        </div>
        {reportRules.length === 0 ? (
          <p className="text-sm opacity-80">Правил маршрутизации пока нет.</p>
        ) : (
          <div className="space-y-2.5">
            {reportRules.map((r: any) => {
              const isActive = r.is_active !== 0 && r.is_active !== false;
              return (
                <div key={r.id} className={`rounded-xl border p-3 text-sm flex flex-wrap items-center justify-between gap-2 ${isLightTheme ? 'border-amber-700/30 bg-amber-100/40' : 'border-[#E7C768]/25 bg-[#140A01]/40'}`}>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold break-words">
                      {r.title} · <span className="opacity-80 font-normal">{isActive ? 'Активно' : 'На паузе'}</span>
                    </div>
                    <div className="text-sm opacity-80 break-words mt-0.5">
                      {REPORT_DEST_LABELS[r.destination_type] || r.destination_type}
                      {r.target_title ? ` → ${r.target_title}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSendTestRule(r)}
                      className={`p-2 rounded-lg border text-sm cursor-pointer ${isLightTheme ? 'border-amber-700/40 text-amber-950 hover:bg-amber-200/60' : 'border-[#E7C768]/40 text-[#F4EE8E] hover:bg-amber-400/10'}`}
                      title="Отправить тест-сообщение"
                    >
                      <Send size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={isProcessingAi}
                      onClick={() =>
                        runAiAction(userId, 'report_rules', {
                          action: 'toggle',
                          payload: { rule_id: r.id, is_active: !isActive },
                        })
                      }
                      className={`p-2 rounded-lg border text-sm cursor-pointer ${isLightTheme ? 'border-amber-700/40 text-amber-950 hover:bg-amber-200/60' : 'border-[#E7C768]/40 text-[#F4EE8E] hover:bg-amber-400/10'}`}
                      title={isActive ? 'Поставить на паузу' : 'Активировать'}
                    >
                      {isActive ? <Pause size={14} /> : <Play size={14} />}
                    </button>
                    <button
                      type="button"
                      disabled={isProcessingAi}
                      onClick={() =>
                        runAiAction(userId, 'report_rules', {
                          action: 'delete',
                          payload: { rule_id: r.id },
                        })
                      }
                      className="p-2 rounded-lg border border-red-500/35 text-red-500 dark:text-red-300 hover:bg-red-500/15 cursor-pointer disabled:opacity-50"
                      title="Удалить правило"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
