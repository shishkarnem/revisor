import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Filter,
  Flame,
  Globe,
  LayoutGrid,
  List,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  User,
  Users,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  IconActionButton,
  IconActionInfoPayload,
  LongPressHintBanner,
} from '../../cabinet/mobile';

interface GalaxyMobileToolbarsProps {
  isLightTheme: boolean;
  zoomLevel: 'universe' | 'galaxy';
  mode: 'projects' | 'tasks';
  viewMode: 'kanban' | 'list' | 'galaxy';
  selectedProjectId: string | null;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  totalTasksCount: number;
  activeFiltersCount: number;
  scopeFilter: 'mine' | 'from_me' | 'all';
  onCycleScopeFilter: () => void;
  onSetScopeFilter: (val: 'mine' | 'from_me' | 'all') => void;
  selectedStatusFilter: 'all' | 'critical' | 'active' | 'completed';
  onSetStatusFilter: (val: 'all' | 'critical' | 'active' | 'completed') => void;
  orbitCounts: {
    critical: number;
    active: number;
    completed: number;
  };
  zoomPercent: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onBack: () => void;
  onSwitchViewMode: (target: 'galaxy' | 'kanban' | 'list' | 'gantt') => void;
  onOpenStatsModal: () => void;
  onOpenFiltersModal: () => void;
  onOpenCreateModal: () => void;
  onShowInfo: (info: IconActionInfoPayload) => void;
}

