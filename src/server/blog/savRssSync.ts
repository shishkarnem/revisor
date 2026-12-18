import { XMLParser } from 'fast-xml-parser';
import crypto from 'crypto';
import { getDb, type PgDbAdapter } from '../../db/initDb';
import { emitDbChange } from '../realtimeEvents';
import {
  DEFAULT_BLOG_FALLBACK_IMAGE,
  SAV_RSS_DEFAULT_PLACEHOLDER_IMAGE,
  ensureSavRssBlogSchema,
  isVideoAssetUrl,
  replaceSavDefaultImage,
  sanitizeButtonsMatrix,
  sanitizeHttpUrl,
  sanitizeMediaArray,
  sanitizeSafeUrl,
  type SanitizedTgMediaItem,
} from './rssSchema';
import { normalizeProTalkFileUrl } from './filestoreMigration';
import {
  acquireRewriteDbLock,
  buildRssExternalActiveLockKey,
  buildRssItemClaimLockKey,
  buildRssRetryCooldownLockKey,
  clearRssRewriteRetryState,
  computeRawContentHash,
  ensureBlogRssRewritePrompt,
  getRssRewriteRetryCount,
  incrementRssRewriteRetryCount,
  releaseRewriteDbLock,
  resolveAuthoritativeRssLockDb,
  rewritePendingRssPostsBatch,
  rewriteRssArticleWithAi,
  RSS_REWRITE_MAX_RETRIES,
  RSS_REWRITE_RETRY_COOLDOWN_SEC,
} from './rssRewriteService';
import { extractBlogHashtags, mergeTagsWithHashtags } from '../../utils/blog/hashtags';

export const SAV_RSS_DOMAINS = [
  'https://savbot.ru',
  'https://sav-ai.ru',
  'https://aisav.ru',
  'https://ai-greenland.ru',
  'https://aisav.online',
] as const;

export interface SavRssSyncResult {
  success: boolean;
  domain: string | null;
  feedUrl: string | null;
  added: number;
  updated: number;
  skipped: number;
  rewritten: number;
  rewriteErrors: number;
  totalItems: number;
  syncedAt: string;
  attempts: Array<{ url: string; status: string }>;
  error?: string;
}

export const SAV_RSS_AUTO_REWRITE_MAX_AGE_HOURS = 24;
const SAV_RSS_SYNC_LOCK_KEY = 'sav_rss_sync_lock';
const SAV_RSS_LAST_SYNC_AT_KEY = 'sav_rss_last_sync_at';

export interface SavRssSyncOptions {
  limit?: number;
  category?: string;
  maxRewritesPerRun?: number;
  skipAiRewrite?: boolean;
  minIntervalSeconds?: number;
  forceSync?: boolean;
}

let lastSyncResult: SavRssSyncResult | null = null;
let syncInFlight: Promise<SavRssSyncResult> | null = null;

export function getLastSavRssSyncResult(): SavRssSyncResult | null {
  return lastSyncResult;
}

function isFreshNewPostForAutoRewrite(publishedRaw: string): boolean {
  if (!publishedRaw) return false;
  const publishedMs = new Date(publishedRaw).getTime();
  if (!Number.isFinite(publishedMs)) return false;
  const ageMs = Date.now() - publishedMs;
  const maxAgeMs = SAV_RSS_AUTO_REWRITE_MAX_AGE_HOURS * 3600 * 1000;
  return ageMs <= maxAgeMs && ageMs >= -24 * 3600 * 1000;
}

function extractNodeText(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (Array.isArray(val)) {
    for (const item of val) {
      const t = extractNodeText(item);
      if (t) return t;
    }
    return '';
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.__cdata !== undefined) return extractNodeText(obj.__cdata);
    if (obj['#text'] !== undefined) return extractNodeText(obj['#text']);
    if (obj['@_href'] !== undefined) return extractNodeText(obj['@_href']);
    if (obj['@_url'] !== undefined) return extractNodeText(obj['@_url']);
  }
  return '';
}

function getTagValue(item: Record<string, unknown>, ...candidates: string[]): string {
  for (const key of candidates) {
    if (item[key] !== undefined) {
      const text = extractNodeText(item[key]).trim();
      if (text) return text;
    }
  }
  // Fallback: match any namespaced tag ending with `:localName` (for dynamic sav: domain namespaces)
  const localNames = candidates
    .filter((c) => c.includes(':'))
    .map((c) => `:${c.split(':').slice(1).join(':').toLowerCase()}`);

  if (localNames.length > 0) {
    for (const k of Object.keys(item)) {
      const lowerKey = k.toLowerCase();
      if (localNames.some((suffix) => lowerKey.endsWith(suffix))) {
        const text = extractNodeText(item[k]).trim();
        if (text) return text;
      }
    }
  }
  return '';
}

