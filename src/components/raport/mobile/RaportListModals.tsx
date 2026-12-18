import React from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  MessageSquare,
  Search,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';

export type ReviewFilterStatusType =
  | 'all'
  | 'need_review'
  | 'ai_verified'
  | 'reviewed_with_comments'
  | 'reviewed_no_comments'
  | 'edits_accepted';

interface RaportListModalsProps {
  isLightTheme: boolean;
  isSearchModalOpen: boolean;
  onCloseSearchModal: () => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  matchedCardsCount: number;
  isStatusReviewModalOpen: boolean;
  onCloseStatusReviewModal: () => void;
  completionStatusFilter: { value: string; mode: 'DISABLED' | 'INCLUDE' | 'EXCLUDE' };
  onSelectCompletionStatus: (value: 'all' | 'SUBMITTED' | 'PENDING' | 'PLANS') => void;
  reviewFilterStatus: ReviewFilterStatusType;
  onSelectReviewStatus: (status: ReviewFilterStatusType) => void;
  totalCount: number;
  submittedCount: number;
  pendingCount: number;
  plansCount: number;
  reviewCounts: {
    all: number;
    needReview: number;
    aiVerified: number;
    reviewedWithComments: number;
    reviewedNoComments: number;
    editsAccepted: number;
  };
}

