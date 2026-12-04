import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Pin, PinOff, Search, X } from 'lucide-react';
import { BlogPost } from '../../types';

export const MAX_PINNED_BLOG_POSTS = 10;

export function sortBlogPostsPinnedFirst(list: BlogPost[]): BlogPost[] {
  return [...list].sort((a, b) => {
    const aPinned = Boolean(a.is_pinned);
    const bPinned = Boolean(b.is_pinned);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    if (aPinned && bPinned) {
      const aOrd = typeof a.pin_order === 'number' && a.pin_order > 0 ? a.pin_order : 999999;
      const bOrd = typeof b.pin_order === 'number' && b.pin_order > 0 ? b.pin_order : 999999;
      if (aOrd !== bOrd) return aOrd - bOrd;
    }
    const aTime = new Date(a.published_at || a.created_at || 0).getTime();
    const bTime = new Date(b.published_at || b.created_at || 0).getTime();
    return bTime - aTime;
  });
}

function broadcastBlogSync() {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('ii_rr_db_sync');
      bc.postMessage({ table: 'blog_posts', action: 'update' });
      bc.close();
    }
  } catch {
    // ignore BroadcastChannel failures
  }
}

export async function toggleBlogPostPinApi(
  post: BlogPost
): Promise<{ success: boolean; post?: BlogPost; pinnedCount?: number; error?: string }> {
  const res = await fetch(`/api/blog/posts/${encodeURIComponent(post.id)}/pin`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_pinned: !post.is_pinned }),
  });
  const data = await res.json();
  if (data.success) broadcastBlogSync();
  return data;
}

export async function saveBlogPinnedIdsApi(
  pinnedIds: string[]
): Promise<{ success: boolean; pinnedIds?: string[]; posts?: BlogPost[]; error?: string }> {
  const res = await fetch('/api/blog/posts/pins', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pinnedIds }),
  });
  const data = await res.json();
  if (data.success) broadcastBlogSync();
  return data;
}

interface PinnedBlogPostsModalProps {
  isOpen: boolean;
  isDark?: boolean;
  posts: BlogPost[];
  saving?: boolean;
  onClose: () => void;
  onSavePinnedIds: (pinnedIds: string[]) => Promise<void> | void;
}

