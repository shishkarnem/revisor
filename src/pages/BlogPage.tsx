import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  ArrowLeft, Calendar, Clock, Sparkles, 
  ChevronRight, BookOpen, FileText, TrendingUp, ExternalLink, Pin
} from 'lucide-react';
import { BlogPost, UserProfile } from '../types';
import { DEFAULT_BLOG_POSTS } from '../data/defaultBlogPosts';
import MarkdownRenderer from '../components/MarkdownRenderer';
import { TgButtonsBlock } from '../components/blog/rich/TgInteractiveBlocks';
import { TgGalleryBlock, TgVideoBlock } from '../components/blog/rich/TgMediaBlocks';
import { resolvePostHeroAndExtraMedia } from '../components/blog/rich/blogMediaStandard';
import { CopyableBlogImage, buildBlogImageProxyUrl } from '../components/blog/CopyableBlogImage';
import { isSafeBlogUrl, isVideoMediaUrl, parseButtonsMatrix } from '../components/blog/rich/savRichTypes';
import CommentsSection from '../components/CommentsSection';
import InteractiveGoldenWaves from '../components/InteractiveGoldenWaves';
import { usePageSeo } from '../utils/seo/usePageSeo';
import { extractBlogHashtags, normalizeBlogHashtagQuery } from '../utils/blog/hashtags';
import { BlogFiltersPanel } from '../components/blog/filters/BlogFiltersPanel';

interface BlogPageProps {
  onNavigate: (path: string) => void;
  activePostId?: string;
  currentUser: UserProfile | null;
}

const formatMobilePostDateTime = (post: BlogPost): string => {
  const isoCandidate = post.published_at || post.created_at || post.updated_at;
  if (isoCandidate) {
    const parsed = new Date(isoCandidate);
    if (!Number.isNaN(parsed.getTime())) {
      const dd = String(parsed.getDate()).padStart(2, '0');
      const mm = String(parsed.getMonth() + 1).padStart(2, '0');
      const yy = String(parsed.getFullYear()).slice(-2);
      const hh = String(parsed.getHours()).padStart(2, '0');
      const min = String(parsed.getMinutes()).padStart(2, '0');
      return `${dd}.${mm}.${yy} ${hh}:${min}`;
    }
  }
  return post.date || '';
};