export const RaportListModals: React.FC<RaportListModalsProps> = ({
  isLightTheme,
  isSearchModalOpen,
  onCloseSearchModal,
  searchQuery,
  onSearchQueryChange,
  matchedCardsCount,
  isStatusReviewModalOpen,
  onCloseStatusReviewModal,
  completionStatusFilter,
  onSelectCompletionStatus,
  reviewFilterStatus,
  onSelectReviewStatus,
  totalCount,
  submittedCount,
  pendingCount,
  plansCount,
  reviewCounts,
}) => {
  if (typeof document === 'undefined') return null;

  const modalShellClass = isLightTheme
    ? 'bg-[#FFFBF5]/85 border-amber-900/45 text-amber-950 shadow-[0_12px_36px_rgba(140,95,20,0.2)]'
    : 'bg-[#1A0F02]/75 border-[#E7C768]/60 text-white shadow-[0_0_32px_rgba(244,238,142,0.26)]';

  const itemBaseClass = (active: boolean) =>
    active
      ? isLightTheme
        ? 'bg-amber-300/75 border-amber-900/60 text-amber-950 font-bold shadow-sm'
        : 'bg-amber-400/20 border-[#F4EE8E] text-[#F4EE8E] font-bold shadow-[0_0_15px_rgba(244,238,142,0.22)]'
      : isLightTheme
        ? 'bg-[#FAF6EC]/70 border-amber-900/30 text-amber-950 hover:bg-amber-100/70'
        : 'bg-[#140A01]/45 border-amber-400/30 text-amber-100 hover:bg-amber-400/15';

  return (
    <>
      {isSearchModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={onCloseSearchModal}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-3xl border p-5 space-y-4 backdrop-blur-xl ${modalShellClass}`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
                <div className="flex items-center gap-2">
                  <Search size={18} className={isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'} />
                  <h3 className={`text-base font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                    Поиск отчетов
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onCloseSearchModal}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/30 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="relative">
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder="Название отчета, должность или сотрудник..."
                  className={`w-full min-h-[46px] pl-10 pr-10 py-2 rounded-2xl border text-[14px] font-medium focus:outline-none ${
                    isLightTheme
                      ? 'bg-[#FFFBF5]/85 border-amber-900/40 text-amber-950 placeholder:text-amber-900/55 focus:border-amber-800'
                      : 'bg-[#140A01]/65 border-[#E7C768]/50 text-white placeholder:text-amber-200/55 focus:border-[#F4EE8E]'
                  }`}
                />
                <Search
                  size={17}
                  className={`absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    isLightTheme ? 'text-amber-900' : 'text-[#E7C768]'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchQueryChange('')}
                    aria-label="Очистить поиск"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-[14px]">
                <span className={isLightTheme ? 'text-amber-900' : 'text-amber-200/85'}>
                  Найдено в карусели: <strong>{matchedCardsCount}</strong>
                </span>
                <button
                  type="button"
                  onClick={onCloseSearchModal}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 text-[14px] font-bold cursor-pointer hover:brightness-110 active:scale-95"
                >
                  Показать
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {isStatusReviewModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
            onClick={onCloseStatusReviewModal}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-lg max-h-[85dvh] flex flex-col rounded-3xl border backdrop-blur-xl overflow-hidden ${modalShellClass}`}
            >
              <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-amber-500/20 shrink-0">
                <div className="flex items-center gap-2.5">
                  <UserCheck size={20} className={isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'} />
                  <h3 className={`text-base font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                    Статус сдачи и проверка отчетов
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onCloseStatusReviewModal}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-amber-500/30 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-5 overflow-y-auto custom-scrollbar">
                {/* Completion Status Quick Filters */}
                <div className="space-y-2.5">
                  <div className={`text-[14px] font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                    Статус сдачи за смену
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'all' as const, label: 'Все', count: totalCount, active: completionStatusFilter.mode === 'DISABLED' },
                      { id: 'SUBMITTED' as const, label: 'Сдано', count: submittedCount, active: completionStatusFilter.mode === 'INCLUDE' && completionStatusFilter.value === 'SUBMITTED' },
                      { id: 'PENDING' as const, label: 'Не сдано', count: pendingCount, active: completionStatusFilter.mode === 'INCLUDE' && completionStatusFilter.value === 'PENDING' },
                      { id: 'PLANS' as const, label: 'Планы ИИ', count: plansCount, active: completionStatusFilter.mode === 'INCLUDE' && completionStatusFilter.value === 'PLANS' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSelectCompletionStatus(opt.id)}
                        className={`min-h-[44px] px-3 py-2 rounded-2xl border text-[14px] flex items-center justify-between gap-2 transition-all cursor-pointer active:scale-95 ${itemBaseClass(opt.active)}`}
                      >
                        <span>{opt.label}</span>
                        <span className="font-bold px-2 py-0.5 rounded-full border border-amber-500/35 text-[14px]">
                          {opt.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Review Criteria */}
                <div className="space-y-2.5">
                  <div className={`text-[14px] font-bold ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
                    Проверка руководителем и ИИ
                  </div>
                  <div className="space-y-2">
                    {[
                      { id: 'all' as const, label: 'Все отчеты', count: reviewCounts.all, icon: <Check size={16} /> },
                      { id: 'need_review' as const, label: 'Требуют проверки руководителем', count: reviewCounts.needReview, icon: <Clock size={16} /> },
                      { id: 'ai_verified' as const, label: 'Проверены через ИИ', count: reviewCounts.aiVerified, icon: <Zap size={16} /> },
                      { id: 'reviewed_with_comments' as const, label: 'Проверены: есть замечания', count: reviewCounts.reviewedWithComments, icon: <MessageSquare size={16} /> },
                      { id: 'reviewed_no_comments' as const, label: 'Проверены: без правок', count: reviewCounts.reviewedNoComments, icon: <CheckCircle2 size={16} /> },
                      { id: 'edits_accepted' as const, label: 'Правки приняты сотрудником', count: reviewCounts.editsAccepted, icon: <CheckCheck size={16} /> },
                    ].map((crit) => {
                      const active = reviewFilterStatus === crit.id;
                      return (
                        <button
                          key={crit.id}
                          type="button"
                          onClick={() => {
                            onSelectReviewStatus(crit.id);
                            onCloseStatusReviewModal();
                          }}
                          className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl border text-[14px] text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer active:scale-98 ${itemBaseClass(active)}`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="shrink-0">{crit.icon}</span>
                            <span className="break-words leading-snug">{crit.label}</span>
                          </span>
                          <span className="font-bold px-2 py-0.5 rounded-full border border-amber-500/35 shrink-0 text-[14px]">
                            {crit.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-amber-500/20 flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={onCloseStatusReviewModal}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 text-[14px] font-bold cursor-pointer hover:brightness-110 active:scale-95"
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
