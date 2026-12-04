import { BlogPost } from '../../../types';
import {
  isSafeBlogUrl,
  isVideoMediaUrl,
  normalizeBlogMarkdown,
  parseSavRichSegments,
  type TgMediaItem,
} from './savRichTypes';

export function normalizeMediaUrlKey(url: unknown): string {
  if (typeof url !== 'string') return '';
  return url.trim().split('?')[0].split('#')[0].toLowerCase();
}

export function parsePostMediaList(rawMediaJson: unknown): TgMediaItem[] {
  let parsed: unknown = rawMediaJson;
  if (typeof rawMediaJson === 'string') {
    const trimmed = rawMediaJson.trim();
    if (!trimmed) return [];
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  const items: TgMediaItem[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const type: 'photo' | 'video' = obj.type === 'video' ? 'video' : 'photo';
    const tooLarge = Boolean(obj.tooLarge);
    const url = isSafeBlogUrl(obj.url) ? obj.url.trim() : undefined;
    const posterUrl = isSafeBlogUrl(obj.posterUrl) ? obj.posterUrl.trim() : undefined;
    const postUrl = isSafeBlogUrl(obj.postUrl) ? obj.postUrl.trim() : undefined;

    if (type === 'photo' && !url) continue;
    if (type === 'video' && !tooLarge && !url && !postUrl) continue;

    items.push({
      type,
      ...(url && !(type === 'video' && tooLarge) ? { url } : {}),
      ...(posterUrl ? { posterUrl } : {}),
      ...(postUrl ? { postUrl } : {}),
      ...(tooLarge ? { tooLarge: true } : {}),
      ...(typeof obj.sizeMb === 'number' && Number.isFinite(obj.sizeMb) ? { sizeMb: obj.sizeMb } : {}),
      ...(typeof obj.width === 'number' && Number.isFinite(obj.width) ? { width: obj.width } : {}),
      ...(typeof obj.height === 'number' && Number.isFinite(obj.height) ? { height: obj.height } : {}),
      ...(typeof obj.duration === 'number' && Number.isFinite(obj.duration) ? { duration: obj.duration } : {}),
      ...(typeof obj.caption === 'string' && obj.caption.trim() ? { caption: obj.caption.trim() } : {}),
    });
  }
  return items;
}

export function extractEmbeddedMediaUrls(markdown: string): Set<string> {
  const keys = new Set<string>();
  if (!markdown) return keys;

  const normalized = normalizeBlogMarkdown(markdown);
  const segments = parseSavRichSegments(normalized);

  for (const seg of segments) {
    if (seg.kind === 'tg-video') {
      if (seg.data.url) keys.add(normalizeMediaUrlKey(seg.data.url));
      if (seg.data.posterUrl) keys.add(normalizeMediaUrlKey(seg.data.posterUrl));
    } else if (seg.kind === 'tg-gallery') {
      for (const item of seg.data) {
        if (item.url) keys.add(normalizeMediaUrlKey(item.url));
        if (item.posterUrl) keys.add(normalizeMediaUrlKey(item.posterUrl));
      }
    } else if (seg.kind === 'markdown') {
      const mdMatches = seg.text.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g);
      for (const m of mdMatches) {
        if (m[1]) keys.add(normalizeMediaUrlKey(m[1]));
      }
      const htmlMatches = seg.text.matchAll(/<(?:img|video)\b[^>]*\bsrc=["']([^"']+)["']/gi);
      for (const m of htmlMatches) {
        if (m[1]) keys.add(normalizeMediaUrlKey(m[1]));
      }
    } else if (seg.kind === 'tg-collapse') {
      const innerKeys = extractEmbeddedMediaUrls(seg.data.markdown);
      innerKeys.forEach((k) => keys.add(k));
    }
  }

  return keys;
}