export const PinnedBlogPostsModal: React.FC<PinnedBlogPostsModalProps> = ({
  isOpen,
  isDark = true,
  posts,
  saving = false,
  onClose,
  onSavePinnedIds,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [limitHint, setLimitHint] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const initialPinned = sortBlogPostsPinnedFirst(posts)
      .filter((p) => Boolean(p.is_pinned))
      .slice(0, MAX_PINNED_BLOG_POSTS)
      .map((p) => p.id);
    setSelectedIds(initialPinned);
    setSearchQuery('');
    setLimitHint(null);
  }, [isOpen, posts]);

  const postsById = useMemo(() => {
    const map = new Map<string, BlogPost>();
    for (const p of posts) map.set(p.id, p);
    return map;
  }, [posts]);

  const selectedPosts = useMemo(
    () => selectedIds.map((id) => postsById.get(id)).filter((p): p is BlogPost => Boolean(p)),
    [selectedIds, postsById]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q)
      );
    });
  }, [posts, searchQuery]);

  if (!isOpen) return null;

  const toggleSelect = (id: string) => {
    setLimitHint(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= MAX_PINNED_BLOG_POSTS) {
        setLimitHint('Достигнут лимит: можно закрепить максимум 10 статей. Сначала уберите одну из выбранных.');
        return prev;
      }
      return [...prev, id];
    });
  };

  const moveSelected = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= selectedIds.length) return;
    setSelectedIds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const modalBoxClass = isDark
    ? 'bg-[#140A01]/95 border-[#E7C768]/55 text-white shadow-[0_0_40px_rgba(244,238,142,0.22)]'
    : 'bg-[#FFFBF5]/95 border-amber-900/35 text-amber-950 shadow-2xl';

  const cardClass = isDark
    ? 'bg-[#1A0F02]/80 border-amber-400/30 text-white'
    : 'bg-[#FAF6EC]/90 border-amber-900/25 text-amber-950';

  const mutedClass = isDark ? 'text-amber-200/80' : 'text-amber-900/80';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-md"
      id="pinned-blog-posts-modal-backdrop"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-5xl max-h-[92vh] rounded-3xl border backdrop-blur-xl flex flex-col overflow-hidden ${modalBoxClass}`}
        id="pinned-blog-posts-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`p-4 sm:p-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isDark ? 'border-amber-400/25' : 'border-amber-900/20'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <Pin size={18} className={isDark ? 'text-[#F4EE8E] shrink-0' : 'text-amber-800 shrink-0'} />
              <h3 className={`text-base sm:text-lg font-extrabold ${isDark ? 'text-[#F4EE8E]' : 'text-amber-950'}`}>
                Закреплённые статьи блога (для всех пользователей)
              </h3>
            </div>
            <p className={`text-sm ${mutedClass}`}>
              Выбрано: <span className="font-extrabold">{selectedPosts.length} из {MAX_PINNED_BLOG_POSTS}</span>. Они показываются первыми в заданном порядке для всех посетителей сайта.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно закрепления статей"
            className={`self-end sm:self-auto p-2 rounded-xl border transition-colors cursor-pointer ${
              isDark
                ? 'border-amber-400/30 text-amber-200 hover:border-[#F4EE8E] hover:text-[#F4EE8E]'
                : 'border-amber-900/25 text-amber-900 hover:border-amber-800'
            }`}
          >
            <X size={18} />
          </button>
        </div>

        {limitHint && (
          <div
            className={`mx-4 sm:mx-5 mt-3 p-3 rounded-2xl border text-sm font-semibold ${
              isDark
                ? 'bg-[#1A0F02] border-[#F4EE8E]/60 text-[#F4EE8E]'
                : 'bg-[#FAF6EC] border-amber-800 text-amber-950'
            }`}
          >
            {limitHint}
          </div>
        )}

        {/* Body 2 columns on lg, stacked cleanly on mobile */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Selected & Ordered Pinned Slots */}
          <div className={`lg:col-span-5 rounded-2xl border p-4 space-y-3 ${cardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <h4 className={`text-sm font-extrabold ${isDark ? 'text-[#F4EE8E]' : 'text-amber-950'}`}>
                Порядок показа вверху блога ({selectedPosts.length}/{MAX_PINNED_BLOG_POSTS})
              </h4>
              {selectedPosts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([]);
                    setLimitHint(null);
                  }}
                  className={`text-sm font-bold underline cursor-pointer ${
                    isDark ? 'text-amber-200 hover:text-[#F4EE8E]' : 'text-amber-900 hover:text-amber-950'
                  }`}
                >
                  Очистить все
                </button>
              )}
            </div>

            {selectedPosts.length === 0 ? (
              <div
                className={`p-4 rounded-xl border text-sm leading-relaxed ${
                  isDark ? 'border-amber-400/20 text-amber-200/80' : 'border-amber-900/20 text-amber-900/80'
                }`}
              >
                Сейчас ни одна статья не закреплена. Выберите до 10 статей справа, чтобы зафиксировать их наверху блога для всех пользователей.
              </div>
            ) : (
              <div className="space-y-2 max-h-[340px] lg:max-h-[440px] overflow-y-auto pr-1" id="pinned-order-list">
                {selectedPosts.map((post, idx) => (
                  <div
                    key={post.id}
                    className={`rounded-xl border p-2.5 flex items-center gap-2.5 ${
                      isDark ? 'border-[#E7C768]/45 bg-[#140A01]/80' : 'border-amber-900/25 bg-[#FFFBF5]'
                    }`}
                  >
                    <span
                      className={`px-2 py-0.5 rounded-lg text-sm font-extrabold shrink-0 ${
                        isDark
                          ? 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01]'
                          : 'bg-gradient-to-r from-[#E7C768] to-[#D4AF37] text-amber-950'
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-bold line-clamp-2 ${isDark ? 'text-white' : 'text-amber-950'}`}>
                        {post.title}
                      </p>
                      <p className={`text-sm truncate ${mutedClass}`}>{post.category || 'Блог'}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSelected(idx, -1)}
                        title="Поднять выше"
                        className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-35 ${
                          isDark
                            ? 'border-amber-400/30 text-[#F4EE8E] hover:bg-amber-400/15'
                            : 'border-amber-900/25 text-amber-900 hover:bg-amber-100'
                        }`}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === selectedPosts.length - 1}
                        onClick={() => moveSelected(idx, 1)}
                        title="Опустить ниже"
                        className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-35 ${
                          isDark
                            ? 'border-amber-400/30 text-[#F4EE8E] hover:bg-amber-400/15'
                            : 'border-amber-900/25 text-amber-900 hover:bg-amber-100'
                        }`}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSelect(post.id)}
                        title="Убрать из закрепа"
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          isDark
                            ? 'border-amber-400/30 text-amber-200 hover:border-red-400 hover:text-red-300'
                            : 'border-amber-900/25 text-amber-900 hover:border-red-700 hover:text-red-700'
                        }`}
                      >
                        <PinOff size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* All Posts Catalog Picker */}
          <div className={`lg:col-span-7 rounded-2xl border p-4 space-y-3 ${cardClass}`}>
            <div className="relative">
              <Search
                size={16}
                className={`absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${mutedClass}`}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Найти статью для закрепления..."
                className={`w-full pl-9 pr-3 py-2 text-sm rounded-xl border focus:outline-none ${
                  isDark
                    ? 'bg-[#140A01] border-amber-400/30 text-white placeholder-amber-200/45 focus:border-[#F4EE8E]'
                    : 'bg-[#FFFBF5] border-amber-900/25 text-amber-950 placeholder-amber-900/45 focus:border-amber-800'
                }`}
                id="pinned-modal-search-input"
              />
            </div>

            <div className="space-y-2 max-h-[360px] lg:max-h-[420px] overflow-y-auto pr-1" id="pinned-catalog-list">
              {filteredCatalog.length === 0 ? (
                <p className={`text-sm text-center py-6 ${mutedClass}`}>Статьи по вашему запросу не найдены.</p>
              ) : (
                filteredCatalog.map((post) => {
                  const pinIndex = selectedIds.indexOf(post.id);
                  const isSelected = pinIndex !== -1;
                  const limitReached = !isSelected && selectedIds.length >= MAX_PINNED_BLOG_POSTS;

                  return (
                    <div
                      key={post.id}
                      className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                        isSelected
                          ? isDark
                            ? 'border-[#F4EE8E] bg-amber-400/15'
                            : 'border-amber-800 bg-amber-100/80'
                          : isDark
                            ? 'border-amber-400/20 bg-[#140A01]/60 hover:border-amber-400/50'
                            : 'border-amber-900/20 bg-[#FFFBF5] hover:border-amber-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className={`text-sm font-bold line-clamp-2 ${isDark ? 'text-white' : 'text-amber-950'}`}>
                          {post.title}
                        </p>
                        <div className={`flex flex-wrap items-center gap-2 text-sm ${mutedClass}`}>
                          <span>{post.category || 'Блог'}</span>
                          {post.date && <span>· {post.date}</span>}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleSelect(post.id)}
                        disabled={limitReached}
                        className={`px-3 py-1.5 rounded-xl text-sm font-bold border inline-flex items-center justify-center gap-1.5 shrink-0 transition-all cursor-pointer disabled:opacity-45 ${
                          isSelected
                            ? 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] border-transparent font-extrabold'
                            : isDark
                              ? 'border-amber-400/35 text-[#F4EE8E] hover:bg-amber-400/15'
                              : 'border-amber-900/30 text-amber-950 hover:bg-amber-100'
                        }`}
                      >
                        <Pin size={14} />
                        <span>{isSelected ? `Закреплено #${pinIndex + 1}` : 'Закрепить'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className={`p-4 sm:p-5 border-t flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 ${
            isDark ? 'border-amber-400/25' : 'border-amber-900/20'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2.5 rounded-xl border text-sm font-bold cursor-pointer ${
              isDark
                ? 'border-amber-400/35 text-amber-100 hover:bg-amber-400/10'
                : 'border-amber-900/30 text-amber-950 hover:bg-amber-100'
            }`}
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSavePinnedIds(selectedIds)}
            id="btn-save-pinned-posts"
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-extrabold hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Сохранение...' : `Сохранить для всех (${selectedIds.length}/10)`}
          </button>
        </div>
      </div>
    </div>
  );
};
