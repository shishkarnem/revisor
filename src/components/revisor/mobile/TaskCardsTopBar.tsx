import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  Gauge,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  IconActionButton,
  IconActionInfoPayload,
  LongPressHintBanner,
} from '../../cabinet/mobile';

interface TaskCardsTopBarProps {
  isLightTheme: boolean;
  taskTitle: string;
  projectTitle: string;
  description?: string;
  checkCriteria?: string;
  executorName: string;
  executorRole?: string;
  executorAvatarUrl: string;
  deadlineDays: number;
  status: string;
  score?: number;
  progressPercent: number;
  answeredCount: number;
  totalFieldsCount: number;
  isNotMyTask: boolean;
  isSaving: boolean;
  saveNotice: string | null;
  userPresetsCount: number;
  taskMeta: {
    riskScore: number;
    riskLevel: string;
    progressPercent: number;
    autonomyMode: string;
    checkCadence: string;
    blockerStatus: string;
  };
  onBack: () => void;
  onTakeTaskForMyself: () => void;
  onOpenAiAutofill: () => void;
  onOpenPresetsModal: () => void;
  onOpenMentor: (tab: 'help' | 'preflight' | 'decompose' | 'checkin') => void;
  onShowInfo: (info: IconActionInfoPayload) => void;
}

const CADENCE_LABELS: Record<string, string> = {
  every_2h: 'Каждые 2 часа',
  every_4h: 'Каждые 4 часа',
  twice_daily: '2 раза в смену',
  daily: 'Ежедневно',
  before_deadline: 'К дедлайну',
  custom_cron: 'Свое расписание',
};

const AUTONOMY_LABELS: Record<string, string> = {
  observer: 'Наблюдатель',
  controller: 'Контролер',
  autopilot: 'Автопилот',
};