export function contentStartsWithHeroMedia(markdown: string): boolean {
  if (!markdown) return false;
  const normalized = normalizeBlogMarkdown(markdown).trimStart();
  if (!normalized) return false;

  if (/^```tg-(?:video|gallery)\b/.test(normalized)) return true;
  if (/^!\[[^\]]*\]\([^)]+\)/.test(normalized)) return true;
  if (/^<(?:img|video)\b/i.test(normalized)) return true;

  // Also check if the very first segment from parseSavRichSegments is tg-video / tg-gallery
  const segments = parseSavRichSegments(normalized);
  if (segments.length > 0 && (segments[0].kind === 'tg-video' || segments[0].kind === 'tg-gallery')) {
    return true;
  }

  return false;
}

export interface ResolvedPostMediaPlan {
  coverImage: string;
  coverVideo: string;
  heroVideoItem: TgMediaItem | null;
  heroCoverImage: string;
  extraMedia: TgMediaItem[];
}

export function resolvePostHeroAndExtraMedia(post: Partial<BlogPost>): ResolvedPostMediaPlan {
  const content = String(post.content || '');
  const embeddedKeys = extractEmbeddedMediaUrls(content);
  const startsWithMedia = contentStartsWithHeroMedia(content);
  const mediaList = parsePostMediaList(post.media_json);

  const imageCandidates = [post.cover_image_url, post.image, post.cover_image];
  let coverImage =
    imageCandidates.find(
      (u): u is string =>
        typeof u === 'string' &&
        isSafeBlogUrl(u) &&
        !u.includes('unsplash.com') &&
        !isVideoMediaUrl(u)
    )?.trim() || '';

  if (!coverImage) {
    const mediaPhoto = mediaList.find((m) => m.type === 'photo' && m.url && !isVideoMediaUrl(m.url));
    if (mediaPhoto?.url) coverImage = mediaPhoto.url;
  }

  const coverVideoCandidate = typeof post.cover_video_url === 'string' ? post.cover_video_url.trim() : '';
  const coverVideo =
    isSafeBlogUrl(coverVideoCandidate) && isVideoMediaUrl(coverVideoCandidate)
      ? coverVideoCandidate
      : '';

  // Determine hero video if cover_video_url exists and isn't already rendered inside content
  let heroVideoItem: TgMediaItem | null = null;
  if (coverVideo && !embeddedKeys.has(normalizeMediaUrlKey(coverVideo))) {
    const matchedVideo = mediaList.find(
      (m) => m.type === 'video' && m.url && normalizeMediaUrlKey(m.url) === normalizeMediaUrlKey(coverVideo)
    );
    heroVideoItem = matchedVideo || {
      type: 'video',
      url: coverVideo,
      ...(coverImage ? { posterUrl: coverImage } : {}),
      ...(isSafeBlogUrl(post.telegram_post_url) ? { postUrl: post.telegram_post_url } : {}),
    };
  }

  // Determine hero cover image if no hero video and the cover image isn't already in content
  // and content doesn't already lead with a hero media block (e.g. a tg-video-only post)
  let heroCoverImage = '';
  if (
    !heroVideoItem &&
    coverImage &&
    !embeddedKeys.has(normalizeMediaUrlKey(coverImage)) &&
    !startsWithMedia
  ) {
    heroCoverImage = coverImage;
  }

  // Track everything already rendered outside Markdown so we don't duplicate
  const handledKeys = new Set<string>(embeddedKeys);
  if (heroVideoItem?.url) handledKeys.add(normalizeMediaUrlKey(heroVideoItem.url));
  if (heroCoverImage) handledKeys.add(normalizeMediaUrlKey(heroCoverImage));
  // If post starts with a video (tg-video), ignore single matching poster/cover image in mediaList
  if (startsWithMedia && coverImage) {
    handledKeys.add(normalizeMediaUrlKey(coverImage));
  }

  const extraMedia = mediaList.filter((m) => {
    const key = normalizeMediaUrlKey(m.url || m.posterUrl || '');
    if (!key) return Boolean(m.tooLarge && m.postUrl && !startsWithMedia);
    return !handledKeys.has(key);
  });

  return {
    coverImage,
    coverVideo,
    heroVideoItem,
    heroCoverImage,
    extraMedia,
  };
}
