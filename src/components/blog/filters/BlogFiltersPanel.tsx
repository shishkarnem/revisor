import React from 'react';
import { SlidersHorizontal, X, Check, Hash } from 'lucide-react';
import { MiniAudioField } from '../../voice/MiniAudioField';

export interface HashtagCountItem {
  tag: string;
  count: number;
}

interface BlogFiltersPanelProps {
  categories: string[];
  categoryCounts: Record<string, number>;
  hashtagsWithCounts: HashtagCountItem[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  selectedHashtag: string;
  onSelectHashtag: (tag: string) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  totalPostsCount: number;
  filteredCount: number;
  isMobileFilterOpen: boolean;
  onSetMobileFilterOpen: (open: boolean) => void;
  isDesktopTagsOpen: boolean;
  onToggleDesktopTags: () => void;
}

export const BlogFiltersPanel: React.FC<BlogFiltersPanelProps> = ({
  categories,
  categoryCounts,
  hashtagsWithCounts,
  selectedCategory,
  onSelectCategory,
  selectedHashtag,
  onSelectHashtag,
  searchQuery,
  onChangeSearch,
  totalPostsCount,
  filteredCount,
  isMobileFilterOpen,
  onSetMobileFilterOpen,
  isDesktopTagsOpen,
  onToggleDesktopTags,
}) => {
  const hasActiveFilter = selectedCategory !== 'Все' || Boolean(selectedHashtag);

  return (
    <>
      {/* Mobile compact Filter button + search bar (< md) */}
      <div
        className="md:hidden flex flex-col gap-2.5 p-3 rounded-2xl bg-[#1A0F02]/75 backdrop-blur-md border border-[#E7C768]/40 shadow-[0_0_20px_rgba(244,238,142,0.12)]"
        id="blog-mobile-search-filters"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSetMobileFilterOpen(true)}
            id="btn-blog-mobile-filter"
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-bold flex items-center gap-2 shrink-0 cursor-pointer transition-all border ${
              hasActiveFilter
                ? 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] border-[#F4EE8E] font-extrabold'
                : 'bg-[#140A01]/80 text-[#F4EE8E] border-[#E7C768]/45 hover:border-[#F4EE8E]'
            }`}
          >
            <SlidersHorizontal size={16} className="shrink-0" />
            <span>Фильтр</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-xs font-extrabold tabular-nums ${
                hasActiveFilter
                  ? 'bg-[#140A01]/15 text-[#140A01]'
                  : 'bg-[#E7C768]/15 text-[#F4EE8E]'
              }`}
            >
              {filteredCount}
            </span>
          </button>