function transliterateSlug(str: string): string {
  const ruMap: Record<string, string> = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh',
    'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o',
    'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'ts',
    'ч': 'ch', 'ш': 'sh', 'щ': 'sch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya',
  };
  return String(str || '')
    .toLowerCase()
    .split('')
    .map((c) => (ruMap[c] !== undefined ? ruMap[c] : c))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseIsoDateOrNull(raw: string): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function formatRussianDate(isoOrRaw: string): string {
  const d = isoOrRaw ? new Date(isoOrRaw) : new Date();
  if (Number.isNaN(d.getTime())) {
    return new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
}

function stripHtmlSummary(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeBasicHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function convertHtmlFallbackToMarkdown(html: string): string {
  if (!html) return '';
  let md = String(html);
  md = md.replace(/<br\s*\/?>/gi, '\n');
  md = md.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');
  md = md.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const safeSrc = sanitizeHttpUrl(srcMatch?.[1]);
    if (!safeSrc) return '';
    const altMatch = attrs.match(/\balt\s*=\s*["']([^"']*)["']/i);
    const alt = decodeBasicHtmlEntities(altMatch?.[1] || 'Иллюстрация').replace(/[\[\]]/g, '');
    return `\n\n![${alt}](${safeSrc})\n\n`;
  });
  md = md.replace(/<video\b([^>]*)>[\s\S]*?<\/video>/gi, (_m, attrs: string) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const safeSrc = sanitizeHttpUrl(srcMatch?.[1]);
    if (!safeSrc) return '';
    return `\n\n\`\`\`tg-video\n${JSON.stringify({ type: 'video', tooLarge: false, url: safeSrc })}\n\`\`\`\n\n`;
  });
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n');
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n');
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n');
  md = md.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n\n#### $1\n\n');
  md = md.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
    const safe = sanitizeSafeUrl(href);
    const cleanLabel = label.replace(/<[^>]*>/g, '').trim() || safe;
    return safe ? `[${cleanLabel}](${safe})` : cleanLabel;
  });
  md = md.replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**');
  md = md.replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*');
  md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
    const clean = inner.replace(/<[^>]*>/g, '').trim();
    return `\n\n> ${clean.replace(/\n+/g, '\n> ')}\n\n`;
  });
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n');
  md = md.replace(/<\/(?:p|div|section|article|ul|ol|figure|figcaption)>/gi, '\n\n');
  md = md.replace(/<[^>]+>/g, '');
  md = decodeBasicHtmlEntities(md);
  return md.replace(/\n{3,}/g, '\n\n').trim();
}

function normalizeRssMarkdownContent(rawMd: string): string {
  if (!rawMd) return '';
  let text = rawMd.includes('\n') ? rawMd : rawMd.replace(/\\n/g, '\n');
  text = text.replace(/\r\n/g, '\n');
  const fences: string[] = [];
  const prefix = '__RSS_FENCE_';
  text = text.replace(/```[\s\S]*?```/g, (block) => {
    const token = `${prefix}${fences.length}__`;
    fences.push(block);
    return token;
  });
  text = text.replace(/([^\n])(!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))/g, '$1\n\n$2');
  text = text.replace(/(!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))([^\n\r])/g, '$1\n\n$2');
  return text.replace(new RegExp(`${prefix}(\\d+)__`, 'g'), (_m, idx) => fences[Number(idx)] || '').trim();
}

function extractMediaFromMediaContent(item: Record<string, unknown>): SanitizedTgMediaItem[] {
  const rawList = item['media:content'];
  if (!rawList) return [];
  const arr = Array.isArray(rawList) ? rawList : [rawList];
  const out: SanitizedTgMediaItem[] = [];
  for (const node of arr) {
    if (!node || typeof node !== 'object') continue;
    const obj = node as Record<string, unknown>;
    const url = replaceSavDefaultImage(sanitizeHttpUrl(obj['@_url']));
    if (!url) continue;
    const medium = String(obj['@_medium'] || '').toLowerCase();
    const mime = String(obj['@_type'] || '').toLowerCase();
    const isVideo = medium === 'video' || mime.startsWith('video/') || isVideoAssetUrl(url);
    out.push({
      type: isVideo ? 'video' : 'photo',
      url,
    });
  }
  return out;
}

