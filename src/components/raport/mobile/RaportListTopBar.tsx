import React from 'react';
import { Filter, Plus, RotateCcw, Search, User, UserCheck } from 'lucide-react';
import {
  IconActionButton,
  IconActionInfoPayload,
  LongPressHintBanner,
} from '../../cabinet/mobile';

interface RaportListTopBarProps {
  isLightTheme: boolean;
  hasCurrentUser: boolean;
  isMyReportsActive: boolean;
  activeEmployeeFilterCount: number;
  hasAnyFilterActive: boolean;
  reviewFilterStatus: string;
  needReviewCount: number;
  totalCount: number;
  submittedCount: number;
  pendingCount: number;
  plansCount: number;
  searchQuery: string;
  onOpenFiltersModal: () => void;
  onToggleMyReports: () => void;
  onOpenStatusReviewModal: () => void;
  onOpenSearchModal: () => void;
  onOpenCreateModal: () => void;
  onResetAllFilters: () => void;
  onShowInfo: (info: IconActionInfoPayload) => void;
}

export const RaportListTopBar: React.FC<RaportListTopBarProps> = ({
  isLightTheme,
  hasCurrentUser,
  isMyReportsActive,
  activeEmployeeFilterCount,
  hasAnyFilterActive,
  reviewFilterStatus,
  needReviewCount,
  totalCount,
  submittedCount,
  pendingCount,
  plansCount,
  searchQuery,
  onOpenFiltersModal,
  onToggleMyReports,
  onOpenStatusReviewModal,
  onOpenSearchModal,
  onOpenCreateModal,
  onResetAllFilters,
  onShowInfo,
}) => {
  const statusBadge =
    reviewFilterStatus !== 'all'
      ? 1
      : needReviewCount > 0
        ? needReviewCount
        : null;

  return (
    <div className="w-full flex flex-col items-center gap-1.5 px-2 pt-1 pb-1 shrink-0 z-40">
      <div
        className={`w-fit max-w-full flex items-center justify-center gap-1.5 sm:gap-2 px-2 py-1.5 rounded-2xl border backdrop-blur-md transition-all ${
          isLightTheme
            ? 'bg-[#FFFBF5]/70 border-amber-900/35 shadow-sm'
            : 'bg-[#1A0F02]/55 border-[#E7C768]/45 shadow-[0_0_24px_rgba(244,238,142,0.18)]'
        }`}
      >
        <IconActionButton
          id="btn-raport-icon-filters"
          icon={<Filter size={19} />}
          isLightTheme={isLightTheme}
          isActive={activeEmployeeFilterCount > 0}
          badge={activeEmployeeFilterCount > 0 ? activeEmployeeFilterCount : null}
          onAction={onOpenFiltersModal}
          onShowInfo={onShowInfo}
          info={{
            id: 'raport-filters',
            title: 'Фильтры сотрудников и отделов',
            description:
              'Открывает прозрачное окно настройки отчетов: выбор сотрудников, отделов, должностей, типов смен и факта выполнения.',
            stats: [
              { label: 'Всего шаблонов', value: totalCount },
              { label: 'Сдано', value: submittedCount },
              { label: 'Не сдано', value: pendingCount },
              { label: 'Планы ИИ', value: plansCount },
            ],
            actionLabel: 'Открыть фильтры',
          }}
        />

        {hasCurrentUser && (
          <IconActionButton
            id="btn-filter-my-reports"
            icon={<User size={19} />}
            isLightTheme={isLightTheme}
            isActive={isMyReportsActive}
            onAction={onToggleMyReports}
            onShowInfo={onShowInfo}
            info={{
              id: 'raport-my-reports',
              title: isMyReportsActive ? 'Свои отчеты (включено)' : 'Показать только свои отчеты',
              description:
                'Быстро переключает карусель между вашими личными отчетами и всеми доступными отчетами команды.',
              stats: [
                { label: 'Режим сейчас', value: isMyReportsActive ? 'Только свои' : 'Все доступные' },
                { label: 'Всего карточек', value: totalCount },
              ],
              actionLabel: isMyReportsActive ? 'Показать все' : 'Только свои',
            }}
          />
        )}

        <IconActionButton
          id="btn-raport-icon-status-review"
          icon={<UserCheck size={19} />}
          isLightTheme={isLightTheme}
          isActive={reviewFilterStatus !== 'all'}
          isWarning={needReviewCount > 0 && reviewFilterStatus === 'all'}
          badge={statusBadge}
          onAction={onOpenStatusReviewModal}
          onShowInfo={onShowInfo}
          info={{
            id: 'raport-status-review',
            title: 'Статус сдачи и проверки отчетов',
            description:
              'Открывает выбор по статусу сдачи (все, сдано, не сдано, планы) и критериям рецензирования руководителем или ИИ.',
            stats: [
              { label: 'Сдано', value: submittedCount },
              { label: 'Ожидает сдачи', value: pendingCount },
              { label: 'Требуют проверки', value: needReviewCount },
              { label: 'Принятые планы', value: plansCount },
            ],
            actionLabel: 'Выбрать статус',
          }}
        />

        <IconActionButton
          id="btn-raport-icon-search"
          icon={<Search size={19} />}
          isLightTheme={isLightTheme}
          isActive={searchQuery.trim().length > 0}
          onAction={onOpenSearchModal}
          onShowInfo={onShowInfo}
          info={{
            id: 'raport-search',
            title: 'Поиск по отчетам',
            description:
              'Открывает окно быстрого поиска по названию шаблона, типу смены или имени сотрудника.',
            stats: searchQuery.trim()
              ? [{ label: 'Текущий запрос', value: searchQuery.trim() }]
              : [{ label: 'Доступно отчетов', value: totalCount }],
            actionLabel: 'Найти отчет',
          }}
        />

        <IconActionButton
          id="btn-create-report-control-bar"
          icon={<Plus size={20} />}
          isLightTheme={isLightTheme}
          isPrimary={true}
          onAction={onOpenCreateModal}
          onShowInfo={onShowInfo}
          info={{
            id: 'raport-create',
            title: 'Создать новый отчет',
            description:
              'Открывает конструктор создания нового шаблона отчета или настройки периодических вопросов с помощью ИИ.',
            actionLabel: 'Создать отчет',
          }}
        />

        {hasAnyFilterActive && (
          <IconActionButton
            id="btn-raport-icon-reset"
            icon={<RotateCcw size={18} />}
            isLightTheme={isLightTheme}
            onAction={onResetAllFilters}
            onShowInfo={onShowInfo}
            info={{
              id: 'raport-reset',
              title: 'Сбросить все фильтры',
              description:
                'Снимает фильтры по сотрудникам, статусам, проверке руководителем и очищает поисковый запрос.',
              actionLabel: 'Сбросить',
            }}
          />
        )}
      </div>

      <LongPressHintBanner isLightTheme={isLightTheme} />
    </div>
  );
};