          <div className="flex-1 min-w-0 flex items-center justify-end gap-1.5 overflow-hidden">
            {hasActiveFilter ? (
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('Все');
                  onSelectHashtag('');
                }}
                id="btn-blog-mobile-clear-filter"
                className="min-h-[38px] max-w-full px-2.5 py-1 rounded-xl bg-[#140A01]/80 border border-[#E7C768]/40 text-amber-100 text-xs font-bold flex items-center gap-1.5 truncate cursor-pointer"
              >
                <span className="truncate">
                  {[selectedCategory !== 'Все' ? selectedCategory : '', selectedHashtag]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <X size={13} className="shrink-0 text-[#E7C768]" />
              </button>
            ) : (
              <span className="text-xs text-amber-200/75 font-semibold truncate">
                Все посты · {totalPostsCount}
              </span>
            )}
          </div>
        </div>

        <div className="w-full">
          <MiniAudioField
            placeholder="Поиск статей (или голосом)..."
            value={searchQuery}
            onChange={onChangeSearch}
            isLightTheme={false}
            multiline={false}
            showPlayer={false}
          />
        </div>
      </div>

      {/* Mobile Filter Modal / Drawer (< md) */}
      {isMobileFilterOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => onSetMobileFilterOpen(false)}
          id="blog-mobile-filter-backdrop"
        >
          <div
            className="w-full max-h-[82vh] rounded-t-3xl bg-[#140A01] border-t border-x border-[#E7C768]/50 p-4 pb-6 flex flex-col gap-3 shadow-[0_-12px_40px_rgba(244,238,142,0.2)]"
            onClick={(e) => e.stopPropagation()}
            id="blog-mobile-filter-drawer"
          >
            <div className="w-10 h-1.5 bg-[#E7C768]/40 rounded-full mx-auto" />
            <div className="flex items-center justify-between pb-2 border-b border-[#E7C768]/25">
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={17} className="text-[#F4EE8E]" />
                <h3 className="text-base font-extrabold text-[#F4EE8E]">
                  Фильтр ({hashtagsWithCounts.length + Math.max(0, categories.length - 1)})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onSetMobileFilterOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-amber-200/80 hover:text-white cursor-pointer"
                aria-label="Закрыть фильтр"
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 pr-1">
              {hashtagsWithCounts.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#E7C768]">
                    Хэштеги ({hashtagsWithCounts.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {hashtagsWithCounts.map(({ tag, count }) => {
                      const isActive = selectedHashtag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            onSelectHashtag(isActive ? '' : tag);
                            onSetMobileFilterOpen(false);
                          }}
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
                            isActive
                              ? 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] border-[#F4EE8E] font-extrabold'
                              : 'bg-[#1A0F02]/90 text-[#F4EE8E] border-[#E7C768]/35 hover:border-[#F4EE8E]'
                          }`}
                        >
                          <span>{tag}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-extrabold tabular-nums ${
                              isActive
                                ? 'bg-[#140A01]/15 text-[#140A01]'
                                : 'bg-[#140A01] border border-[#E7C768]/30 text-amber-100'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#E7C768]">
                  Рубрики ({categories.length})
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {categories.map((cat) => {
                    const count = categoryCounts[cat] ?? 0;
                    const isActive = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          onSelectCategory(cat);
                          onSetMobileFilterOpen(false);
                        }}
                        className={`min-h-[44px] w-full px-3.5 py-2.5 rounded-xl text-sm font-bold flex items-center justify-between gap-3 transition-all cursor-pointer border ${
                          isActive
                            ? 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] border-[#F4EE8E] font-extrabold'
                            : 'bg-[#1A0F02]/90 text-amber-100 border-[#E7C768]/30 hover:border-[#E7C768]/60'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 text-left">
                          {isActive && <Check size={15} className="shrink-0" />}
                          <span className="truncate">{cat}</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-xs font-extrabold tabular-nums shrink-0 ${
                            isActive
                              ? 'bg-[#140A01]/15 text-[#140A01]'
                              : 'bg-[#140A01] border border-[#E7C768]/30 text-[#F4EE8E]'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('Все');
                  onSelectHashtag('');
                  onSetMobileFilterOpen(false);
                }}
                className="min-h-[44px] w-full rounded-xl border border-[#E7C768]/45 text-[#F4EE8E] text-sm font-bold cursor-pointer"
              >
                Сбросить фильтр (показать все)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Desktop Search & Filter bar layout */}
      <div
        className="hidden md:flex flex-col p-4 rounded-2xl bg-[#1A0F02]/70 backdrop-blur-md border border-[#E7C768]/40 gap-3 shadow-[0_0_25px_rgba(244,238,142,0.15)]"
        id="blog-search-filters"
      >
        <div className="flex flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 w-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => onSelectCategory(cat)}
                className={`px-3.5 py-1.5 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] font-extrabold'
                    : 'bg-[#1A0F02]/60 text-amber-100 hover:bg-[#E7C768]/20 border border-[#E7C768]/30'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {hashtagsWithCounts.length > 0 && (
              <button
                type="button"
                onClick={onToggleDesktopTags}
                id="btn-blog-desktop-hashtags"
                className={`px-3.5 py-2 rounded-xl text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer border whitespace-nowrap ${
                  isDesktopTagsOpen || selectedHashtag
                    ? 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] border-[#F4EE8E] font-extrabold'
                    : 'bg-[#1A0F02]/70 text-[#F4EE8E] border-[#E7C768]/40 hover:border-[#F4EE8E]'
                }`}
              >
                <Hash size={15} />
                <span>{selectedHashtag ? selectedHashtag : `Теги (${hashtagsWithCounts.length})`}</span>
              </button>
            )}

            <div className="w-72">
              <MiniAudioField
                placeholder="Поиск статей (или голосом)..."
                value={searchQuery}
                onChange={onChangeSearch}
                isLightTheme={false}
                multiline={false}
                showPlayer={false}
              />
            </div>
          </div>
        </div>

        {(isDesktopTagsOpen || selectedHashtag) && hashtagsWithCounts.length > 0 && (
          <div
            className="pt-3 border-t border-[#E7C768]/25 flex flex-wrap items-center gap-2"
            id="blog-desktop-hashtags-bar"
          >
            {hashtagsWithCounts.map(({ tag, count }) => {
              const isActive = selectedHashtag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onSelectHashtag(isActive ? '' : tag)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] border-[#F4EE8E] font-extrabold'
                      : 'bg-[#140A01]/70 text-[#F4EE8E] border-[#E7C768]/30 hover:border-[#F4EE8E]'
                  }`}
                >
                  <span>{tag}</span>
                  <span
                    className={`tabular-nums text-[11px] ${
                      isActive ? 'text-[#140A01]/80' : 'text-amber-200/75'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
            {selectedHashtag && (
              <button
                type="button"
                onClick={() => onSelectHashtag('')}
                className="px-2.5 py-1 rounded-xl text-xs font-bold border border-amber-400/35 text-amber-200 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <X size={12} />
                <span>Сбросить тег</span>
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
};