export const TaskCardsTopBar: React.FC<TaskCardsTopBarProps> = ({
  isLightTheme,
  taskTitle,
  projectTitle,
  description,
  checkCriteria,
  executorName,
  executorRole,
  executorAvatarUrl,
  deadlineDays,
  status,
  score,
  progressPercent,
  answeredCount,
  totalFieldsCount,
  isNotMyTask,
  isSaving,
  saveNotice,
  userPresetsCount,
  taskMeta,
  onBack,
  onTakeTaskForMyself,
  onOpenAiAutofill,
  onOpenPresetsModal,
  onOpenMentor,
  onShowInfo,
}) => {
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isRiskModalOpen, setIsRiskModalOpen] = useState(false);

  const isElevatedRisk =
    taskMeta.riskScore >= 55 || (Boolean(taskMeta.blockerStatus) && taskMeta.blockerStatus !== 'none');

  const riskLabel =
    taskMeta.riskLevel === 'critical'
      ? 'Критический риск'
      : taskMeta.riskLevel === 'high'
        ? 'Высокий риск'
        : taskMeta.riskLevel === 'medium'
          ? 'Средний риск'
          : 'Низкий риск';

  const effectiveProgress = Math.max(progressPercent, taskMeta.progressPercent || 0);

  const modalShellClass = isLightTheme
    ? 'bg-[#FFFBF5]/85 border-amber-900/45 text-amber-950 shadow-[0_12px_36px_rgba(140,95,20,0.2)]'
    : 'bg-[#1A0F02]/75 border-[#E7C768]/60 text-white shadow-[0_0_32px_rgba(244,238,142,0.26)]';

  return (
    <div className="relative z-30 w-full flex flex-col items-center gap-1.5 px-2 pt-1 pb-1 shrink-0">
      <div
        className={`w-fit max-w-full flex items-center justify-center gap-1.5 sm:gap-2 px-2 py-1.5 rounded-2xl border backdrop-blur-md transition-all ${
          isLightTheme
            ? 'bg-[#FFFBF5]/70 border-amber-900/35 shadow-sm'
            : 'bg-[#1A0F02]/55 border-[#E7C768]/45 shadow-[0_0_24px_rgba(244,238,142,0.18)]'
        }`}
      >
        <IconActionButton
          id="btn-task-cards-back"
          icon={<ArrowLeft size={19} />}
          isLightTheme={isLightTheme}
          onAction={onBack}
          onShowInfo={onShowInfo}
          info={{
            id: 'task-cards-back',
            title: 'К орбитам задач',
            description:
              'Возвращает обратно на карту проектов и задач. Заполненные карточки сохраняются автоматически.',
            actionLabel: 'Вернуться',
          }}
        />

        <IconActionButton
          id="btn-task-cards-info"
          icon={<Info size={19} />}
          isLightTheme={isLightTheme}
          isActive={progressPercent === 100}
          badge={`${progressPercent}%`}
          onAction={() => setIsDetailsModalOpen(true)}
          onShowInfo={onShowInfo}
          info={{
            id: 'task-cards-info',
            title: taskTitle,
            description:
              'Открывает карточку задачи: полное название, ответственный, срок выполнения, прогресс и критерии проверки.',
            stats: [
              { label: 'Проект', value: projectTitle || 'Проект' },
              { label: 'Исполнитель', value: executorName },
              { label: 'Заполнено', value: `${answeredCount} из ${totalFieldsCount} (${progressPercent}%)` },
              {
                label: status === 'completed' ? 'Оценка' : 'Срок',
                value: status === 'completed' ? `${score || 100} б.` : `${deadlineDays} дн.`,
              },
            ],
            actionLabel: 'Открыть детали задачи',
          }}
        />

        {isNotMyTask && (
          <IconActionButton
            id="btn-task-cards-take"
            icon={<User size={19} />}
            isLightTheme={isLightTheme}
            disabled={isSaving}
            onAction={onTakeTaskForMyself}
            onShowInfo={onShowInfo}
            info={{
              id: 'task-cards-take',
              title: 'Взять задачу себе',
              description: `Сейчас задача закреплена за «${executorName}». Нажмите, чтобы перевести задачу на себя и сдать её от своего имени.`,
              actionLabel: 'Перевести на себя',
            }}
          />
        )}

        <IconActionButton
          id="btn-task-cards-risk"
          icon={isElevatedRisk ? <ShieldAlert size={19} /> : <Gauge size={19} />}
          isLightTheme={isLightTheme}
          isWarning={isElevatedRisk}
          badge={taskMeta.riskScore > 0 ? String(taskMeta.riskScore) : null}
          onAction={() => setIsRiskModalOpen(true)}
          onShowInfo={onShowInfo}
          info={{
            id: 'task-cards-risk',
            title: 'Оценка рисков и ИИ-наставник',
            description:
              'Показывает текущий риск срыва дедлайна, частоту контроля и открывает помощника: разбор задачи, проверку черновика и пошаговый план.',
            stats: [
              { label: 'Индекс риска', value: `${taskMeta.riskScore}/100 (${riskLabel})` },
              { label: 'Контроль', value: CADENCE_LABELS[taskMeta.checkCadence] || 'Ежедневно' },
              { label: 'Режим', value: AUTONOMY_LABELS[taskMeta.autonomyMode] || 'Контролер' },
            ],
            actionLabel: 'Открыть наставника',
          }}
        />

        <IconActionButton
          id="btn-task-cards-presets"
          icon={<Bookmark size={19} />}
          isLightTheme={isLightTheme}
          badge={userPresetsCount > 0 ? userPresetsCount : null}
          onAction={onOpenPresetsModal}
          onShowInfo={onShowInfo}
          info={{
            id: 'task-cards-presets',
            title: 'Личные шаблоны задачи',
            description:
              'Сохраненные заготовки ответов по карточкам для быстрой подстановки в типовых задачах.',
            stats: [{ label: 'Доступно шаблонов', value: userPresetsCount }],
            actionLabel: 'Открыть шаблоны',
          }}
        />

        <IconActionButton
          id="btn-task-cards-ai"
          icon={<Sparkles size={19} />}
          isLightTheme={isLightTheme}
          isPrimary={true}
          onAction={onOpenAiAutofill}
          onShowInfo={onShowInfo}
          info={{
            id: 'task-cards-ai',
            title: 'Автозаполнение карточек ИИ',
            description:
              'Надиктуйте голосом или опишите текстом результат работы — система распределит данные по всем карточкам задачи.',
            actionLabel: 'Запустить ИИ',
          }}
        />
      </div>

      {saveNotice && (
        <div
          className={`w-full max-w-md py-1.5 px-3 rounded-xl border text-[14px] font-semibold flex items-center justify-center gap-2 backdrop-blur-md ${
            isLightTheme
              ? 'bg-[#FFFBF5]/85 border-amber-900/35 text-amber-950'
              : 'bg-[#1A0F02]/75 border-amber-400/45 text-[#F4EE8E]'
          }`}
        >
          <Check size={16} className="shrink-0" />
          <span className="truncate">{saveNotice}</span>
        </div>
      )}

      <LongPressHintBanner isLightTheme={isLightTheme} />

      {/* Transparent Task Details Modal */}
      {isDetailsModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={() => setIsDetailsModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-3xl border p-5 space-y-4 backdrop-blur-xl max-h-[86dvh] overflow-y-auto ${modalShellClass}`}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-amber-500/20">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={executorAvatarUrl}
                    alt={executorName}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src =
                        'https://file.pro-talk.ru/tgf/GgMpJwQ9JCkYKglyGHQPNH08O04SHj81IQIKA10cCh5RQwB2Ayh-Ax8JKhUZEyQlNS0sKx1iPW8KAQoGB2gcLjRPMjQ4NRQmEVBrZVICawB2UgdrCjgNKQkRJBVyNhwhaT8nQz0CdhBRAyAcKD4sGAMiDDQMAzouHg5oB3dWCmN4.png';
                    }}
                    className="w-12 h-12 rounded-2xl border-2 border-amber-400 object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className={`text-base font-bold truncate ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                      {executorName}
                    </div>
                    <div className={`text-[14px] truncate ${isLightTheme ? 'text-amber-900' : 'text-amber-200/85'}`}>
                      {executorRole || 'Исполнитель'} · {projectTitle}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDetailsModalOpen(false)}
                  aria-label="Закрыть детали задачи"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/35 cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className={`text-[14px] font-bold ${isLightTheme ? 'text-amber-900' : 'text-amber-300'}`}>
                  Текущая задача
                </div>
                <div className="text-base font-bold leading-snug break-words">
                  {taskTitle}
                </div>
              </div>

              {description && (
                <p className={`text-[14px] leading-relaxed break-words ${isLightTheme ? 'text-amber-900' : 'text-amber-100/90'}`}>
                  {description}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] font-semibold">
                {status === 'completed' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-amber-400/50 bg-amber-500/20">
                    <ShieldCheck size={16} />
                    <span>Принята ({score || 100} б.)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-amber-500/40 bg-amber-500/15">
                    <Clock size={16} />
                    <span>Срок: {deadlineDays} дн.</span>
                  </span>
                )}
                <span>
                  Карточки: {answeredCount} из {totalFieldsCount} ({progressPercent}%)
                </span>
              </div>

              <div className="w-full h-3 rounded-full overflow-hidden border border-amber-500/40">
                <div
                  className="h-full bg-gradient-to-r from-[#D99E41] via-[#E7C768] to-[#F4EE8E] transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {checkCriteria && (
                <div
                  className={`p-3 rounded-2xl border space-y-1 text-[14px] ${
                    isLightTheme
                      ? 'bg-[#FAF6EC]/80 border-amber-900/25 text-amber-950'
                      : 'bg-[#140A01]/55 border-amber-400/30 text-amber-100'
                  }`}
                >
                  <div className="font-bold">Критерии проверки:</div>
                  <div className="opacity-90 break-words">{checkCriteria}</div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {isNotMyTask && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setIsDetailsModalOpen(false);
                      onTakeTaskForMyself();
                    }}
                    className={`min-h-[44px] px-4 py-2 rounded-xl border text-[14px] font-bold flex items-center gap-1.5 cursor-pointer ${
                      isLightTheme
                        ? 'border-amber-900/40 text-amber-950 hover:bg-amber-200/40'
                        : 'border-[#E7C768]/50 text-[#F4EE8E] hover:bg-amber-400/15'
                    }`}
                  >
                    <User size={16} />
                    <span>Взять себе</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsDetailsModalOpen(false)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 text-[14px] font-bold cursor-pointer hover:brightness-110 active:scale-95"
                >
                  Продолжить заполнение
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Transparent Risk & AI Mentor Hub Modal */}
      {isRiskModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={() => setIsRiskModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-3xl border p-5 space-y-4 backdrop-blur-xl ${modalShellClass}`}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-amber-500/20">
                <div className="flex items-center gap-2.5 min-w-0">
                  {isElevatedRisk ? (
                    <ShieldAlert size={22} className="shrink-0" />
                  ) : (
                    <Gauge size={22} className="shrink-0" />
                  )}
                  <h3 className={`text-base font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                    Риск и ИИ-наставник
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRiskModalOpen(false)}
                  aria-label="Закрыть панель рисков"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/35 cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div
                className={`p-3.5 rounded-2xl border space-y-2 text-[14px] ${
                  isLightTheme
                    ? 'bg-[#FAF6EC]/80 border-amber-900/25 text-amber-950'
                    : 'bg-[#140A01]/55 border-amber-400/30 text-amber-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span>Уровень риска</span>
                  <span className="font-bold">
                    {taskMeta.riskScore}/100 ({riskLabel})
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Частота контроля</span>
                  <span className="font-bold">{CADENCE_LABELS[taskMeta.checkCadence] || 'Ежедневно'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Режим наставника</span>
                  <span className="font-bold">{AUTONOMY_LABELS[taskMeta.autonomyMode] || 'Контролер'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Прогресс по задаче</span>
                  <span className="font-bold">{effectiveProgress}%</span>
                </div>
                {taskMeta.blockerStatus && taskMeta.blockerStatus !== 'none' && (
                  <div className="pt-1 font-bold flex items-center gap-1.5">
                    <ShieldAlert size={16} className="shrink-0" />
                    <span>Отмечено затруднение при выполнении</span>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsRiskModalOpen(false);
                    onOpenMentor('help');
                  }}
                  className={`min-h-[44px] w-full px-4 py-2.5 rounded-xl border text-[14px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    isLightTheme
                      ? 'border-amber-900/40 bg-amber-200/50 text-amber-950 hover:bg-amber-200/80'
                      : 'border-[#E7C768]/50 bg-[#E7C768]/15 text-[#F4EE8E] hover:bg-[#E7C768]/25'
                  }`}
                >
                  <Sparkles size={17} />
                  <span>Помощь с задачей</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsRiskModalOpen(false);
                    onOpenMentor('preflight');
                  }}
                  className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 text-[14px] font-bold flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 active:scale-95"
                >
                  <ShieldCheck size={17} />
                  <span>Проверить черновик перед сдачей</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