const BlogCardMedia: React.FC<{ post: BlogPost; compactMobile?: boolean }> = ({ post, compactMobile = false }) => {
  const rawCover = [post.cover_image_url, post.image, post.cover_image].find(
    (u): u is string => typeof u === 'string' && Boolean(u.trim()) && !isVideoMediaUrl(u)
  ) || '';
  const hasVideo = isSafeBlogUrl(post.cover_video_url);

  const [imgSrc, setImgSrc] = useState(rawCover);
  const [proxyTried, setProxyTried] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setImgSrc(rawCover);
    setProxyTried(false);
    setImgFailed(false);
    setVideoFailed(false);
  }, [rawCover, post.cover_video_url]);

  if (!hasVideo && !rawCover && !compactMobile) return null;

  return (
    <div
      className={`relative overflow-hidden bg-[#1A0F02]/80 border-b border-[#E7C768]/25 ${
        compactMobile ? 'h-24' : 'h-48'
      }`}
    >
      {hasVideo && !videoFailed ? (
        <video
          src={post.cover_video_url}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          onError={() => setVideoFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : imgSrc && !imgFailed ? (
        <img
          src={imgSrc}
          alt={post.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => {
            if (!proxyTried) {
              setProxyTried(true);
              setImgSrc(buildBlogImageProxyUrl(rawCover));
            } else {
              setImgFailed(true);
            }
          }}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#231505] to-[#140A01] px-2.5 text-center">
          <span className={`${compactMobile ? 'text-xs' : 'text-sm'} font-bold text-[#F4EE8E]/75 line-clamp-2`}>
            {post.title}
          </span>
        </div>
      )}

      {compactMobile && post.is_pinned && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-black/45 to-transparent" />
          <span
            aria-label="Закреплено"
            title="Закреплено"
            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-gradient-to-br from-[#F4EE8E] to-[#D99E41] text-[#140A01] flex items-center justify-center shadow-md"
          >
            <Pin size={12} />
          </span>
        </>
      )}
    </div>
  );
};

export default function BlogPage({ onNavigate, activePostId, currentUser }: BlogPageProps) {
  const [blogPosts, setBlogPosts] = useState<BlogPost[]>([]);
  const [isLoadingPosts, setIsLoadingPosts] = useState<boolean>(true);
  const [detailPost, setDetailPost] = useState<BlogPost | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(Boolean(activePostId));
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState<boolean>(false);
  const [isDesktopTagsOpen, setIsDesktopTagsOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('q') || '';
    }
    return '';
  });
  const [selectedCategory, setSelectedCategory] = useState('Все');
  const [selectedHashtag, setSelectedHashtag] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return normalizeBlogHashtagQuery(new URLSearchParams(window.location.search).get('tag'));
    }
    return '';
  });

  const categories = ['Все', ...Array.from(new Set(blogPosts.map(p => p.category).filter(Boolean)))];

  const getPostHashtags = React.useCallback((post: BlogPost): string[] => {
    if (Array.isArray(post.hashtags) && post.hashtags.length > 0) {
      return post.hashtags;
    }
    return extractBlogHashtags(post.tags, post.content);
  }, []);

  const categoryCounts = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matching = blogPosts.filter((p) => {
      const matchesQ = !q || p.title.toLowerCase().includes(q) || (p.summary || '').toLowerCase().includes(q);
      const matchesTag = !selectedHashtag || getPostHashtags(p).includes(selectedHashtag);
      return matchesQ && matchesTag;
    });
    const counts: Record<string, number> = { Все: matching.length };
    for (const p of matching) {
      if (p.category) {
        counts[p.category] = (counts[p.category] || 0) + 1;
      }
    }
    return counts;
  }, [blogPosts, searchQuery, selectedHashtag, getPostHashtags]);

  const hashtagsWithCounts = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matching = blogPosts.filter((p) => {
      const matchesQ = !q || p.title.toLowerCase().includes(q) || (p.summary || '').toLowerCase().includes(q);
      const matchesCat = selectedCategory === 'Все' || p.category === selectedCategory;
      return matchesQ && matchesCat;
    });
    const map = new Map<string, number>();
    for (const p of matching) {
      for (const h of getPostHashtags(p)) {
        map.set(h, (map.get(h) || 0) + 1);
      }
    }
    if (selectedHashtag && !map.has(selectedHashtag)) {
      map.set(selectedHashtag, 0);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
      .map(([tag, count]) => ({ tag, count }));
  }, [blogPosts, searchQuery, selectedCategory, selectedHashtag, getPostHashtags]);

  // Load summary list quickly (~20KB instead of >1MB with full bodies)
  const loadPosts = () => {
    fetch('/api/blog/posts?summaryOnly=1')
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.posts) && data.posts.length > 0) {
          setBlogPosts(data.posts);
        } else {
          setBlogPosts(DEFAULT_BLOG_POSTS);
        }
      })
      .catch(err => {
        console.error('Failed to fetch blog posts from API, falling back to defaults:', err);
        setBlogPosts(DEFAULT_BLOG_POSTS);
      })
      .finally(() => {
        setIsLoadingPosts(false);
      });
  };

  const loadSinglePost = (postIdOrSlug: string) => {
    setIsLoadingDetail(true);
    fetch(`/api/blog/posts/${encodeURIComponent(postIdOrSlug)}`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(data => {
        if (data.success && data.post) {
          setDetailPost(data.post);
          return;
        }
        const fallback = DEFAULT_BLOG_POSTS.find(p => p.id === postIdOrSlug || p.slug === postIdOrSlug) || null;
        setDetailPost(fallback);
      })
      .catch(() => {
        const fallback = DEFAULT_BLOG_POSTS.find(p => p.id === postIdOrSlug || p.slug === postIdOrSlug) || null;
        setDetailPost(fallback);
      })
      .finally(() => {
        setIsLoadingDetail(false);
      });
  };

  useEffect(() => {
    if (!activePostId) {
      setDetailPost(null);
      setIsLoadingDetail(false);
      return;
    }
    loadSinglePost(activePostId);
  }, [activePostId]);

  useEffect(() => {
    loadPosts();
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('ii_rr_db_sync');
        bc.onmessage = (evt: MessageEvent) => {
          if (evt.data?.table === 'blog_posts' || evt.data?.table === 'all') {
            loadPosts();
            if (activePostId) {
              loadSinglePost(activePostId);
            }
          }
        };
      }
    } catch {
      // BroadcastChannel unavailable
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadPosts();
        if (activePostId) {
          loadSinglePost(activePostId);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (bc) bc.close();
    };
  }, [activePostId]);

  const listMatchedPost = blogPosts.find(p => p.id === activePostId || (p.slug && p.slug === activePostId));
  const detailMatchesActive =
    detailPost && activePostId && (detailPost.id === activePostId || detailPost.slug === activePostId);
  const activePost = activePostId
    ? (detailMatchesActive ? detailPost : (listMatchedPost?.content ? listMatchedPost : undefined))
    : undefined;
  const activeMediaPlan = activePost ? resolvePostHeroAndExtraMedia(activePost) : null;

  const activePostHashtags = activePost ? getPostHashtags(activePost) : [];

  useEffect(() => {
    if (activePostId || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const trimmed = searchQuery.trim();
    if (trimmed) {
      url.searchParams.set('q', trimmed);
    } else {
      url.searchParams.delete('q');
    }
    if (selectedHashtag) {
      url.searchParams.set('tag', selectedHashtag);
    } else {
      url.searchParams.delete('tag');
    }
    const nextUrl = `${url.pathname}${url.search}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, [searchQuery, selectedHashtag, activePostId]);

  const handleSelectHashtag = (tag: string) => {
    const normalized = normalizeBlogHashtagQuery(tag);
    if (!normalized) return;
    setSelectedHashtag(normalized);
    if (activePostId) {
      onNavigate(`/blog?tag=${encodeURIComponent(normalized)}`);
    }
  };

  const seoConfig = React.useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ii-rr.ru';
    const toAbs = (img?: string) => {
      if (!img) return `https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKglyGHQMIl8GO04QAiFmJgkpPTkpNBwHWRxecSN9Yw0KMg0ZEyETAjceCgoBGFEKDR4QURx7Lj84bBYpNQQeLA8YFgdnGHEWMGMtN05yTm9kWVx2bl1SGBMkTzhDL1JEJjw_EgstGT0CNywaIC0xBGA3AAwZVgAuOy4GJH9dVHVpW19rZFYD.jpg`;
      if (img.startsWith('http://') || img.startsWith('https://')) {
        return img.includes('unsplash.com') ? `https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKglyGHQMIl8GO04QAiFmJgkpPTkpNBwHWRxecSN9Yw0KMg0ZEyETAjceCgoBGFEKDR4QURx7Lj84bBYpNQQeLA8YFgdnGHEWMGMtN05yTm9kWVx2bl1SGBMkTzhDL1JEJjw_EgstGT0CNywaIC0xBGA3AAwZVgAuOy4GJH9dVHVpW19rZFYD.jpg` : img;
      }
      return `${origin}${img.startsWith('/') ? '' : '/'}${img}`;
    };

    if (activePost) {
      const slugOrId = activePost.slug || activePost.id;
      const postPath = `/blog/${slugOrId}`;
      const postUrl = `${origin}${postPath}`;
      const pageTitle = `${activePost.seoTitle || activePost.title} | Блог ИИ Ревизор & ИИ Рапорт`;
      const desc = activePost.seoDesc || activePost.summary || activePost.title;
      const ogTitle = activePost.og_title || activePost.seoTitle || activePost.title;
      const ogDescription = activePost.og_description || desc;
      const keywords = activePost.seoKeywords || activePost.category || 'ИИ Ревизор, ИИ Рапорт';
      const coverCandidate = [activePost.cover_image_url, activePost.image, activePost.cover_image].find(
        (u) => typeof u === 'string' && u.trim() && !isVideoMediaUrl(u)
      );
      const absImage = toAbs(coverCandidate);

      let parsedFaq: Array<{ question: string; answer: string }> = [];
      if (activePost.faq_json) {
        try {
          const rawFaq = typeof activePost.faq_json === 'string' ? JSON.parse(activePost.faq_json) : activePost.faq_json;
          if (Array.isArray(rawFaq)) {
            parsedFaq = rawFaq.filter(
              (f: any) => f && typeof f === 'object' && String(f.question || '').trim() && String(f.answer || '').trim()
            );
          }
        } catch {
          // ignore malformed faq_json
        }
      }

      const graph: Record<string, unknown>[] = [
        {
          '@type': 'TechArticle',
          headline: activePost.title,
          alternativeHeadline: ogTitle,
          description: desc,
          image: [absImage],
          url: postUrl,
          mainEntityOfPage: { '@type': 'WebPage', '@id': postUrl },
          author: { '@type': 'Person', name: activePost.author || 'Игорь Давыдов' },
          publisher: {
            '@type': 'Organization',
            name: 'ООО РентРоп — ИИ Ревизор & ИИ Рапорт',
            logo: { '@type': 'ImageObject', url: 'https://file.pro-talk.ru/tgf/GgMpJwQ9JCkYKglyGHQPNGNjO04SHD8GHjUsO189BgAAQTVZKRhQHAVJFUoZEyQqNS0sKx1iPW8KBggIdgUjExITMzg4NRQmEVBrZVICawB2UgdrCjgNKQkRJBVyNhwhaT8nQz0CdhBRAyAcKD4sGAMiDDQMAzouHg5oB3dWCmN4.png' }
          },
          keywords,
          inLanguage: 'ru-RU'
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Главная', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'Блог', item: `${origin}/blog` },
            { '@type': 'ListItem', position: 3, name: activePost.title, item: postUrl }
          ]
        }
      ];

      if (parsedFaq.length > 0) {
        graph.push({
          '@type': 'FAQPage',
          mainEntity: parsedFaq.map((item) => ({
            '@type': 'Question',
            name: String(item.question).trim(),
            acceptedAnswer: {
              '@type': 'Answer',
              text: String(item.answer).trim()
            }
          }))
        });
      }

      return {
        title: pageTitle,
        description: desc,
        ogTitle,
        ogDescription,
        keywords,
        path: postPath,
        ogType: 'article' as const,
        image: absImage,
        imageAlt: activePost.title,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': graph
        }
      };
    }

    const listTitle = 'Блог и База знаний | ИИ Ревизор & ИИ Рапорт';
    const listDesc =
      'Экспертные статьи о внедрении ИИ в бизнес: голосовые отчеты сотрудников, контроль чек-листов, аудит смет КС-2/КС-3, Telegram-боты и геймификация.';
    return {
      title: listTitle,
      description: listDesc,
      keywords: 'блог ИИ Ревизор, статьи про ИИ в бизнесе, голосовые отчеты, аудит смет КС-2, Telegram бот отчетов',
      path: '/blog',
      ogType: 'website' as const,
      image: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKglyGHQMIl8GO04QAiFmJgkpPTkpNBwHWRxecSN9Yw0KMg0ZEyETAjceCgoBGFEKDR4QURx7Lj84bBYpNQQeLA8YFgdnGHEWMGMtN05yTm9kWVx2bl1SGBMkTzhDL1JEJjw_EgstGT0CNywaIC0xBGA3AAwZVgAuOy4GJH9dVHVpW19rZFYD.jpg',
      imageWidth: 1280,
      imageHeight: 756,
      imageAlt: 'Блог ИИ Ревизор & ИИ Рапорт',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'Blog',
            name: listTitle,
            description: listDesc,
            url: `${origin}/blog`,
            inLanguage: 'ru-RU'
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Главная', item: `${origin}/` },
              { '@type': 'ListItem', position: 2, name: 'Блог', item: `${origin}/blog` }
            ]
          }
        ]
      }
    };
  }, [activePost]);

  usePageSeo(seoConfig);

  const filteredPosts = blogPosts.filter(post => {
    const matchesSearch = post.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          post.summary.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === 'Все' || post.category === selectedCategory;
    const matchesHashtag = !selectedHashtag || getPostHashtags(post).includes(selectedHashtag);
    return matchesSearch && matchesCategory && matchesHashtag;
  });

  return (
    <div className="min-h-screen bg-[#140A01] text-white pt-2 sm:pt-4 pb-24 md:pb-16 px-3 sm:px-6 relative" id="blog-page-container">
      
      {/* Global Interactive Golden Waves Parallax Background */}
      <InteractiveGoldenWaves />

      <div className="max-w-7xl mx-auto relative z-10">
        
        {/* Render Single Post Detail View */}
        {activePostId && !activePost && isLoadingDetail ? (
          <div className="max-w-4xl mx-auto space-y-6" id="blog-post-detail-loading">
            <div className="h-10 w-56 rounded-xl bg-[#1A0F02]/70 border border-[#E7C768]/30 animate-pulse" />
            <div className="h-12 w-3/4 rounded-2xl bg-[#1A0F02]/70 border border-[#E7C768]/30 animate-pulse" />
            <div className="h-96 rounded-3xl bg-[#1A0F02]/70 border border-[#E7C768]/30 animate-pulse" />
          </div>
        ) : activePost ? (
          <motion.article 
            initial={{ opacity: 0, y: 15 }} 
            animate={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto space-y-8"
            id={`blog-post-detail-${activePost.id}`}
          >
            {/* Go Back button */}
            <button 
              onClick={() => onNavigate('/blog')}
              className="inline-flex items-center gap-2 text-sm font-bold text-[#F4EE8E] hover:text-white transition-colors cursor-pointer bg-[#1A0F02]/70 backdrop-blur-md px-4 py-2 rounded-xl border border-[#E7C768]/40"
              id="btn-back-to-blogs"
            >
              <ArrowLeft size={16} />
              <span>Вернуться к списку статей</span>
            </button>

            {/* Post Header */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {activePost.is_pinned && (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-extrabold">
                    <Pin size={14} />
                    <span>Закреплено</span>
                  </span>
                )}
                <span className="inline-block px-3.5 py-1 rounded-full bg-[#1A0F02]/70 border border-[#E7C768]/40 text-[#F4EE8E] text-sm font-bold">
                  {activePost.category}
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-[#F4EE8E] leading-tight font-sans">
                {activePost.title}
              </h1>

              {/* Author & Meta */}
              <div className="flex flex-wrap items-center gap-y-2 gap-x-6 text-sm text-amber-100/90 border-b border-[#E7C768]/25 pb-6">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#F4EE8E] to-[#D99E41] text-[#140A01] flex items-center justify-center font-bold text-sm">
                    {activePost.author ? activePost.author[0] : '✍️'}
                  </div>
                  <div>
                    <p className="font-bold text-white text-sm">{activePost.author}</p>
                    <p className="text-sm text-[#E7C768]">{activePost.authorRole}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Calendar size={15} className="text-[#E7C768]" />
                  <span>{activePost.date}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock size={15} className="text-[#E7C768]" />
                  <span>{activePost.readTime} чтения</span>
                </div>
                {isSafeBlogUrl(activePost.telegram_post_url) && (
                  <a
                    href={activePost.telegram_post_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#F4EE8E] hover:text-white underline transition-colors"
                  >
                    <span>Пост в Telegram</span>
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>

              {activePost.summary && (
                <p className="text-base text-amber-100/90 leading-relaxed pt-1">
                  {activePost.summary}
                </p>
              )}
            </div>

            {/* Content formatted in Markdown with Gold gradients & Telegram rich blocks */}
            <div className="bg-[#1A0F02]/70 backdrop-blur-md border border-[#E7C768]/40 p-5 sm:p-10 rounded-3xl shadow-[0_0_30px_rgba(244,238,142,0.15)] space-y-6">
              {activeMediaPlan?.heroVideoItem && (
                <TgVideoBlock item={activeMediaPlan.heroVideoItem} />
              )}
              {!activeMediaPlan?.heroVideoItem && activeMediaPlan?.heroCoverImage && (
                <CopyableBlogImage
                  src={activeMediaPlan.heroCoverImage}
                  alt={activePost.title}
                  variant="cover"
                />
              )}

              <MarkdownRenderer
                content={activePost.content}
                excludeImages={[]}
              />

              {activeMediaPlan && activeMediaPlan.extraMedia.length > 0 && (
                <TgGalleryBlock items={activeMediaPlan.extraMedia} />
              )}

              {activePost.buttons_json &&
                !String(activePost.content || '').includes('tg-buttons') &&
                parseButtonsMatrix(activePost.buttons_json).length > 0 && (
                  <div className="pt-4 border-t border-[#E7C768]/25">
                    <TgButtonsBlock buttons={activePost.buttons_json} />
                  </div>
                )}

              {activePostHashtags.length > 0 && (
                <div className="pt-4 border-t border-[#E7C768]/25 flex flex-wrap items-center gap-2" id="blog-post-hashtags">
                  {activePostHashtags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleSelectHashtag(tag)}
                      className="px-3 py-1 rounded-xl bg-[#140A01]/85 border border-[#E7C768]/45 text-[#F4EE8E] hover:bg-gradient-to-r hover:from-[#F4EE8E] hover:to-[#D99E41] hover:text-[#140A01] text-sm font-bold transition-all cursor-pointer"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Social Share / Promotional CTA Box */}
            <div className="p-6 rounded-2xl bg-[#1A0F02]/70 backdrop-blur-md border border-[#E7C768]/45 flex flex-col md:flex-row justify-between items-start md:items-center gap-5 shadow-[0_0_25px_rgba(244,238,142,0.2)]" id="blog-article-promo-cta">
              <div className="text-left space-y-1.5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1A0F02]/70 border border-[#E7C768]/40 text-[#F4EE8E] text-sm font-bold">
                  <Sparkles size={14} />
                  <span>Спецпредложение для бизнеса</span>
                </span>
                <h4 className="text-base sm:text-lg font-extrabold text-[#F4EE8E] font-sans">
                  Запустите ИИ-Ревизор + ИИ-Рапорт на 7 дней бесплатно
                </h4>
                <p className="text-sm text-amber-100/90 leading-normal">
                  Внедрите голосовые отчеты в Telegram, проверку чек-листов с ИИ-оценкой качества и аудит смет КС-2/КС-3. За приглашение партнеров в ИИ-Рекрутер начисляется бонус +1000 RR.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                <button 
                  onClick={() => onNavigate('/')}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-extrabold hover:brightness-110 active:scale-95 transition-all cursor-pointer font-sans"
                >
                  Попробовать бесплатно
                </button>
                <a
                  href="https://hr-rr.ru/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-[#1A0F02]/70 border border-[#E7C768]/45 text-[#F4EE8E] text-sm font-bold hover:border-[#F4EE8E] transition-all no-underline"
                >
                  ИИ-Рекрутер (+1000 RR)
                </a>
              </div>
            </div>

            {/* Comments and reactions section */}
            <CommentsSection 
              entityId={`post-${activePost.id}`} 
              entityType="post" 
              entityTitle={activePost.title} 
              currentUser={currentUser} 
            />

          </motion.article>
        ) : (
          /* Render Blog Post Listing View */
          <div className="space-y-5" id="blog-list-view">

            <BlogFiltersPanel
              categories={categories}
              categoryCounts={categoryCounts}
              hashtagsWithCounts={hashtagsWithCounts}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              selectedHashtag={selectedHashtag}
              onSelectHashtag={setSelectedHashtag}
              searchQuery={searchQuery}
              onChangeSearch={setSearchQuery}
              totalPostsCount={blogPosts.length}
              filteredCount={filteredPosts.length}
              isMobileFilterOpen={isMobileFilterOpen}
              onSetMobileFilterOpen={setIsMobileFilterOpen}
              isDesktopTagsOpen={isDesktopTagsOpen}
              onToggleDesktopTags={() => setIsDesktopTagsOpen((prev) => !prev)}
            />

            {/* Promotional Ecosystem Banner in Blog */}
            <div
              className="rounded-3xl bg-[#1A0F02]/70 backdrop-blur-md border border-[#E7C768]/50 p-5 sm:p-7 shadow-[0_0_30px_rgba(244,238,142,0.22)] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6"
              id="blog-promo-banner"
            >
              <div className="space-y-2.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-extrabold">
                    <Sparkles size={14} />
                    <span>Реклама экосистемы</span>
                  </span>
                  <span className="px-3 py-1 rounded-full bg-[#1A0F02]/70 border border-[#E7C768]/40 text-[#F4EE8E] text-sm font-bold">
                    7 дней бесплатно на старте
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#F4EE8E] leading-snug font-sans">
                  ИИ-Ревизор + ИИ-Рапорт: автопилот контроля задач, смет и голосовых отчетов
                </h2>
                <p className="text-sm text-amber-100/90 leading-relaxed">
                  Подключите команду за 3 минуты: сотрудники надиктовывают рапорты в Telegram или на сайте, ИИ проверяет фото-отчеты и оценивает качество работы от 1 до 5, а система стрик-наград и связка с ИИ-Рекрутером повышают дисциплину без ручного микроменеджмента.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-3 w-full lg:w-auto shrink-0">
                <button
                  onClick={() => onNavigate('/blog/ii-revisor-i-ii-raport-avtopilot-upravleniya-proektami-i-otchetami')}
                  className="px-5 py-3 rounded-xl bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-extrabold hover:brightness-110 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 font-sans whitespace-nowrap"
                  id="btn-promo-read-raport"
                >
                  <FileText size={16} className="shrink-0" />
                  <span>Обзор ИИ-Ревизор + ИИ-Рапорт</span>
                </button>
                <div className="flex flex-col sm:flex-row gap-2.5 w-full">
                  <button
                    onClick={() => onNavigate('/')}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#1A0F02]/70 border border-[#E7C768]/45 text-[#F4EE8E] text-sm font-bold hover:border-[#F4EE8E] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                    id="btn-promo-try-free"
                  >
                    <TrendingUp size={15} className="shrink-0" />
                    <span>7 дней бесплатно</span>
                  </button>
                  <a
                    href="https://hr-rr.ru/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#1A0F02]/70 border border-[#E7C768]/45 text-amber-100 text-sm font-bold hover:border-[#F4EE8E] hover:text-[#F4EE8E] transition-all flex items-center justify-center gap-1.5 no-underline whitespace-nowrap"
                    id="btn-promo-recruiter-link"
                  >
                    <BookOpen size={15} className="shrink-0" />
                    <span>ИИ-Рекрутер</span>
                  </a>
                </div>
              </div>
            </div>

            {/* Grid of posts */}
            {isLoadingPosts ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 md:hidden" id="blog-posts-loading-mobile">
                  {[1, 2, 3, 4].map((idx) => (
                    <div key={idx} className="h-52 rounded-2xl bg-[#1A0F02]/70 backdrop-blur-md border border-[#E7C768]/30 animate-pulse" />
                  ))}
                </div>
                <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-6" id="blog-posts-loading">
                  {[1, 2, 3].map((idx) => (
                    <div key={idx} className="h-80 rounded-3xl bg-[#1A0F02]/70 backdrop-blur-md border border-[#E7C768]/30 animate-pulse" />
                  ))}
                </div>
              </>
            ) : filteredPosts.length > 0 ? (
              <>
                {/* Mobile 2-column compact cards (< md) */}
                <div className="grid grid-cols-2 gap-2.5 md:hidden" id="blog-posts-grid-mobile">
                  {filteredPosts.map((post) => (
                    <a
                      key={post.id}
                      href={`/blog/${post.slug || post.id}`}
                      className={`flex flex-col rounded-2xl bg-[#1A0F02]/75 backdrop-blur-md border overflow-hidden hover:border-[#F4EE8E] transition-all group cursor-pointer no-underline ${
                        post.is_pinned
                          ? 'border-[#F4EE8E]/75 shadow-[0_0_20px_rgba(244,238,142,0.18)]'
                          : 'border-[#E7C768]/35'
                      }`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/blog/${post.slug || post.id}`);
                      }}
                      id={`blog-mobile-card-${post.id}`}
                    >
                      <BlogCardMedia post={post} compactMobile />

                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                        <div className="space-y-1.5">
                          <h3 className="text-sm font-extrabold text-white leading-snug group-hover:text-[#F4EE8E] transition-colors font-sans line-clamp-3">
                            {post.title}
                          </h3>
                          <div className="flex items-center gap-1 text-xs text-[#E7C768] tabular-nums">
                            <Calendar size={12} className="shrink-0" />
                            <span className="truncate">{formatMobilePostDateTime(post)}</span>
                          </div>
                        </div>

                        <div className="pt-1.5 border-t border-[#E7C768]/20 flex items-center justify-end">
                          <span className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-xs font-extrabold">
                            <span>Читать</span>
                            <ChevronRight size={13} />
                          </span>
                        </div>
                      </div>
                    </a>
                  ))}
                </div>

                {/* Desktop grid (>= md, kept as-is) */}
                <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-6" id="blog-posts-grid">
                  {filteredPosts.map((post) => (
                    <motion.a
                      key={post.id}
                      href={`/blog/${post.slug || post.id}`}
                      initial={{ opacity: 0, y: 10 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      className={`flex flex-col rounded-3xl bg-[#1A0F02]/70 backdrop-blur-md border overflow-hidden hover:border-[#F4EE8E] transition-all group cursor-pointer no-underline ${
                        post.is_pinned
                          ? 'border-[#F4EE8E]/75 shadow-[0_0_28px_rgba(244,238,142,0.22)]'
                          : 'border-[#E7C768]/40 shadow-[0_0_25px_rgba(244,238,142,0.12)]'
                      }`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/blog/${post.slug || post.id}`);
                      }}
                      id={`blog-card-${post.id}`}
                    >
                      {/* Cover media block (video without poster, or image with proxy retry) */}
                      <BlogCardMedia post={post} />

                      {/* Meta & Info details */}
                      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2 text-sm text-[#E7C768]">
                            {post.is_pinned && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-extrabold">
                                <Pin size={13} />
                                <span>Закреплено</span>
                              </span>
                            )}
                            <span className="flex items-center gap-1">
                              <Calendar size={14} /> {post.date}
                            </span>
                            <span>•</span>
                            <span className="flex items-center gap-1">
                              <Clock size={14} /> {post.readTime}
                            </span>
                          </div>
                          <h3 className="text-base font-extrabold text-white leading-snug group-hover:text-[#F4EE8E] transition-colors font-sans line-clamp-2">
                            {post.title}
                          </h3>
                          <p className="text-sm text-amber-100/85 line-clamp-3 leading-relaxed">
                            {post.summary}
                          </p>
                        </div>

                        {/* Author row & Read link */}
                        <div className="flex items-center justify-between pt-3 border-t border-[#E7C768]/25">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-bold flex items-center justify-center">
                              {post.author ? post.author[0] : '✍️'}
                            </div>
                            <span className="text-sm font-bold text-amber-100">{post.author}</span>
                          </div>

                          <span className="text-sm font-extrabold text-[#F4EE8E] flex items-center gap-0.5 group-hover:translate-x-1 transition-transform">
                            <span>Читать</span>
                            <ChevronRight size={15} />
                          </span>
                        </div>
                      </div>

                    </motion.a>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-center py-20 bg-[#1A0F02]/70 backdrop-blur-md border border-[#E7C768]/40 rounded-3xl" id="blog-empty-state">
                <p className="text-sm text-amber-100">По вашему запросу статьи не найдены. Попробуйте изменить фильтр.</p>
                <button 
                  onClick={() => { setSearchQuery(''); setSelectedCategory('Все'); setSelectedHashtag(''); }}
                  className="mt-4 px-4 py-2 bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-bold rounded-xl hover:brightness-110 cursor-pointer"
                >
                  Сбросить фильтры
                </button>
              </div>
            )}

            {/* SEO Section removed */}
          </div>
        )}

      </div>
    </div>
  );
}
