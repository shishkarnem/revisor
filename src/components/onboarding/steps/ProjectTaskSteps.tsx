import React, { useState, useEffect } from 'react';
import { Sparkles, FolderKanban, ListChecks, ShieldAlert, Check, Loader2, Trash2, Pause, Play, Send } from 'lucide-react';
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

const TASK_DEST_LABELS: Record<string, string> = {
  employee_direct: 'Исполнителю задачи в ЛС',
  manager_direct: 'Руководителю проекта в ЛС',
  project_chat: 'В проектный чат / группу',
  custom_chat: 'В проверенный канал или группу компании',
  specific_employee: 'Конкретному сотруднику компании',
};

export const ProjectTaskSteps: React.FC<StepProps> = ({ step, data, isLightTheme }) => {
  const { runAiAction, isProcessingAi } = useOnboardingStore();
  const userId = data.user_id;
  const projects = data.context.projects || [];
  const tasks = data.context.tasks || [];
  const taskRules = data.context.taskRules || [];
  const savedChats = data.context.savedChats || [];
  const employees = filterActiveEmployees(data.context.employees || []);

  const [projectTitle, setProjectTitle] = useState('');
  const [projectPrompt, setProjectPrompt] = useState('');

  const [selectedProjId, setSelectedProjId] = useState(projects[0]?.id || '');
  const [selectedExecId, setSelectedExecId] = useState(employees[0]?.id || userId);
  const [tasksPrompt, setTasksPrompt] = useState('');

  // Step 11: full Revisor task_routing_rules parity
  const [ruleTitle, setRuleTitle] = useState('Контроль сроков и проверка задач ИИ');
  const [projectScope, setProjectScope] = useState<'all' | 'specific'>('all');
  const [ruleProjectId, setRuleProjectId] = useState(projects[0]?.id || '');
  const [destType, setDestType] = useState<'employee_direct' | 'manager_direct' | 'project_chat' | 'custom_chat' | 'specific_employee'>('manager_direct');
  const [reportFormat, setReportFormat] = useState<'brief' | 'full'>('brief');
  const [targetUserId, setTargetUserId] = useState<string>(employees[0]?.id || '');
  const [targetChatId, setTargetChatId] = useState<string>(savedChats[0]?.chat_id || '');
  const [sendOnCreate, setSendOnCreate] = useState(true);
  const [sendOnSubmit, setSendOnSubmit] = useState(true);
  const [reminderDeadlineTg, setReminderDeadlineTg] = useState(true);
  const [overdueTg, setOverdueTg] = useState(true);
  const [reviewResultTg, setReviewResultTg] = useState(true);
  const [sendTelegram, setSendTelegram] = useState(true);
  const [notifyInapp, setNotifyInapp] = useState(true);
  const [testNotice, setTestNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedProjId && projects.length > 0) setSelectedProjId(projects[0].id);
    if (!ruleProjectId && projects.length > 0) setRuleProjectId(projects[0].id);
  }, [projects, selectedProjId, ruleProjectId]);

  useEffect(() => {
    if (employees.length > 0) {
      if (!employees.some((e: any) => String(e.id) === String(selectedExecId))) {
        setSelectedExecId(String(employees[0].id));
      }
      if (!targetUserId || !employees.some((e: any) => String(e.id) === String(targetUserId))) {
        setTargetUserId(String(employees[0].id));
      }
    }
  }, [employees, selectedExecId, targetUserId]);

  useEffect(() => {
    if (!targetChatId && savedChats.length > 0) {
      setTargetChatId(savedChats[0].chat_id);
    }
  }, [savedChats, targetChatId]);

  const cardClass = isLightTheme
    ? 'rounded-2xl border border-amber-700/35 bg-[#FFFBF5]/85 p-4 text-amber-950'
    : 'rounded-2xl border border-[#E7C768]/35 bg-[#1A0F02]/55 p-4 text-amber-100';

  const inputClass = isLightTheme
    ? 'w-full rounded-xl border border-amber-700/40 bg-[#FFFBF5]/90 px-3.5 py-2.5 text-sm text-amber-950 placeholder-amber-900/45 focus:outline-none focus:border-amber-800'
    : 'w-full rounded-xl border border-[#E7C768]/35 bg-[#140A01]/65 px-3.5 py-2.5 text-sm text-white placeholder-amber-200/35 focus:outline-none focus:border-[#F4EE8E]';

  const checkCardClass = isLightTheme
    ? 'flex items-center gap-2.5 cursor-pointer p-2.5 rounded-xl border border-amber-700/30 bg-amber-100/35 text-sm'
    : 'flex items-center gap-2.5 cursor-pointer p-2.5 rounded-xl border border-[#E7C768]/25 bg-[#140A01]/40 text-sm';

  // STEP: PROJECTS
  if (step.id === 'projects') {
    return (
      <div className="space-y-4 w-full min-w-0">
        <div className={cardClass}>
          <div className="mb-4">
            <MiniAudioField
              label="Краткое название проекта (до 20 символов, или оставьте пустым для ИИ)"
              value={projectTitle}
              onChange={(val) => setProjectTitle(val.slice(0, 20))}
              placeholder="Например: Запуск продаж"
              isLightTheme={isLightTheme}
              showPlayer={false}
            />
          </div>

          <AudioField
            label="Расскажите о проекте голосом или текстом — ИИ сформулирует цели и паспорт"
            value={projectPrompt}
            onChange={setProjectPrompt}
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
                runAiAction(userId, 'projects', {
                  action: 'ai_generate',
                  input: projectPrompt,
                  payload: { title: projectTitle, description: projectPrompt },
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
            <FolderKanban size={16} />
            <span>Проекты компании ({projects.length})</span>
          </div>
          {projects.length === 0 ? (
            <p className="text-sm opacity-80">Пока нет созданных проектов.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {projects.map((p: any) => (
                <div key={p.id} className={`rounded-xl border p-3 text-sm ${isLightTheme ? 'border-amber-700/30 bg-amber-100/40' : 'border-[#E7C768]/25 bg-[#140A01]/40'}`}>
                  <div className="font-bold break-words">{p.title}</div>
                  <div className="text-sm opacity-80 mt-0.5 break-words">{p.startDate} — {p.endDate}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // STEP: TASKS
  if (step.id === 'tasks') {
    const selectedExec = employees.find((e: any) => String(e.id) === String(selectedExecId));
    return (
      <div className="space-y-4 w-full min-w-0">
        <div className={cardClass}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm font-bold mb-1.5">Проект для задач</label>
              <select value={selectedProjId} onChange={(e) => setSelectedProjId(e.target.value)} className={inputClass}>
                {projects.length === 0 ? (
                  <option value="" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Общая задача (без проекта)</option>
                ) : (
                  projects.map((p: any) => (
                    <option key={p.id} value={p.id} className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                      {p.title}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold mb-1.5">Исполнитель</label>
              <select value={selectedExecId} onChange={(e) => setSelectedExecId(e.target.value)} className={inputClass}>
                {employees.length === 0 ? (
                  <option value={userId} className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Я сам</option>
                ) : (
                  employees.map((emp: any) => (
                    <option key={emp.id} value={emp.id} className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                      {emp.name} ({emp.position || emp.role})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <AudioField
            label="Продиктуйте цели или список задач — нейросеть создаст задачи с чек-листами"
            value={tasksPrompt}
            onChange={setTasksPrompt}
            placeholder={step.voicePlaceholder}
            isLightTheme={isLightTheme}
            compactVoiceButton={true}
            minHeight="120px"
          />

          <div className="mt-3">
            <button
              type="button"
              disabled={isProcessingAi}
              onClick={() =>
                runAiAction(userId, 'tasks', {
                  action: 'ai_generate',
                  input: tasksPrompt,
                  payload: {
                    project_id: selectedProjId || null,
                    executorId: selectedExecId,
                    executorName: selectedExec?.name || data.context.user?.name || 'Сотрудник',
                  },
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
            <ListChecks size={16} />
            <span>Созданные задачи ({tasks.length})</span>
          </div>
          {tasks.length === 0 ? (
            <p className="text-sm opacity-80">Задач пока нет. Нажмите кнопку выше для генерации через ИИ.</p>
          ) : (
            <div className="space-y-2">
              {tasks.slice(0, 6).map((t: any) => (
                <div key={t.id} className={`rounded-xl border p-3 text-sm break-words ${isLightTheme ? 'border-amber-700/30 bg-amber-100/40' : 'border-[#E7C768]/25 bg-[#140A01]/40'}`}>
                  <span className="font-bold">{t.title}</span> — дедлайн: {t.deadLine || '—'}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // STEP: PROJECT RULES
  const handleSendTestTaskRule = async (rule: any) => {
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
          text: `🔔 Тестовая проверка правила ИИ Ревизора «${rule.title}».\nУведомления по проектам и задачам настроены верно.`,
        }),
      });
      const json = await res.json();
      setTestNotice(res.ok && json.success ? `Тестовое сообщение отправлено (${target}).` : json.error || 'Ошибка отправки теста.');
    } catch {
      setTestNotice('Ошибка сети при отправке теста.');
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <div className={cardClass}>
        <div className="space-y-4">
          <MiniAudioField
            label="Название правила по проектам и задачам *"
            value={ruleTitle}
            onChange={setRuleTitle}
            placeholder="Уведомления о постановке, просрочке и ИИ-проверке задач"
            isLightTheme={isLightTheme}
            showPlayer={false}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold mb-1.5">Охват проектов</label>
              <select
                value={projectScope}
                onChange={(e) => setProjectScope(e.target.value as 'all' | 'specific')}
                className={inputClass}
              >
                <option value="all" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                  Все проекты компании ({projects.length})
                </option>
                <option value="specific" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                  Конкретный проект
                </option>
              </select>
            </div>

            {projectScope === 'specific' && (
              <div>
                <label className="block text-sm font-bold mb-1.5">Выберите проект</label>
                <select
                  value={ruleProjectId}
                  onChange={(e) => setRuleProjectId(e.target.value)}
                  className={inputClass}
                >
                  {projects.length === 0 ? (
                    <option value="">Проектов пока нет</option>
                  ) : (
                    projects.map((p: any) => (
                      <option key={p.id} value={p.id} className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                        {p.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold mb-1.5">Канал уведомлений</label>
              <select
                value={destType}
                onChange={(e) => setDestType(e.target.value as any)}
                className={inputClass}
              >
                <option value="manager_direct" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Руководителю проекта в ЛС</option>
                <option value="employee_direct" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Исполнителю задачи в ЛС</option>
                <option value="project_chat" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>В общий чат / группу проекта</option>
                <option value="custom_chat" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>В проверенный канал или группу компании</option>
                <option value="specific_employee" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Конкретному сотруднику компании</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-bold mb-1.5">Детализация уведомления</label>
              <select
                value={reportFormat}
                onChange={(e) => setReportFormat(e.target.value as 'brief' | 'full')}
                className={inputClass}
              >
                <option value="brief" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Краткий статус + балл ИИ</option>
                <option value="full" className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>Полный разбор с чек-листом</option>
              </select>
            </div>

            {destType === 'specific_employee' && (
              <div className="sm:col-span-2">
                <label className="block text-sm font-bold mb-1.5">Сотрудник-получатель</label>
                <select
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className={inputClass}
                >
                  {employees.map((emp: any) => (
                    <option key={emp.id} value={emp.id} className={isLightTheme ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#140A01] text-white'}>
                      {emp.name} ({emp.position || emp.role || 'Сотрудник'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(destType === 'project_chat' || destType === 'custom_chat') && (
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

          <div className="space-y-2 pt-2 border-t border-amber-500/20">
            <div className="text-sm font-bold">События и триггеры по задачам</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className={checkCardClass}>
                <input type="checkbox" checked={sendOnCreate} onChange={(e) => setSendOnCreate(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>При создании и назначении задачи</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={sendOnSubmit} onChange={(e) => setSendOnSubmit(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>При сдаче задачи на проверку</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={reminderDeadlineTg} onChange={(e) => setReminderDeadlineTg(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Напоминание до дедлайна в Telegram</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={overdueTg} onChange={(e) => setOverdueTg(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Уведомление о просрочке задачи</span>
              </label>
              <label className={checkCardClass}>
                <input type="checkbox" checked={reviewResultTg} onChange={(e) => setReviewResultTg(e.target.checked)} className="accent-[#E7C768] w-4 h-4" />
                <span>Результат ИИ и вердикт руководителя</span>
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
            disabled={isProcessingAi || !ruleTitle.trim() || ((destType === 'project_chat' || destType === 'custom_chat') && !targetChatId)}
            onClick={() =>
              runAiAction(userId, 'project_rules', {
                action: 'save',
                payload: {
                  title: ruleTitle.trim(),
                  project_ids: projectScope === 'specific' && ruleProjectId ? [ruleProjectId] : ['all'],
                  destination_type: destType,
                  report_format: reportFormat,
                  target_user_id: destType === 'specific_employee' ? targetUserId : undefined,
                  target_chat_id: destType === 'project_chat' || destType === 'custom_chat' ? targetChatId : undefined,
                  send_on_create: sendOnCreate,
                  send_on_submit: sendOnSubmit,
                  reminder_deadline_tg: reminderDeadlineTg,
                  overdue_tg: overdueTg,
                  review_result_tg: reviewResultTg,
                  send_telegram: sendTelegram,
                  notify_inapp: notifyInapp,
                },
              })
            }
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-sm shadow-md hover:brightness-105 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isProcessingAi ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            <span>Сохранить правило задач</span>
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
          if (destType !== 'project_chat' && destType !== 'custom_chat') {
            setDestType('project_chat');
          }
        }}
        title="Подключить группу / канал Telegram для проектов Ревизора"
      />

      {testNotice && (
        <div className={`rounded-xl border px-3.5 py-2.5 text-sm break-words ${
          isLightTheme ? 'border-amber-700/40 bg-amber-100/70 text-amber-950' : 'border-[#E7C768]/45 bg-amber-500/10 text-[#F4EE8E]'
        }`}>
          {testNotice}
        </div>
      )}

      <div className={cardClass}>
        <div className="text-sm font-bold flex items-center gap-2 mb-2.5">
          <ShieldAlert size={16} />
          <span>Настроенные правила ИИ Ревизора ({taskRules.length})</span>
        </div>
        {taskRules.length === 0 ? (
          <p className="text-sm opacity-80">Правила задач еще не добавлены.</p>
        ) : (
          <div className="space-y-2.5">
            {taskRules.map((r: any) => {
              const isActive = r.is_active !== 0 && r.is_active !== false;
              return (
                <div key={r.id} className={`rounded-xl border p-3 text-sm flex flex-wrap items-center justify-between gap-2 ${isLightTheme ? 'border-amber-700/30 bg-amber-100/40' : 'border-[#E7C768]/25 bg-[#140A01]/40'}`}>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold break-words">
                      {r.title} · <span className="opacity-80 font-normal">{isActive ? 'Активно' : 'На паузе'}</span>
                    </div>
                    <div className="text-sm opacity-80 break-words mt-0.5">
                      {TASK_DEST_LABELS[r.destination_type] || r.destination_type}
                      {r.target_title ? ` → ${r.target_title}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSendTestTaskRule(r)}
                      className={`p-2 rounded-lg border text-sm cursor-pointer ${isLightTheme ? 'border-amber-700/40 text-amber-950 hover:bg-amber-200/60' : 'border-[#E7C768]/40 text-[#F4EE8E] hover:bg-amber-400/10'}`}
                      title="Отправить тест-сообщение"
                    >
                      <Send size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={isProcessingAi}
                      onClick={() =>
                        runAiAction(userId, 'project_rules', {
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
                        runAiAction(userId, 'project_rules', {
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