export const GalaxyMobileToolbars: React.FC<GalaxyMobileToolbarsProps> = ({
  isLightTheme,
  zoomLevel,
  mode,
  viewMode,
  selectedProjectId,
  searchQuery,
  setSearchQuery,
  totalTasksCount,
  activeFiltersCount,
  scopeFilter,
  onCycleScopeFilter,
  onSetScopeFilter,
  selectedStatusFilter,
  onSetStatusFilter,
  orbitCounts,
  zoomPercent,
  isPlaying,
  onTogglePlay,
  onZoomIn,
  onZoomOut,
  onResetView,
  onBack,
  onSwitchViewMode,
  onOpenStatsModal,
  onOpenFiltersModal,
  onOpenCreateModal,
  onShowInfo,
}) => {
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isOrbitFilterModalOpen, setIsOrbitFilterModalOpen] = useState(false);

  const scopeBadge = scopeFilter === 'mine' ? '1/3' : scopeFilter === 'from_me' ? '2/3' : '3/3';
  const scopeLabel =
    scopeFilter === 'mine' ? 'Мои' : scopeFilter === 'from_me' ? 'От меня' : 'Все';

  const ScopeIcon =
    scopeFilter === 'mine' ? <User size={19} /> : scopeFilter === 'from_me' ? <Send size={18} /> : <Users size={19} />;

  const activeOrbitLabel =
    selectedStatusFilter === 'critical'
      ? `Критические (${orbitCounts.critical})`
      : selectedStatusFilter === 'active'
        ? `В работе (${orbitCounts.active})`
        : selectedStatusFilter === 'completed'
          ? `Завершенные (${orbitCounts.completed})`
          : 'Все орбиты';

  const combinedFilterBadge =
    activeFiltersCount > 0 || selectedStatusFilter !== 'all'
      ? activeFiltersCount + (selectedStatusFilter !== 'all' ? 1 : 0)
      : null;

  const modalShellClass = isLightTheme
    ? 'bg-[#FFFBF5]/85 border-amber-900/45 text-amber-950 shadow-[0_12px_36px_rgba(140,95,20,0.2)]'
    : 'bg-[#1A0F02]/75 border-[#E7C768]/60 text-white shadow-[0_0_32px_rgba(244,238,142,0.26)]';

  const barGlassClass = isLightTheme
    ? 'bg-[#FFFBF5]/70 border-amber-900/35 shadow-sm'
    : 'bg-[#1A0F02]/55 border-[#E7C768]/45 shadow-[0_0_24px_rgba(244,238,142,0.18)]';

  return (
    <>
      {/* TOP COMPACT ICON BAR */}
      <div className="absolute top-2 inset-x-2 z-30 flex flex-col items-center gap-1.5 pointer-events-none">
        <div
          id="galaxy-hud-top-bar"
          className={`w-fit max-w-full flex flex-wrap items-center justify-center gap-1.5 px-2 py-1.5 rounded-2xl border backdrop-blur-md transition-all pointer-events-auto ${barGlassClass}`}
        >
          {(zoomLevel === 'galaxy' || mode === 'tasks') && (
            <IconActionButton
              id="btn-galaxy-back"
              icon={<ArrowLeft size={19} />}
              isLightTheme={isLightTheme}
              onAction={onBack}
              onShowInfo={onShowInfo}
              info={{
                id: 'galaxy-back',
                title: mode === 'tasks' ? 'Вернуться к проектам' : 'Назад в карту проектов',
                description:
                  'Возвращает с орбиты задач конкретного проекта на общую карту всех проектов компании.',
                actionLabel: 'К проектам',
              }}
            />
          )}

          <IconActionButton
            id="btn-galaxy-view-mode"
            icon={<Globe size={19} />}
            isLightTheme={isLightTheme}
            isActive={true}
            onAction={() => setIsViewModalOpen(true)}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-view-mode',
              title: 'Режим отображения',
              description:
                'Позволяет переключаться между интерактивной картой планет, канбан-доской, таблицей и диаграммой Ганта.',
              stats: [
                {
                  label: 'Текущий режим',
                  value: viewMode === 'galaxy' ? 'Карта орбит' : viewMode === 'kanban' ? 'Канбан' : 'Таблица',
                },
              ],
              actionLabel: 'Выбрать вид',
            }}
          />

          <IconActionButton
            id="btn-galaxy-search"
            icon={<Search size={19} />}
            isLightTheme={isLightTheme}
            isActive={Boolean(searchQuery.trim())}
            badge={searchQuery.trim() ? '•' : null}
            onAction={() => setIsSearchModalOpen(true)}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-search',
              title: zoomLevel === 'galaxy' ? 'Поиск задач' : 'Поиск проектов',
              description: 'Быстрый поиск планет и спутников по названию проекта или задачи.',
              stats: searchQuery.trim() ? [{ label: 'Текущий запрос', value: searchQuery }] : undefined,
              actionLabel: 'Открыть поиск',
            }}
          />

          <IconActionButton
            id="btn-galaxy-filters"
            icon={<Filter size={19} />}
            isLightTheme={isLightTheme}
            isActive={combinedFilterBadge !== null}
            badge={combinedFilterBadge}
            onAction={() => {
              if (zoomLevel === 'universe') {
                setIsOrbitFilterModalOpen(true);
              } else {
                onOpenFiltersModal();
              }
            }}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-filters',
              title: 'Фильтры и орбиты',
              description:
                'Показывает орбиты по статусам (критические, в работе, завершенные) и дополнительные фильтры по сотрудникам и срокам.',
              stats: [
                { label: 'Орбита', value: activeOrbitLabel },
                { label: 'Активных фильтров', value: activeFiltersCount },
              ],
              actionLabel: 'Настроить фильтры',
            }}
          />

          <IconActionButton
            id="btn-galaxy-scope"
            icon={ScopeIcon}
            isLightTheme={isLightTheme}
            isActive={scopeFilter !== 'all'}
            badge={scopeBadge}
            onAction={onCycleScopeFilter}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-scope',
              title: `Чьи задачи: ${scopeLabel}`,
              description:
                'Нажатие переключает круг задач и проектов по кругу: Мои (1/3) → От меня (2/3) → Все (3/3).',
              stats: [
                { label: 'Активный режим', value: `${scopeLabel} (${scopeBadge})` },
                { label: 'Критические проекты', value: orbitCounts.critical },
                { label: 'В работе', value: orbitCounts.active },
                { label: 'Завершенные', value: orbitCounts.completed },
              ],
              actionLabel: 'Переключить режим',
            }}
          />

          <IconActionButton
            id="btn-galaxy-create"
            icon={<Plus size={20} />}
            isLightTheme={isLightTheme}
            isPrimary={true}
            onAction={onOpenCreateModal}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-create',
              title: zoomLevel === 'galaxy' ? 'Задать задачу' : 'Создать проект',
              description:
                zoomLevel === 'galaxy'
                  ? 'Открывает создание новой задачи на орбите выбранного проекта.'
                  : 'Открывает создание нового проекта с ИИ-декомпозицией на задачи и орбиты.',
              actionLabel: zoomLevel === 'galaxy' ? 'Создать задачу' : 'Создать проект',
            }}
          />
        </div>

        <div className="pointer-events-auto">
          <LongPressHintBanner isLightTheme={isLightTheme} />
        </div>
      </div>

      {/* BOTTOM COMPACT PLAY / ZOOM / STATS BAR (centered above bottom navbar) */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 max-w-full px-2 pointer-events-none">
        <div
          className={`flex items-center gap-1 px-1.5 py-1 rounded-2xl border backdrop-blur-md pointer-events-auto ${barGlassClass}`}
        >
          <IconActionButton
            id="btn-galaxy-play"
            icon={isPlaying ? <Pause size={18} /> : <Play size={18} />}
            isLightTheme={isLightTheme}
            isActive={isPlaying}
            onAction={onTogglePlay}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-play',
              title: isPlaying ? 'Пауза вращения орбит' : 'Запуск вращения орбит',
              description:
                'Приостанавливает или возобновляет движение планет и спутников для удобного выбора.',
              actionLabel: isPlaying ? 'Поставить на паузу' : 'Запустить',
            }}
          />

          <IconActionButton
            id="btn-galaxy-zoom-in"
            icon={<ZoomIn size={18} />}
            isLightTheme={isLightTheme}
            onAction={onZoomIn}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-zoom-in',
              title: 'Приблизить карту',
              description: 'Увеличивает масштаб орбит и карточек планет.',
              stats: [{ label: 'Текущий масштаб', value: `${zoomPercent}%` }],
              actionLabel: 'Приблизить',
            }}
          />

          <IconActionButton
            id="btn-galaxy-zoom-out"
            icon={<ZoomOut size={18} />}
            isLightTheme={isLightTheme}
            onAction={onZoomOut}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-zoom-out',
              title: 'Отдалить карту',
              description: 'Уменьшает масштаб, чтобы увидеть внешние орбиты и все проекты сразу.',
              stats: [{ label: 'Текущий масштаб', value: `${zoomPercent}%` }],
              actionLabel: 'Отдалить',
            }}
          />

          <IconActionButton
            id="btn-galaxy-reset"
            icon={<RotateCcw size={18} />}
            isLightTheme={isLightTheme}
            badge={`${zoomPercent}%`}
            onAction={onResetView}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-reset',
              title: 'Сбросить масштаб и центр',
              description: 'Возвращает центр компании в середину экрана и сбрасывает масштаб на 100%.',
              stats: [{ label: 'Текущий масштаб', value: `${zoomPercent}%` }],
              actionLabel: 'Сбросить вид',
            }}
          />

          <IconActionButton
            id="btn-galaxy-stats"
            icon={<BarChart3 size={18} />}
            isLightTheme={isLightTheme}
            badge={totalTasksCount > 0 ? totalTasksCount : null}
            onAction={onOpenStatsModal}
            onShowInfo={onShowInfo}
            info={{
              id: 'galaxy-stats',
              title: 'Статистика и воронка',
              description:
                'Открывает аналитику проектов: пирамиду конверсии по орбитам и общую статистику задач.',
              stats: [
                { label: 'Всего задач', value: totalTasksCount },
                { label: 'Критические', value: orbitCounts.critical },
                { label: 'В работе', value: orbitCounts.active },
                { label: 'Завершенные', value: orbitCounts.completed },
              ],
              actionLabel: 'Открыть статистику',
            }}
          />
        </div>
      </div>

      {/* TRANSPARENT VIEW MODE SELECTOR MODAL */}
      {isViewModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={() => setIsViewModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-sm rounded-3xl border p-5 space-y-3 backdrop-blur-xl ${modalShellClass}`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
                <h3 className={`text-base font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                  Режим отображения
                </h3>
                <button
                  type="button"
                  onClick={() => setIsViewModalOpen(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/35 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-2">
                {[
                  { id: 'galaxy' as const, label: 'Карта орбит', icon: Globe },
                  { id: 'kanban' as const, label: 'Канбан-доска', icon: LayoutGrid },
                  { id: 'list' as const, label: 'Таблица', icon: List },
                  ...(!selectedProjectId && mode !== 'tasks'
                    ? [{ id: 'gantt' as const, label: 'Диаграмма Ганта', icon: Calendar }]
                    : []),
                ].map((opt) => {
                  const IconComp = opt.icon;
                  const active = viewMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setIsViewModalOpen(false);
                        onSwitchViewMode(opt.id);
                      }}
                      className={`w-full min-h-[46px] px-4 py-2.5 rounded-2xl border text-[14px] font-bold flex items-center justify-between gap-2 cursor-pointer transition-all ${
                        active
                          ? 'bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 border-amber-700/40'
                          : isLightTheme
                            ? 'border-amber-900/30 text-amber-950 hover:bg-amber-200/45'
                            : 'border-[#E7C768]/35 text-[#F4EE8E] hover:bg-amber-400/15'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <IconComp size={18} />
                        <span>{opt.label}</span>
                      </span>
                      {active && <Check size={17} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* TRANSPARENT SEARCH MODAL */}
      {isSearchModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={() => setIsSearchModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-3xl border p-5 space-y-4 backdrop-blur-xl ${modalShellClass}`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
                <div className="flex items-center gap-2">
                  <Search size={19} />
                  <h3 className={`text-base font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                    {zoomLevel === 'galaxy' ? 'Поиск задач' : 'Поиск проектов'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSearchModalOpen(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/35 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={zoomLevel === 'galaxy' ? 'Введите название задачи...' : 'Введите название проекта...'}
                className={`w-full min-h-[46px] px-4 py-2.5 rounded-2xl border text-[15px] font-semibold outline-none ${
                  isLightTheme
                    ? 'bg-[#FAF6EC]/80 border-amber-900/40 text-amber-950 placeholder:text-amber-800/65'
                    : 'bg-[#140A01]/55 border-[#E7C768]/50 text-[#F4EE8E] placeholder:text-[#F4EE8E]/55'
                }`}
              />

              <div className="flex items-center justify-end gap-2">
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className={`min-h-[44px] px-4 py-2 rounded-xl border text-[14px] font-semibold cursor-pointer ${
                      isLightTheme ? 'border-amber-900/35 text-amber-950' : 'border-amber-400/40 text-[#F4EE8E]'
                    }`}
                  >
                    Очистить
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsSearchModalOpen(false)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 text-[14px] font-bold cursor-pointer hover:brightness-110"
                >
                  Применить
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* TRANSPARENT ORBITS & FILTERS MODAL (UNIVERSE VIEW) */}
      {isOrbitFilterModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={() => setIsOrbitFilterModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-3xl border p-5 space-y-4 backdrop-blur-xl ${modalShellClass}`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
                <div className="flex items-center gap-2">
                  <Filter size={19} />
                  <h3 className={`text-base font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                    Орбиты и фильтры
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOrbitFilterModalOpen(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/35 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-[14px] font-bold opacity-85">Выберите орбиту статуса:</div>
                {[
                  {
                    id: 'all' as const,
                    label: 'Все орбиты проектов',
                    count: orbitCounts.critical + orbitCounts.active + orbitCounts.completed,
                    icon: Globe,
                  },
                  {
                    id: 'critical' as const,
                    label: 'Критические (внутренняя орбита)',
                    count: orbitCounts.critical,
                    icon: Flame,
                  },
                  {
                    id: 'active' as const,
                    label: 'В работе (средняя орбита)',
                    count: orbitCounts.active,
                    icon: Zap,
                  },
                  {
                    id: 'completed' as const,
                    label: 'Завершенные (внешняя орбита)',
                    count: orbitCounts.completed,
                    icon: CheckCircle2,
                  },
                ].map((opt) => {
                  const IconComp = opt.icon;
                  const active = selectedStatusFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onSetStatusFilter(opt.id);
                        setIsOrbitFilterModalOpen(false);
                      }}
                      className={`w-full min-h-[44px] px-3.5 py-2 rounded-2xl border text-[14px] font-bold flex items-center justify-between gap-2 cursor-pointer transition-all ${
                        active
                          ? 'bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 border-amber-700/40'
                          : isLightTheme
                            ? 'border-amber-900/30 text-amber-950 hover:bg-amber-200/45'
                            : 'border-[#E7C768]/35 text-[#F4EE8E] hover:bg-amber-400/15'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <IconComp size={17} className="shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </span>
                      <span className="font-mono shrink-0">{opt.count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2 pt-2 border-t border-amber-500/20">
                <div className="text-[14px] font-bold opacity-85">Отображать проекты:</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'mine', label: 'Мои' },
                      { id: 'from_me', label: 'От меня' },
                      { id: 'all', label: 'Все' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onSetScopeFilter(s.id)}
                      className={`min-h-[44px] px-2 py-2 rounded-xl border text-[14px] font-bold cursor-pointer transition-all ${
                        scopeFilter === s.id
                          ? 'bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 border-amber-700/40'
                          : isLightTheme
                            ? 'border-amber-900/30 text-amber-950'
                            : 'border-[#E7C768]/35 text-[#F4EE8E]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsOrbitFilterModalOpen(false);
                    onOpenFiltersModal();
                  }}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-[14px] font-bold cursor-pointer ${
                    isLightTheme
                      ? 'border-amber-900/40 text-amber-950 hover:bg-amber-200/40'
                      : 'border-[#E7C768]/50 text-[#F4EE8E] hover:bg-amber-400/15'
                  }`}
                >
                  Расширенные фильтры ({activeFiltersCount})
                </button>
                <button
                  type="button"
                  onClick={() => setIsOrbitFilterModalOpen(false)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 text-[14px] font-bold cursor-pointer"
                >
                  Готово
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
