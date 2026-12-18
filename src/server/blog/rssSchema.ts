import type { PgDbAdapter } from '../../db/initDb';
import { normalizeProTalkFileUrl } from './filestoreMigration';

export const DEFAULT_BLOG_FALLBACK_IMAGE =
  'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGDQjUQkQMR8fbWVWaWh8CDBXEDshGkg6KlEjKC0sKyAqCkQeBXAyRwQ9SQ1MCTMyDy0dBg8cEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg';

export const SAV_RSS_DEFAULT_PLACEHOLDER_IMAGE =
  'https://file.pro-talk.ru/tgf/GgMpJwQ9JCkYKglyGHQMJH0GOjgMOTE_BA9wETwiCzYmBQ95AyhoBSJLMhgZEyQdKwssKyoEUnQKdGsEfDonABIYETY4NRQmEV9uZlUAaA11VQJrCjgDAzkkAVczLRouDiMXfQxTNBdFGT8aIyw2ZyIcIQsIKjIuHhtsBXZSBGZ5T3FP.png';

export const SAV_RSS_REPLACEMENT_IMAGE =
  'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEFmkjRQcuACENaGYGDgFxJBRZKCUrLxwOZThJAS0sKyMAGkQeTSogSxQ_LRUOPisBPRERIB8cEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg';

export function replaceSavDefaultImage(raw: string): string {
  if (!raw || typeof raw !== 'string') return raw;
  const withNormalizedHost = normalizeProTalkFileUrl(raw);
  if (!withNormalizedHost.includes(SAV_RSS_DEFAULT_PLACEHOLDER_IMAGE)) return withNormalizedHost;
  return withNormalizedHost.split(SAV_RSS_DEFAULT_PLACEHOLDER_IMAGE).join(SAV_RSS_REPLACEMENT_IMAGE);
}

const ALLOWED_PROTOCOLS = new Set(['https:', 'http:', 'mailto:', 'tel:', 'tg:']);

export function sanitizeSafeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = normalizeProTalkFileUrl(raw.trim());
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = normalizeProTalkFileUrl(raw.trim());
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (proto !== 'https:' && proto !== 'http:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function isVideoAssetUrl(url: string): boolean {
  if (!url) return false;
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v)$/.test(clean);
}

export interface SanitizedTgMediaItem {
  type: 'photo' | 'video';
  url?: string;
  posterUrl?: string;
  postUrl?: string;
  tooLarge?: boolean;
  sizeMb?: number;
  width?: number;
  height?: number;
  duration?: number;
  caption?: string;
}

export interface SanitizedTgButtonItem {
  text: string;
  url: string;
  isTelegramFallback?: boolean;
}

export function sanitizeMediaArray(raw: unknown): SanitizedTgMediaItem[] {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t) return [];
    try {
      parsed = JSON.parse(t);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  const result: SanitizedTgMediaItem[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const type = obj.type === 'video' ? 'video' : 'photo';
    const tooLarge = Boolean(obj.tooLarge);
    const safeUrl = replaceSavDefaultImage(sanitizeHttpUrl(obj.url));
    const safePoster = replaceSavDefaultImage(sanitizeHttpUrl(obj.posterUrl));
    const safePostUrl = sanitizeSafeUrl(obj.postUrl);

    if (type === 'photo' && !safeUrl) continue;
    if (type === 'video' && !tooLarge && !safeUrl && !safePostUrl) continue;

    const item: SanitizedTgMediaItem = { type };
    if (safeUrl && !(type === 'video' && tooLarge)) item.url = safeUrl;
    if (safePoster && (tooLarge || type === 'video')) item.posterUrl = safePoster;
    if (safePostUrl) item.postUrl = safePostUrl;
    if (tooLarge) item.tooLarge = true;
    if (typeof obj.sizeMb === 'number' && Number.isFinite(obj.sizeMb)) item.sizeMb = obj.sizeMb;
    if (typeof obj.width === 'number' && Number.isFinite(obj.width)) item.width = obj.width;
    if (typeof obj.height === 'number' && Number.isFinite(obj.height)) item.height = obj.height;
    if (typeof obj.duration === 'number' && Number.isFinite(obj.duration)) item.duration = obj.duration;
    if (typeof obj.caption === 'string' && obj.caption.trim()) item.caption = obj.caption.trim();

    result.push(item);
  }
  return result;
}

export function sanitizeButtonsMatrix(raw: unknown): SanitizedTgButtonItem[][] {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t) return [];
    try {
      parsed = JSON.parse(t);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  const rows: SanitizedTgButtonItem[][] = [];
  for (const row of parsed) {
    if (!Array.isArray(row)) continue;
    const cleanRow: SanitizedTgButtonItem[] = [];
    for (const btn of row) {
      if (!btn || typeof btn !== 'object') continue;
      const b = btn as Record<string, unknown>;
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      const url = sanitizeSafeUrl(b.url);
      if (!text || !url) continue;
      cleanRow.push({
        text,
        url,
        ...(b.isTelegramFallback ? { isTelegramFallback: true } : {}),
      });
    }
    if (cleanRow.length > 0) rows.push(cleanRow);
  }
  return rows;
}

let blogRssSchemaDone = false;
let blogRssSchemaPromise: Promise<void> | null = null;

export async function ensureSavRssBlogSchema(db: PgDbAdapter): Promise<void> {
  if (blogRssSchemaDone) return;
  if (blogRssSchemaPromise) return blogRssSchemaPromise;

  blogRssSchemaPromise = (async () => {
    if (typeof db?.ping === 'function' && !(await db.ping(2500))) {
      blogRssSchemaPromise = null;
      return;
    }

    const ddlStatements = [
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS external_id TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS external_updated_at TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS cover_image_url TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS cover_video_url TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS source_url TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS telegram_post_url TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS media_json TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS buttons_json TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT TRUE`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT FALSE`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS pin_order INTEGER`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS ai_rewritten BOOLEAN DEFAULT FALSE`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS rewritten_at TIMESTAMPTZ`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS raw_content_hash TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS faq_json TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS key_takeaways_json TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS og_title TEXT`,
      `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS og_description TEXT`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_blog_posts_external_id ON blog_posts (external_id) WHERE external_id IS NOT NULL`,
    ];

    for (const sql of ddlStatements) {
      await db.exec(sql);
    }
    blogRssSchemaDone = true;
  })().catch((err) => {
    blogRssSchemaPromise = null;
    throw err;
  });

  return blogRssSchemaPromise;
}
