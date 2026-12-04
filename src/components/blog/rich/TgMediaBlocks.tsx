import React, { useEffect, useState } from 'react';
import { ExternalLink, Film, Maximize2, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { CopyableBlogImage, buildBlogImageProxyUrl } from '../CopyableBlogImage';
import { isSafeBlogUrl, type TgMediaItem } from './savRichTypes';

interface TgVideoBlockProps {
  item: TgMediaItem;
  isLight?: boolean;
  compact?: boolean;
}

export const TgVideoBlock: React.FC<TgVideoBlockProps> = ({ item, isLight = false, compact = false }) => {
  const [videoFailed, setVideoFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [usePosterProxy, setUsePosterProxy] = useState(false);

  useEffect(() => {
    setVideoFailed(false);
    setPosterFailed(false);
    setUsePosterProxy(false);
  }, [item.url, item.posterUrl]);

  const hasPlayableVideo = !videoFailed && !item.tooLarge && isSafeBlogUrl(item.url);

  if (hasPlayableVideo) {
    return (
      <figure
        className={`my-4 rounded-2xl overflow-hidden border shadow-xl ${
          isLight
            ? 'border-amber-900/25 bg-[#FAF6EC]/80'
            : 'border-[#E7C768]/40 bg-[#140A01]/80 shadow-[0_0_25px_rgba(244,238,142,0.12)]'
        }`}
      >
        <video
          src={item.url}
          controls
          playsInline
          preload={compact ? 'metadata' : 'auto'}
          onError={() => setVideoFailed(true)}
          className={`w-full block object-contain ${compact ? 'max-h-[360px]' : 'max-h-[540px]'}`}
        />
        {item.caption && (
          <figcaption
            className={`px-4 py-2.5 text-sm border-t ${
              isLight ? 'border-amber-900/15 text-amber-950/85' : 'border-[#E7C768]/20 text-amber-100/85'
            }`}
          >
            {item.caption}
          </figcaption>
        )}
      </figure>
    );
  }

  const safePostUrl = isSafeBlogUrl(item.postUrl) ? item.postUrl : '';
  const safePoster = (item.tooLarge || videoFailed) && isSafeBlogUrl(item.posterUrl) ? item.posterUrl : '';
  const effectivePoster = usePosterProxy && safePoster ? buildBlogImageProxyUrl(safePoster) : safePoster;

  return (
    <div
      className={`my-4 rounded-2xl overflow-hidden border shadow-lg ${
        isLight
          ? 'border-amber-900/25 bg-[#FAF6EC]/80 text-amber-950'
          : 'border-[#E7C768]/45 bg-[#1A0F02]/70 text-white shadow-[0_0_24px_rgba(244,238,142,0.12)]'
      }`}
    >
      {effectivePoster && !posterFailed && (
        <div className="relative max-h-[420px] overflow-hidden border-b border-[#E7C768]/25">
          <img
            src={effectivePoster}
            alt={item.caption || 'Превью видео из Telegram'}
            loading="lazy"
            onError={() => {
              if (!usePosterProxy) setUsePosterProxy(true);
              else setPosterFailed(true);
            }}
            className="w-full h-full max-h-[420px] object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
      )}

      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              isLight
                ? 'bg-amber-100 border-amber-900/25 text-amber-950'
                : 'bg-[#140A01]/80 border-[#E7C768]/40 text-[#F4EE8E]'
            }`}
          >
            <Film size={18} />
          </div>
          <div className="min-w-0 space-y-1">
            <p className={`text-sm font-bold leading-snug ${isLight ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
              Видео доступно в Telegram-посте
            </p>
            <p className={`text-sm leading-relaxed ${isLight ? 'text-amber-950/80' : 'text-amber-100/85'}`}>
              {item.sizeMb
                ? `Размер файла (${item.sizeMb.toFixed(1)} МБ) превышает веб-лимит 20 МБ.`
                : 'Файл превышает веб-лимит воспроизведения или размещен в оригинальном посте.'}
            </p>
          </div>
        </div>

        {safePostUrl && (
          <a
            href={safePostUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold transition-all shrink-0 no-underline ${
              isLight
                ? 'bg-gradient-to-r from-[#E7C768] to-[#D4AF37] text-amber-950 border border-amber-900/25 hover:brightness-105'
                : 'bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] hover:brightness-110'
            }`}
          >
            <span>Смотреть видео в Telegram</span>
            <ExternalLink size={15} />
          </a>
        )}
      </div>
    </div>
  );
};

interface TgGalleryBlockProps {
  items: TgMediaItem[];
  isLight?: boolean;
}

export const TgGalleryBlock: React.FC<TgGalleryBlockProps> = ({ items, isLight = false }) => {
  const photos = items.filter((m) => m.type === 'photo' && isSafeBlogUrl(m.url));
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowRight' && photos.length > 1) {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % photos.length));
      } else if (e.key === 'ArrowLeft' && photos.length > 1) {
        setLightboxIdx((prev) => (prev === null ? null : (prev - 1 + photos.length) % photos.length));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIdx, photos.length]);

  if (!items || items.length === 0) return null;

  const gridColsClass =
    items.length === 1
      ? 'grid-cols-1'
      : items.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  const activePhoto = lightboxIdx !== null ? photos[lightboxIdx] : null;

  return (
    <>
      <div className={`my-5 grid ${gridColsClass} gap-3.5`} data-sav-gallery="true">
        {items.map((item, idx) => {
          if (item.type === 'video') {
            return (
              <div key={`gal-vid-${idx}`} className="min-w-0">
                <TgVideoBlock item={item} isLight={isLight} compact={items.length > 1} />
              </div>
            );
          }

          if (!isSafeBlogUrl(item.url)) return null;
          const photoIndex = photos.findIndex((p) => p === item);

          return (
            <div key={`gal-img-${idx}`} className="relative group min-w-0">
              <CopyableBlogImage
                src={item.url}
                alt={item.caption || `Фото ${idx + 1}`}
                caption={item.caption}
                isLight={isLight}
                variant="inline"
                containerClassName={`copyable-blog-media relative block rounded-2xl overflow-hidden border shadow-lg ${
                  isLight ? 'border-amber-900/20 bg-[#FAF6EC]/80' : 'border-[#E7C768]/35 bg-[#1A0F02]/70'
                }`}
                imgClassName={`copyable-blog-img w-full object-cover ${
                  items.length === 1 ? 'max-h-[540px]' : 'h-60 sm:h-64'
                }`}
              />
              {photoIndex >= 0 && (
                <button
                  type="button"
                  onClick={() => setLightboxIdx(photoIndex)}
                  aria-label="Увеличить изображение"
                  title="Увеличить изображение"
                  className={`absolute bottom-3 right-3 z-10 p-2 rounded-xl border backdrop-blur-md transition-transform hover:scale-105 cursor-pointer ${
                    isLight
                      ? 'bg-[#FFFBF5]/90 border-amber-900/30 text-amber-950'
                      : 'bg-[#140A01]/85 border-[#E7C768]/50 text-[#F4EE8E]'
                  }`}
                >
                  <Maximize2 size={15} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {activePhoto && activePhoto.url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#140A01]/80 backdrop-blur-md"
          onClick={() => setLightboxIdx(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Просмотр изображения галереи"
        >
          <div
            className="relative max-w-5xl w-full rounded-3xl border border-[#E7C768]/60 bg-[#140A01]/95 p-3 sm:p-4 shadow-[0_0_40px_rgba(244,238,142,0.25)]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              aria-label="Закрыть просмотр"
              className="absolute top-4 right-4 z-20 p-2 rounded-xl border border-[#E7C768]/50 bg-[#140A01]/90 text-[#F4EE8E] hover:bg-[#E7C768]/20 cursor-pointer"
            >
              <X size={18} />
            </button>

            <img
              src={activePhoto.url}
              alt={activePhoto.caption || 'Увеличенное фото'}
              className="copyable-blog-img w-full max-h-[78vh] object-contain rounded-2xl mx-auto"
              referrerPolicy="no-referrer"
            />

            {(activePhoto.caption || photos.length > 1) && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-2 text-sm text-[#F4EE8E]">
                <span className="truncate">{activePhoto.caption || `Фото ${(lightboxIdx ?? 0) + 1} из ${photos.length}`}</span>
                {photos.length > 1 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLightboxIdx(((lightboxIdx ?? 0) - 1 + photos.length) % photos.length)}
                      className="px-3 py-1.5 rounded-xl border border-[#E7C768]/45 bg-[#1A0F02] text-[#F4EE8E] hover:border-[#F4EE8E] cursor-pointer inline-flex items-center gap-1"
                    >
                      <ChevronLeft size={15} />
                      <span>Назад</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxIdx(((lightboxIdx ?? 0) + 1) % photos.length)}
                      className="px-3 py-1.5 rounded-xl border border-[#E7C768]/45 bg-[#1A0F02] text-[#F4EE8E] hover:border-[#F4EE8E] cursor-pointer inline-flex items-center gap-1"
                    >
                      <span>Вперед</span>
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