async function fetchRssXmlWithFailover(options?: SavRssSyncOptions): Promise<{
  domain: string;
  feedUrl: string;
  xml: string;
  attempts: Array<{ url: string; status: string }>;
}> {
  const rawLimit = Number(options?.limit);
  const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.round(rawLimit))) : 100;
  const categoryParam = options?.category ? `&category=${encodeURIComponent(options.category)}` : '';

  const attempts: Array<{ url: string; status: string }> = [];

  for (const domain of SAV_RSS_DOMAINS) {
    for (const feedPath of ['/rss.xml', '/feed.xml']) {
      const targetUrl = `${domain}${feedPath}?limit=${limit}${categoryParam}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(targetUrl, {
          method: 'GET',
          signal: controller.signal,
          headers: {
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
            'Cache-Control': 'no-cache',
            'User-Agent': 'II-Revisor-Blog-RSS-Sync/1.0',
          },
        });
        if (!res.ok) {
          attempts.push({ url: targetUrl, status: `HTTP ${res.status}` });
          continue;
        }
        const text = await res.text();
        if (!text || (!text.includes('<rss') && !text.includes('<channel'))) {
          attempts.push({ url: targetUrl, status: 'Invalid non-RSS payload' });
          continue;
        }
        attempts.push({ url: targetUrl, status: 'OK' });
        return { domain, feedUrl: targetUrl, xml: text, attempts };
      } catch (err: any) {
        const msg = err?.name === 'AbortError' ? 'Timeout (15s)' : (err?.message || 'Network error');
        attempts.push({ url: targetUrl, status: msg });
      } finally {
        clearTimeout(timer);
      }
    }
  }

  throw new Error(
    `Все RSS-домены SAV AI недоступны (${attempts.map((a) => `${a.url}: ${a.status}`).slice(0, 4).join('; ')})`
  );
}

async function resolveUniqueSlug(db: PgDbAdapter, desiredSlug: string, externalId: string): Promise<string> {
  const baseSlug = transliterateSlug(desiredSlug) || `sav-${crypto.createHash('sha1').update(externalId).digest('hex').slice(0, 8)}`;
  const existingWithSlug = await db.get(
    `SELECT id, external_id FROM blog_posts WHERE slug = ? LIMIT 1`,
    [baseSlug]
  );
  if (!existingWithSlug || existingWithSlug.external_id === externalId) {
    return baseSlug;
  }
  const suffix = crypto.createHash('sha1').update(externalId).digest('hex').slice(0, 6);
  const candidate = `${baseSlug}-${suffix}`;
  const conflict = await db.get(`SELECT id FROM blog_posts WHERE slug = ? LIMIT 1`, [candidate]);
  if (!conflict) return candidate;
  return `${baseSlug}-${Date.now().toString(36)}`;
}

async function resolveRecordId(db: PgDbAdapter, externalId: string): Promise<string> {
  const safeDirect = externalId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (safeDirect && safeDirect.length <= 80 && safeDirect === externalId) {
    const existingById = await db.get(`SELECT id, external_id FROM blog_posts WHERE id = ? LIMIT 1`, [safeDirect]);
    if (!existingById || existingById.external_id === externalId) {
      return safeDirect;
    }
  }
  const hash = crypto.createHash('sha1').update(externalId).digest('hex').slice(0, 12);
  return `sav_${hash}`;
}

async function runSyncSavRssFeed(options?: SavRssSyncOptions): Promise<SavRssSyncResult> {
  const syncedAt = new Date().toISOString();
  const db = await getDb();
  const lockDb = await resolveAuthoritativeRssLockDb(db);

  // Check authoritative DB-wide cooldown to avoid overlapping syncs across deploys/restarts/contours
  const minIntervalSec = Number(options?.minIntervalSeconds || 0);
  if (!options?.forceSync && minIntervalSec > 0) {
    try {
      const lastRow = await lockDb.get(`SELECT value FROM system_settings WHERE key = ?`, [SAV_RSS_LAST_SYNC_AT_KEY]);
      const lastMs = Number(lastRow?.value || 0);
      if (Number.isFinite(lastMs) && lastMs > 0 && Date.now() - lastMs < minIntervalSec * 1000) {
        return {
          success: true,
          domain: null,
          feedUrl: null,
          added: 0,
          updated: 0,
          skipped: 0,
          rewritten: 0,
          rewriteErrors: 0,
          totalItems: 0,
          syncedAt,
          attempts: [],
        };
      }
    } catch {
      // continue if table doesn't exist yet
    }
  }

  const syncLockToken = await acquireRewriteDbLock(lockDb, SAV_RSS_SYNC_LOCK_KEY, 240);
  if (!syncLockToken) {
    return {
      success: true,
      domain: null,
      feedUrl: null,
      added: 0,
      updated: 0,
      skipped: 0,
      rewritten: 0,
      rewriteErrors: 0,
      totalItems: 0,
      syncedAt,
      attempts: [],
    };
  }

  try {
    const syncStamp = String(Date.now());
    await lockDb
      .run(
        `INSERT INTO system_settings (key, value, updated_at)
         VALUES (?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
        [SAV_RSS_LAST_SYNC_AT_KEY, syncStamp]
      )
      .catch(() => {});

    await ensureSavRssBlogSchema(db);
    await ensureBlogRssRewritePrompt(db);
    await replaceDefaultSavRssImageInDb(db);

    let fetched: { domain: string; feedUrl: string; xml: string; attempts: Array<{ url: string; status: string }> };
    try {
      fetched = await fetchRssXmlWithFailover(options);
    } catch (err: any) {
      const failedResult: SavRssSyncResult = {
        success: false,
        domain: null,
        feedUrl: null,
        added: 0,
        updated: 0,
        skipped: 0,
        rewritten: 0,
        rewriteErrors: 0,
        totalItems: 0,
        syncedAt,
        attempts: [],
        error: err?.message || 'Ошибка загрузки RSS ленты SAV AI',
      };
      lastSyncResult = failedResult;
      return failedResult;
    }

    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
      cdataPropName: '__cdata',
      textNodeName: '#text',
      trimValues: true,
      parseTagValue: false,
      isArray: (name) => name === 'item' || name === 'media:content' || name === 'category',
    });

    const parsed = parser.parse(fetched.xml);
    const rawItems: Record<string, unknown>[] = parsed?.rss?.channel?.item || [];
    const items = Array.isArray(rawItems) ? rawItems : [rawItems].filter(Boolean);

    let added = 0;
    let updated = 0;
    let skipped = 0;
    let rewritten = 0;
    let rewriteErrors = 0;
    const maxRewritesPerRun = options?.skipAiRewrite
      ? 0
      : Math.max(0, Number.isFinite(Number(options?.maxRewritesPerRun)) ? Number(options?.maxRewritesPerRun) : 3);
    let rewritesAttempted = 0;
    const seenExternalIds = new Set<string>();

    for (const item of items) {
      if (!item || typeof item !== 'object') continue;

      const savId = getTagValue(item, 'sav:id');
      const guid = getTagValue(item, 'guid');
      const link = sanitizeSafeUrl(getTagValue(item, 'link'));
      const externalId = savId || guid || link;
      if (!externalId || seenExternalIds.has(externalId)) continue;
      seenExternalIds.add(externalId);

      const savUpdatedAt = getTagValue(item, 'sav:updatedAt');
      const atomUpdated = getTagValue(item, 'atom:updated');
      const savPublishedAt = getTagValue(item, 'sav:publishedAt');
      const pubDate = getTagValue(item, 'pubDate');
      const incomingUpdatedAt = savUpdatedAt || atomUpdated || savPublishedAt || pubDate || '';

      let existing = await db.get(
        `SELECT id, slug, external_updated_at, ai_rewritten, raw_content_hash, author, "authorRole", authorrole FROM blog_posts WHERE external_id = ? LIMIT 1`,
        [externalId]
      );
      if (!existing && link) {
        existing = await db.get(
          `SELECT id, slug, external_updated_at, ai_rewritten, raw_content_hash, author, "authorRole", authorrole FROM blog_posts WHERE source_url = ? LIMIT 1`,
          [link]
        );
      }

      if (existing && existing.external_updated_at && incomingUpdatedAt && existing.external_updated_at === incomingUpdatedAt) {
        skipped++;
        continue;
      }

    const rawTitle = getTagValue(item, 'title') || 'Публикация ИИ Ревизор';
    const rawSlugAttr = getTagValue(item, 'sav:slug');
    const rawSlug = rawSlugAttr || rawTitle;
    const categoryRaw = getTagValue(item, 'sav:category', 'category') || 'ИИ в бизнесе';
    const rawCategory = categoryRaw.trim() || 'ИИ в бизнесе';

    const descriptionRaw = getTagValue(item, 'description');
    const rawSummary = stripHtmlSummary(descriptionRaw) || rawTitle.slice(0, 180);

    const contentMarkdown = getTagValue(item, 'sav:contentMarkdown');
    const contentEncoded = getTagValue(item, 'content:encoded');
    const rawContentParsed = contentMarkdown
      ? normalizeRssMarkdownContent(contentMarkdown)
      : (contentEncoded ? convertHtmlFallbackToMarkdown(contentEncoded) : rawSummary);
    const rawContent = normalizeProTalkFileUrl(replaceSavDefaultImage(normalizeRssMarkdownContent(rawContentParsed)));
    if (!rawContent.trim()) continue;

    const rawHash = computeRawContentHash({ title: rawTitle, summary: rawSummary, content: rawContent });

    // Protect AI-rewritten posts from being overwritten when raw source hash hasn't changed
    if (existing && existing.ai_rewritten && existing.raw_content_hash === rawHash) {
      if (incomingUpdatedAt && existing.external_updated_at !== incomingUpdatedAt) {
        await db.run(`UPDATE blog_posts SET external_updated_at = ? WHERE id = ?`, [incomingUpdatedAt, existing.id]);
      }
      skipped++;
      continue;
    }

    const telegramPostUrl = sanitizeSafeUrl(getTagValue(item, 'sav:telegramPostUrl'));
    const sourceUrl = link || telegramPostUrl || '';

    // Media & Buttons JSON
    const savMediaRaw = getTagValue(item, 'sav:mediaJson');
    let mediaItems = sanitizeMediaArray(savMediaRaw);
    if (mediaItems.length === 0) {
      mediaItems = extractMediaFromMediaContent(item);
    }
    const buttonsMatrix = sanitizeButtonsMatrix(getTagValue(item, 'sav:buttonsJson'));

    // Cover image (MUST be an image URL, never .mp4; normalized to file.pro-talk.ru/tgf/)
    const savCoverImage = replaceSavDefaultImage(sanitizeHttpUrl(getTagValue(item, 'sav:coverImage')));
    const mediaThumbNode = item['media:thumbnail'] as Record<string, unknown> | undefined;
    const mediaThumbUrl = mediaThumbNode ? replaceSavDefaultImage(sanitizeHttpUrl(mediaThumbNode['@_url'])) : '';
    const enclosureNode = item['enclosure'] as Record<string, unknown> | undefined;
    const enclosureUrl = enclosureNode ? replaceSavDefaultImage(sanitizeHttpUrl(enclosureNode['@_url'])) : '';
    const enclosureType = enclosureNode ? String(enclosureNode['@_type'] || '').toLowerCase() : '';
    const enclosureIsVideo = enclosureType.startsWith('video/') || isVideoAssetUrl(enclosureUrl);
    const firstPhotoFromMedia = replaceSavDefaultImage(
      mediaItems.find((m) => m.type === 'photo' && m.url && !isVideoAssetUrl(m.url))?.url || ''
    );
    const firstPosterFromMedia = replaceSavDefaultImage(
      mediaItems.find((m) => m.posterUrl && !isVideoAssetUrl(m.posterUrl))?.posterUrl || ''
    );

    const coverImageCandidates = [
      savCoverImage,
      mediaThumbUrl,
      !enclosureIsVideo ? enclosureUrl : '',
      firstPhotoFromMedia,
      firstPosterFromMedia,
    ];
    const resolvedCoverImage = normalizeProTalkFileUrl(
      replaceSavDefaultImage(
        coverImageCandidates.find((u) => Boolean(u) && !isVideoAssetUrl(u)) || DEFAULT_BLOG_FALLBACK_IMAGE
      )
    );

    // Cover video (only playable video URL <= 20MB, never tooLarge)
    const savCoverVideo = sanitizeHttpUrl(getTagValue(item, 'sav:coverVideo'));
    const firstPlayableVideo = mediaItems.find((m) => m.type === 'video' && !m.tooLarge && m.url)?.url || '';
    const resolvedCoverVideo = normalizeProTalkFileUrl(
      savCoverVideo || (enclosureIsVideo ? enclosureUrl : '') || firstPlayableVideo || ''
    );

    const rawSeoTitle = getTagValue(item, 'sav:seoTitle') || rawTitle;
    const rawSeoDesc = stripHtmlSummary(getTagValue(item, 'sav:seoDescription')) || rawSummary;
    const rawSeoKeywords = getTagValue(item, 'sav:seoKeywords') || `${rawCategory}, ИИ Ревизор, ИИ Рапорт`;
    const rawHashtags = extractBlogHashtags(rawContent, rawSeoKeywords, getTagValue(item, 'sav:tags'));

    // Attempt AI SEO/GEO/SMM Rewrite via ProTalk (chat_id = "rss") on new/updated articles within per-run cap
    let title = rawTitle;
    let category = rawCategory;
    let summary = rawSummary;
    let content = rawContent;
    let seoTitle = rawSeoTitle;
    let seoDesc = rawSeoDesc;
    let seoKeywords = rawSeoKeywords;
    let tags = mergeTagsWithHashtags(rawSeoKeywords, rawHashtags);
    let ogTitle = rawSeoTitle;
    let ogDescription = rawSeoDesc;
    let faqJson = '[]';
    let keyTakeawaysJson = '[]';
    let aiRewritten = false;

    // Disable automatic AI rewrite for existing-rewritten or old (>24h) posts so deploys & crons never touch old articles.
    const rawPublishedCandidate = savPublishedAt || pubDate || '';
    const isEligibleNewPost = (!existing || !existing.ai_rewritten) && isFreshNewPostForAutoRewrite(rawPublishedCandidate);
    const shouldRewriteNow = isEligibleNewPost && rewritesAttempted < maxRewritesPerRun;
    const authExisting =
      lockDb !== db
        ? await lockDb
            .get(
              `SELECT id, ai_rewritten FROM blog_posts WHERE external_id = ? OR (source_url IS NOT NULL AND source_url <> '' AND source_url = ?) LIMIT 1`,
              [externalId, sourceUrl]
            )
            .catch(() => null)
        : null;

    if (shouldRewriteNow && !authExisting?.ai_rewritten) {
      const retryCount = await getRssRewriteRetryCount(lockDb, externalId);
      const cooldownKey = buildRssRetryCooldownLockKey(externalId);
      const cooldownRow = await lockDb
        .get(`SELECT value FROM system_settings WHERE key = ?`, [cooldownKey])
        .catch(() => null);
      const cooldownUntil = Number(String(cooldownRow?.value || '').split(':')[0] || 0);
      const inCooldown = Number.isFinite(cooldownUntil) && cooldownUntil > Date.now();

      if (retryCount < RSS_REWRITE_MAX_RETRIES && !inCooldown) {
        const itemClaimKey = buildRssItemClaimLockKey(externalId, rawHash);
        const extActiveKey = buildRssExternalActiveLockKey(externalId);
        const itemClaimLock = await acquireRewriteDbLock(lockDb, itemClaimKey, 86400);
        const extActiveLock = itemClaimLock ? await acquireRewriteDbLock(lockDb, extActiveKey, 300) : null;

        if (itemClaimLock && extActiveLock) {
          if (lockDb !== db) {
            await db
              .run(
                `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
                [itemClaimKey, itemClaimLock]
              )
              .catch(() => {});
          }
          rewritesAttempted++;
          try {
            const aiOut = await rewriteRssArticleWithAi(db, {
              title: rawTitle,
              summary: rawSummary,
              content: rawContent,
              category: rawCategory,
              tags,
              seoTitle: rawSeoTitle,
              seoDesc: rawSeoDesc,
              seoKeywords: rawSeoKeywords,
              sourceUrl,
              telegramPostUrl,
            });
            title = aiOut.title;
            category = aiOut.category;
            summary = aiOut.summary;
            content = aiOut.content;
            seoTitle = aiOut.seoTitle;
            seoDesc = aiOut.seoDesc;
            seoKeywords = aiOut.seoKeywords;
            tags = mergeTagsWithHashtags(aiOut.tags, extractBlogHashtags(aiOut.content, rawHashtags, aiOut.tags));
            ogTitle = aiOut.ogTitle;
            ogDescription = aiOut.ogDescription;
            faqJson = JSON.stringify(aiOut.faq);
            keyTakeawaysJson = JSON.stringify(aiOut.keyTakeaways);
            aiRewritten = true;
            rewritten++;
            await clearRssRewriteRetryState(lockDb, externalId);
          } catch (rwErr: any) {
            rewriteErrors++;
            await releaseRewriteDbLock(lockDb, itemClaimKey, itemClaimLock);
            if (lockDb !== db) {
              await releaseRewriteDbLock(db, itemClaimKey, itemClaimLock).catch(() => {});
            }
            await incrementRssRewriteRetryCount(lockDb, externalId);
            await acquireRewriteDbLock(lockDb, cooldownKey, RSS_REWRITE_RETRY_COOLDOWN_SEC).catch(() => null);
            console.warn(`[SAV RSS AI Rewrite] ⚠️ Fallback to raw for "${rawTitle.slice(0, 60)}":`, rwErr?.message || rwErr);
          } finally {
            await releaseRewriteDbLock(lockDb, extActiveKey, extActiveLock);
          }
        } else if (itemClaimLock && !extActiveLock) {
          await releaseRewriteDbLock(lockDb, itemClaimKey, itemClaimLock);
        }
      }
    }

    // Never overwrite an already AI-rewritten article with raw fallback when AI wasn't run/failed
    if ((existing?.ai_rewritten || authExisting?.ai_rewritten) && !aiRewritten) {
      skipped++;
      continue;
    }

    const readMinutesRaw = Number(getTagValue(item, 'sav:readTimeMinutes'));
    const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
    const readMinutes =
      Number.isFinite(readMinutesRaw) && readMinutesRaw > 0 && !aiRewritten
        ? Math.round(readMinutesRaw)
        : Math.max(3, Math.ceil(wordCount / 180));
    const readTime = `${readMinutes} мин`;

    // Always preserve original RSS channel author and never invent/replace with CEO name
    const rssAuthor = getTagValue(item, 'sav:authorName', 'dc:creator', 'author');
    const rssAuthorRole = getTagValue(item, 'sav:authorRole');
    const author =
      rssAuthor ||
      String(existing?.author || '').trim() ||
      'Нейросети - SAV AI';
    const authorRole =
      rssAuthorRole ||
      String(existing?.authorRole || existing?.authorrole || '').trim() ||
      'Telegram @SAV_AI';

    const publishedIso = parseIsoDateOrNull(savPublishedAt || pubDate) || new Date().toISOString();
    const dateStr = formatRussianDate(publishedIso);
    const mediaJsonStr = JSON.stringify(mediaItems);
    const buttonsJsonStr = JSON.stringify(buttonsMatrix);

    if (existing) {
      await db.run(
        `UPDATE blog_posts SET
           title = ?,
           category = ?,
           tags = ?,
           date = ?,
           "readTime" = ?,
           readtime = ?,
           author = ?,
           "authorRole" = ?,
           authorrole = ?,
           image = ?,
           cover_image = ?,
           cover_image_url = ?,
           cover_video_url = ?,
           summary = ?,
           excerpt = ?,
           content = ?,
           "seoTitle" = ?,
           seotitle = ?,
           "seoDesc" = ?,
           seodesc = ?,
           "seoKeywords" = ?,
           seokeywords = ?,
           og_title = ?,
           og_description = ?,
           faq_json = ?,
           key_takeaways_json = ?,
           ai_rewritten = ?,
           rewritten_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE rewritten_at END,
           raw_content_hash = ?,
           external_updated_at = ?,
           source_url = ?,
           telegram_post_url = ?,
           media_json = ?,
           buttons_json = ?,
           is_published = TRUE,
           updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND (COALESCE(ai_rewritten, FALSE) = FALSE OR ? = TRUE)`,
        [
          title,
          category,
          tags,
          dateStr,
          readTime,
          readTime,
          author,
          authorRole,
          authorRole,
          resolvedCoverImage,
          resolvedCoverImage,
          resolvedCoverImage,
          resolvedCoverVideo,
          summary,
          summary,
          content,
          seoTitle,
          seoTitle,
          seoDesc,
          seoDesc,
          seoKeywords,
          seoKeywords,
          ogTitle,
          ogDescription,
          faqJson,
          keyTakeawaysJson,
          aiRewritten,
          aiRewritten,
          rawHash,
          incomingUpdatedAt,
          sourceUrl,
          telegramPostUrl,
          mediaJsonStr,
          buttonsJsonStr,
          existing.id,
          aiRewritten,
        ]
      );
      updated++;
    } else {
      const slugSeed = aiRewritten && !rawSlugAttr ? title : rawSlug;
      const slug = await resolveUniqueSlug(db, slugSeed, externalId);
      const id = await resolveRecordId(db, externalId);
      await db.run(
        `INSERT INTO blog_posts
           (id, title, slug, category, tags, date, "readTime", readtime, author, "authorRole", authorrole,
            image, cover_image, cover_image_url, cover_video_url, "imagePrompt", imageprompt,
            summary, excerpt, content, "seoTitle", seotitle, "seoDesc", seodesc, "seoKeywords", seokeywords,
            og_title, og_description, faq_json, key_takeaways_json, ai_rewritten, rewritten_at, raw_content_hash,
            external_id, external_updated_at, source_url, telegram_post_url, media_json, buttons_json,
            is_published, published_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 ?, ?, ?, ?, '', '',
                 ?, ?, ?, ?, ?, ?, ?, ?, ?,
                 ?, ?, ?, ?, ?, CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE NULL END, ?,
                 ?, ?, ?, ?, ?, ?,
                 TRUE, ?::timestamptz, ?::timestamptz, CURRENT_TIMESTAMP)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           category = EXCLUDED.category,
           tags = EXCLUDED.tags,
           date = EXCLUDED.date,
           "readTime" = EXCLUDED."readTime",
           readtime = EXCLUDED.readtime,
           author = EXCLUDED.author,
           "authorRole" = EXCLUDED."authorRole",
           authorrole = EXCLUDED.authorrole,
           image = EXCLUDED.image,
           cover_image = EXCLUDED.cover_image,
           cover_image_url = EXCLUDED.cover_image_url,
           cover_video_url = EXCLUDED.cover_video_url,
           summary = EXCLUDED.summary,
           excerpt = EXCLUDED.excerpt,
           content = EXCLUDED.content,
           "seoTitle" = EXCLUDED."seoTitle",
           seotitle = EXCLUDED.seotitle,
           "seoDesc" = EXCLUDED."seoDesc",
           seodesc = EXCLUDED.seodesc,
           "seoKeywords" = EXCLUDED."seoKeywords",
           seokeywords = EXCLUDED.seokeywords,
           og_title = EXCLUDED.og_title,
           og_description = EXCLUDED.og_description,
           faq_json = EXCLUDED.faq_json,
           key_takeaways_json = EXCLUDED.key_takeaways_json,
           ai_rewritten = EXCLUDED.ai_rewritten,
           rewritten_at = COALESCE(EXCLUDED.rewritten_at, blog_posts.rewritten_at),
           raw_content_hash = EXCLUDED.raw_content_hash,
           external_updated_at = EXCLUDED.external_updated_at,
           source_url = EXCLUDED.source_url,
           telegram_post_url = EXCLUDED.telegram_post_url,
           media_json = EXCLUDED.media_json,
           buttons_json = EXCLUDED.buttons_json,
           updated_at = CURRENT_TIMESTAMP
         WHERE COALESCE(blog_posts.ai_rewritten, FALSE) = FALSE OR EXCLUDED.ai_rewritten = TRUE`,
        [
          id,
          title,
          slug,
          category,
          tags,
          dateStr,
          readTime,
          readTime,
          author,
          authorRole,
          authorRole,
          resolvedCoverImage,
          resolvedCoverImage,
          resolvedCoverImage,
          resolvedCoverVideo,
          summary,
          summary,
          content,
          seoTitle,
          seoTitle,
          seoDesc,
          seoDesc,
          seoKeywords,
          seoKeywords,
          ogTitle,
          ogDescription,
          faqJson,
          keyTakeawaysJson,
          aiRewritten,
          aiRewritten,
          rawHash,
          externalId,
          incomingUpdatedAt,
          sourceUrl,
          telegramPostUrl,
          mediaJsonStr,
          buttonsJsonStr,
          publishedIso,
          publishedIso,
        ]
      );
      added++;
    }
  }

  if (!options?.skipAiRewrite && rewritesAttempted < maxRewritesPerRun) {
    try {
      const pendingLimit = Math.max(1, maxRewritesPerRun - rewritesAttempted);
      const pendingRes = await rewritePendingRssPostsBatch(db, pendingLimit, { includeOld: false });
      rewritten += pendingRes.succeeded;
      rewriteErrors += pendingRes.failed;
    } catch (pendingErr: any) {
      console.warn('[SAV RSS Sync] Pending fresh rewrite batch warning:', pendingErr?.message || pendingErr);
    }
  }

  if (added > 0 || updated > 0 || rewritten > 0) {
    emitDbChange('blog_posts', 'update', 'sav-rss-sync');
  }

    const result: SavRssSyncResult = {
      success: true,
      domain: fetched.domain,
      feedUrl: fetched.feedUrl,
      added,
      updated,
      skipped,
      rewritten,
      rewriteErrors,
      totalItems: items.length,
      syncedAt,
      attempts: fetched.attempts,
    };
    lastSyncResult = result;
    return result;
  } finally {
    await releaseRewriteDbLock(lockDb, SAV_RSS_SYNC_LOCK_KEY, syncLockToken);
  }
}

export async function replaceDefaultSavRssImageInDb(db: PgDbAdapter): Promise<number> {
  const pattern = `%${SAV_RSS_DEFAULT_PLACEHOLDER_IMAGE}%`;
  const matching = await db.all(
    `SELECT id, image, cover_image, cover_image_url, media_json, content
     FROM blog_posts
     WHERE COALESCE(image, '') LIKE ?
        OR COALESCE(cover_image, '') LIKE ?
        OR COALESCE(cover_image_url, '') LIKE ?
        OR COALESCE(media_json, '') LIKE ?
        OR COALESCE(content, '') LIKE ?`,
    [pattern, pattern, pattern, pattern, pattern]
  );

  if (!matching || matching.length === 0) return 0;

  for (const row of matching) {
    await db.run(
      `UPDATE blog_posts
       SET image = ?,
           cover_image = ?,
           cover_image_url = ?,
           media_json = ?,
           content = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        row.image == null ? null : replaceSavDefaultImage(String(row.image)),
        row.cover_image == null ? null : replaceSavDefaultImage(String(row.cover_image)),
        row.cover_image_url == null ? null : replaceSavDefaultImage(String(row.cover_image_url)),
        row.media_json == null ? null : replaceSavDefaultImage(String(row.media_json)),
        row.content == null ? null : replaceSavDefaultImage(String(row.content)),
        row.id,
      ]
    );
  }

  emitDbChange('blog_posts', 'update', 'sav-rss-default-image-replace');
  return matching.length;
}

export async function backfillBlogPostsHashtagsInDb(db: PgDbAdapter): Promise<number> {
  const rows = await db.all(`SELECT id, tags, content FROM blog_posts`);
  let updatedCount = 0;

  for (const row of rows || []) {
    const contentHashtags = extractBlogHashtags(typeof row.content === 'string' ? row.content : '');
    if (contentHashtags.length === 0) continue;
    const currentTags = String(row.tags || '');
    const mergedTags = mergeTagsWithHashtags(currentTags, contentHashtags);
    if (mergedTags !== currentTags) {
      await db.run(`UPDATE blog_posts SET tags = ? WHERE id = ?`, [mergedTags, row.id]);
      updatedCount++;
    }
  }

  return updatedCount;
}

export async function normalizeBlogPostsMediaSchema(db: PgDbAdapter): Promise<void> {
  try {
    await ensureSavRssBlogSchema(db);
    await replaceDefaultSavRssImageInDb(db);
    await db.run(
      `UPDATE blog_posts
       SET cover_image_url = COALESCE(NULLIF(cover_image_url, ''), NULLIF(image, ''), NULLIF(cover_image, ''), ?),
           cover_image = COALESCE(NULLIF(cover_image, ''), NULLIF(cover_image_url, ''), NULLIF(image, ''), ?),
           image = COALESCE(NULLIF(image, ''), NULLIF(cover_image_url, ''), NULLIF(cover_image, ''), ?),
           media_json = COALESCE(NULLIF(media_json, ''), '[]'),
           buttons_json = COALESCE(NULLIF(buttons_json, ''), '[]'),
           is_published = COALESCE(is_published, TRUE)
       WHERE cover_image_url IS NULL
          OR cover_image_url = ''
          OR cover_image IS NULL
          OR cover_image = ''
          OR image IS NULL
          OR image = ''
          OR media_json IS NULL
          OR buttons_json IS NULL
          OR is_published IS NULL`,
      [DEFAULT_BLOG_FALLBACK_IMAGE, DEFAULT_BLOG_FALLBACK_IMAGE, DEFAULT_BLOG_FALLBACK_IMAGE]
    );
    await backfillBlogPostsHashtagsInDb(db);
  } catch (err) {
    console.warn('Warning while normalizing legacy blog_posts media schema:', err);
  }
}

export async function syncSavRssFeed(options?: SavRssSyncOptions): Promise<SavRssSyncResult> {
  if (syncInFlight) {
    return syncInFlight;
  }
  syncInFlight = runSyncSavRssFeed(options).finally(() => {
    syncInFlight = null;
  });
  return syncInFlight;
}
