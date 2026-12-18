import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Bookmark,
  CheckCircle2,
  CheckSquare,
  Sparkles,
  X,
} from 'lucide-react';
import {
  IconActionButton,
  IconActionInfoPayload,
  LongPressHintBanner,
} from '../../cabinet/mobile';

interface RaportFillingTopBarProps {
  isLightTheme: boolean;
  reportTitle: string;
  employeeName: string;
  employeePosition: string;
  employeeAvatarUrl: string;
  progressPercent: number;
  answeredCount: number;
  totalCount: number;
  missingRequiredCount: number;
  missingMorningReport: boolean;
  isMorningTemplate: boolean;
  hasMorningTemplateAvailable: boolean;
  matchedPlanCounts?: { completedCount: number; totalCount: number; periodLabel: string } | null;
  userPresetsCount: number;
  draftRestoredNotice: string | null;
  onDismissDraftNotice: () => void;
  onBack: () => void;
  onOpenMorningReport: () => void;
  onOpenPreviousPlan: () => void;
  onOpenPresets: () => void;
  onOpenAiAutofill: () => void;
  onShowInfo: (info: IconActionInfoPayload) => void;
}

export const RaportFillingTopBar: React.FC<RaportFillingTopBarProps> = ({
  isLightTheme,
  reportTitle,
  employeeName,
  employeePosition,
  employeeAvatarUrl,
  progressPercent,
  answeredCount,
  totalCount,
  missingRequiredCount,
  missingMorningReport,
  isMorningTemplate,
  hasMorningTemplateAvailable,
  matchedPlanCounts,
  userPresetsCount,
  draftRestoredNotice,
  onDismissDraftNotice,
  onBack,
  onOpenMorningReport,
  onOpenPreviousPlan,
  onOpenPresets,
  onOpenAiAutofill,
  onShowInfo,
}) => {
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isMorningWarningModalOpen, setIsMorningWarningModalOpen] = useState(false);

  const showMorningWarning = missingMorningReport && !isMorningTemplate;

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
          id="btn-raport-fill-back"
          icon={<ArrowLeft size={19} />}
          isLightTheme={isLightTheme}
          onAction={onBack}
          onShowInfo={onShowInfo}
          info={{
            id: 'raport-fill-back',
            title: 'К списку отчетов',
            description: `Закрывает заполнение «${reportTitle}» и возвращает к карусели выбора отчетов. Введенные данные сохраняются в черновике.`,
            actionLabel: 'Вернуться к списку',
          }}
        />

        <IconActionButton
          id="btn-raport-fill-info"
          icon={<BarChart3 size={19} />}
          isLightTheme={isLightTheme}
          isActive={progressPercent === 100}
          badge={`${progressPercent}%`}
          onAction={() => setIsDetailsModalOpen(true)}
          onShowInfo={onShowInfo}
          info={{
            id: 'raport-fill-progress',
            title: reportTitle,
            description:
              'Открывает карточку отчета: профиль сотрудника, дату смены, прогресс заполнения и оставшиеся обязательные поля.',
            stats: [
              { label: 'Сотрудник', value: employeeName },
              { label: 'Заполнено', value: `${answeredCount} из ${totalCount} (${progressPercent}%)` },
              { label: 'Обязательных осталось', value: missingRequiredCount },
            ],
            actionLabel: 'Подробнее об отчете',
          }}
        />

        {showMorningWarning && (
          <IconActionButton
            id="btn-raport-fill-morning-warn"
            icon={<AlertCircle size={19} />}
            isLightTheme={isLightTheme}
            isWarning={true}
            badge="!"
            onAction={() => setIsMorningWarningModalOpen(true)}
            onShowInfo={onShowInfo}
            info={{
              id: 'raport-fill-morning-warn',
              title: 'Утренний отчет еще не сдан',
              description:
                'Сегодня еще не сдан утренний отчет. Для начисления оклада по отработанному времени сначала подайте утренний рапорт.',
              actionLabel: 'Открыть предупреждение',
            }}
          />
        )}

        {matchedPlanCounts && matchedPlanCounts.totalCount > 0 && (
          <IconActionButton
            id="btn-raport-fill-plan"
            icon={<CheckSquare size={19} />}
            isLightTheme={isLightTheme}
            badge={`${matchedPlanCounts.completedCount}/${matchedPlanCounts.totalCount}`}
            onAction={onOpenPreviousPlan}
            onShowInfo={onShowInfo}
            info={{
              id: 'raport-fill-plan',
              title: `Принятый план ИИ (${matchedPlanCounts.periodLabel})`,
              description:
                'Открывает список задач из вашего принятого плана ИИ. Вы можете отмечать выполненные пункты и вставлять их в отчет.',
              stats: [
                {
                  label: 'Выполнено задач',
                  value: `${matchedPlanCounts.completedCount} из ${matchedPlanCounts.totalCount}`,
                },
              ],
              actionLabel: 'Открыть план',
            }}
          />
        )}

        <IconActionButton
          id="btn-raport-fill-presets"
          icon={<Bookmark size={19} />}
          isLightTheme={isLightTheme}
          badge={userPresetsCount > 0 ? userPresetsCount : null}
          onAction={onOpenPresets}
          onShowInfo={onShowInfo}
          info={{
            id: 'raport-fill-presets',
            title: 'Личные шаблоны заполнения',
            description:
              'Сохраненные заготовки ответов для быстрого заполнения повторяющихся смен.',
            stats: [{ label: 'Сохранено шаблонов', value: userPresetsCount }],
            actionLabel: 'Открыть шаблоны',
          }}
        />

        <IconActionButton
          id="btn-raport-fill-ai"
          icon={<Sparkles size={19} />}
          isLightTheme={isLightTheme}
          isPrimary={true}
          onAction={onOpenAiAutofill}
          onShowInfo={onShowInfo}
          info={{
            id: 'raport-fill-ai',
            title: 'Автозаполнение отчета ИИ',
            description:
              'Помогает автоматически заполнить поля отчета из свободного текста, голосовой надиктовки или данных прошлой смены.',
            actionLabel: 'Запустить ИИ',
          }}
        />
      </div>

      {draftRestoredNotice && (
        <div
          className={`w-full max-w-md py-1.5 px-3 rounded-xl border text-[14px] font-semibold flex items-center justify-between gap-2 backdrop-blur-md ${
            isLightTheme
              ? 'bg-[#FFFBF5]/85 border-amber-900/35 text-amber-950'
              : 'bg-[#1A0F02]/75 border-amber-400/45 text-[#F4EE8E]'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <CheckCircle2 size={16} className="shrink-0" />
            <span className="truncate">{draftRestoredNotice}</span>
          </span>
          <button
            type="button"
            onClick={onDismissDraftNotice}
            className="p-1 hover:opacity-75 cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <LongPressHintBanner isLightTheme={isLightTheme} />

      {/* Transparent Report Info & Progress Modal */}
      {isDetailsModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={() => setIsDetailsModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-3xl border p-5 space-y-4 backdrop-blur-xl ${modalShellClass}`}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-amber-500/20">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={employeeAvatarUrl}
                    alt={employeeName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-2xl border-2 border-amber-400 object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className={`text-base font-bold truncate ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                      {employeeName}
                    </div>
                    <div className={`text-[14px] truncate ${isLightTheme ? 'text-amber-900' : 'text-amber-200/85'}`}>
                      {employeePosition} · {new Date().toLocaleDateString('ru-RU')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDetailsModalOpen(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/30 cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-1.5">
                <div className={`text-[14px] font-bold ${isLightTheme ? 'text-amber-900' : 'text-amber-300'}`}>
                  Текущий рапорт
                </div>
                <div className="text-base font-bold leading-snug break-words">
                  {reportTitle}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[14px] font-bold">
                  <span>Прогресс заполнения</span>
                  <span>
                    {answeredCount} из {totalCount} ({progressPercent}%)
                  </span>
                </div>
                <div className="w-full h-3 rounded-full overflow-hidden border border-amber-500/40">
                  <div
                    className="h-full bg-gradient-to-r from-[#D99E41] via-[#E7C768] to-[#F4EE8E] transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className={`text-[14px] ${isLightTheme ? 'text-amber-900' : 'text-amber-200/85'}`}>
                  {missingRequiredCount > 0
                    ? `Обязательных полей не заполнено: ${missingRequiredCount}`
                    : 'Все обязательные поля заполнены'}
                </div>
              </div>

              <div className="flex justify-end pt-1">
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

      {/* Transparent Missing Morning Report Modal */}
      {isMorningWarningModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={() => setIsMorningWarningModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-3xl border p-5 space-y-4 backdrop-blur-xl ${modalShellClass}`}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-amber-500/20">
                <div className="flex items-center gap-2.5">
                  <AlertCircle size={22} className={isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'} />
                  <h3 className={`text-base font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                    Утренний отчет еще не сдан
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMorningWarningModalOpen(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/30 cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <p className="text-[14px] leading-relaxed">
                Сегодня еще не сдан утренний отчет! Для начисления оклада по отработанному времени сначала подайте утренний рапорт.
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsMorningWarningModalOpen(false)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-[14px] font-semibold cursor-pointer ${
                    isLightTheme ? 'border-amber-900/35 text-amber-950' : 'border-amber-400/40 text-[#F4EE8E]'
                  }`}
                >
                  Закрыть
                </button>
                {hasMorningTemplateAvailable && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMorningWarningModalOpen(false);
                      onOpenMorningReport();
                    }}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 text-[14px] font-bold cursor-pointer hover:brightness-110 active:scale-95"
                  >
                    Открыть утренний отчет
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
