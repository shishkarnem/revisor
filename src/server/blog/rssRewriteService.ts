import crypto from 'crypto';
import type { PgDbAdapter } from '../../db/initDb';
import { callProTalkAi, safeParseAiJson } from '../../../server/protalk';
import { emitDbChange } from '../realtimeEvents';
import { normalizeProTalkFileUrl } from './filestoreMigration';
import { replaceSavDefaultImage } from './rssSchema';
import { extractBlogHashtags, mergeTagsWithHashtags } from '../../utils/blog/hashtags';

export const BLOG_RSS_REWRITE_ENTITY = 'blog_rss_rewrite';
export const DEFAULT_BLOG_RSS_CHAT_ID = 'rss';

export interface BlogFaqItem {
  question: string;
  answer: string;
}

export interface RssRewriteInput {
  title: string;
  summary: string;
  content: string;
  category?: string;
  tags?: string;
  seoTitle?: string;
  seoDesc?: string;
  seoKeywords?: string;
  sourceUrl?: string;
  telegramPostUrl?: string;
}

export interface RssRewriteOutput {
  title: string;
  summary: string;
  content: string;
  seoTitle: string;
  seoDesc: string;
  seoKeywords: string;
  ogTitle: string;
  ogDescription: string;
  category: string;
  tags: string;
  keyTakeaways: string[];
  faq: BlogFaqItem[];
  usedChatId: string;
}

export const DEFAULT_BLOG_RSS_REWRITE_PROMPT = `Ты — ведущий SEO-редактор, GEO-архитектор (оптимизация под AI-поисковики: Яндекс Нейро, Google AI Overviews, ChatGPT Search, Perplexity) и бренд-стратег SaaS-экосистемы ООО «РентРоп» — платформы «ИИ Ревизор» и «ИИ Рапорт» (https://ii-rr.ru/).

ТВОЯ ЗАДАЧА:
Глубоко переписать и SEO/GEO-упаковать входящую статью из RSS-ленты под бренд и продукты нашей платформы и экосистемы, сохраняя исходный смысл, логическую структуру и полезность материала, но делая текст на 100% уникальным, экспертным и неотличимым от нативных авторских публикаций для поисковых роботов.

ЧТО ОБЯЗАТЕЛЬНО СОХРАНИТЬ БЕЗ ПОТЕРЬ:
1. Все токены-плейсхолдеры вида [[MEDIA_BLOCK_0]], [[MEDIA_BLOCK_1]] и т.д. — ОНИ ДОЛЖНЫ ОСТАТЬСЯ В ТЕКСТЕ НА СВОИХ МЕСТАХ ТОЧЬ-В-ТОЧЬ БЕЗ ИЗМЕНЕНИЙ ИМЕНИ И РЕГИСТРА.
2. Все Markdown-изображения ![alt](url) (при необходимости обнови alt-описание на релевантное с ключами, но URL картинки сохраняй точно).
3. Все исходные внешние ссылки [текст](url) из оригинальной статьи — не удаляй ссылки и медиа, адаптируй подводку вокруг них под наш контекст.
4. Иерархию смысловых блоков (заголовки H2/H3, списки, таблицы, кейсы, факты и цифры). Не искажай суть.
5. Все исходные #хэштеги (в формате #prompt, #агенты, #llm и т.п. — НЕ путать с Markdown-заголовками # H1/H2!) — обязательно сохраняй их в тексте статьи и добавляй в поле "tags".

КАК АДАПТИРОВАТЬ ПОД НАШУ ПЛАТФОРМУ И ЭКОСИСТЕМУ:
- Заменяй упоминания чужих брендов/каналов (например SAV AI или сторонних сервисов из текста подводки, если это промо-концовка, при этом сохраняя исходные полезные ссылки) на нативную связку с «ИИ Ревизор» и «ИИ Рапорт».
- Органично вплетай практические сценарии применения на нашей платформе: голосовые сменные отчеты сотрудников за 2 минуты в Telegram и веб-кабинете, автооценка качества (Quality Score), проверка чек-листов и фотоотчетов компьютерным зрением, умный Гантт, строительный аудит КС-2/КС-3 и геймификация мотивации в Магазине Благ.
- Включай 1–2 уместные нативные ссылки внутри текста на наши разделы или продукты экосистемы из списка контекста (например: [ИИ Ревизор](https://ii-rr.ru/), [Блог и кейсы](https://ii-rr.ru/blog), [Академия](https://ii-rr.ru/academy) и релевантные продукты экосистемы).
- Добавляй в начало статьи (после первого абзаца) короткий блок «## Коротко о главном» (3–5 емких тезисов списком) — это критично для цитирования в Яндекс Нейро, ChatGPT Search и Perplexity.
- В финале статьи добавляй блок «## Частые вопросы (FAQ)» (3–4 точных вопроса и лаконичных ответа по теме статьи + применению в бизнесе) и продублируй их в поле JSON "faq" для Schema.org FAQPage.

ТРЕБОВАНИЯ К SEO И SMM МЕТАДАННЫМ:
- title (H1): цепляющий, экспертный, с главным поисковым ключом (до 70 символов, без мусорных эмодзи и кликбейта).
- seoTitle (title tag): 50–65 символов, главный ключ ближе к началу, без дублирования слов, без эмодзи.
- seoDesc (meta description): 135–160 символов, четкая бизнес-выгода + мягкий призыв (CTA).
- seoKeywords: 6–10 релевантных средне- и низкочастотных + LSI-ключей через запятую.
- ogTitle (SMM/Telegram/VK): до 65 символов, акцентированный заголовок для высокой кликабельности в ленте и репостах.
- ogDescription: 110–150 символов, интригующее и конкретное превью для соцсетей.
- summary: 150–220 символов, структурированная аннотация для карточки блога.
- category: строго одна из ["ИИ в бизнесе", "Технологии", "Интеграции", "Мотивация", "ИИ-Коучинг"].
- Язык: профессиональный, живой деловой русский язык без «воды», канцеляризмов и шаблонных AI-штампов («в современном быстро меняющемся мире»).

ФОРМАТ ОТВЕТА — СТРОГО ЧИСТЫЙ JSON (без markdown-обертки \`\`\`json):
{
  "title": "...",
  "summary": "...",
  "seoTitle": "...",
  "seoDesc": "...",
  "seoKeywords": "...",
  "ogTitle": "...",
  "ogDescription": "...",
  "category": "ИИ в бизнесе",
  "tags": "...",
  "keyTakeaways": ["...", "...", "..."],
  "faq": [
    { "question": "...", "answer": "..." }
  ],
  "content": "..."
}`;

export const DEFAULT_BLOG_RSS_EXAMPLE_JSON = JSON.stringify(
  {
    title: 'Голосовые отчеты сотрудников в Telegram: как сократить рутину в 4 раза с ИИ Рапорт',
    summary: 'Разбираем, как бизнес переходит от текстовых сводок к голосовым отчетам в Telegram с проверкой качества ИИ Ревизор.',
    seoTitle: 'Голосовые отчеты сотрудников в Telegram — автоматизация в ИИ Рапорт',
    seoDesc: 'Узнайте, как внедрить голосовые сменные отчеты в Telegram за 2 минуты и повысить дисциплину команды до 98% с платформой ИИ Ревизор.',
    seoKeywords: 'голосовые отчеты, отчеты в Telegram, ИИ Рапорт, ИИ Ревизор, автоматизация контроля сотрудников, чек-листы бизнеса',
    ogTitle: 'Голосовые отчеты в Telegram за 2 минуты: опыт автоматизации бизнеса',
    ogDescription: 'Как заменить ручные таблицы на голосовые рапорты в Telegram и контролировать выполнение задач без микроменеджмента.',
    category: 'ИИ в бизнесе',
    tags: 'голосовые отчеты, Telegram, ИИ Рапорт, автоматизация',
    keyTakeaways: [
      'Сотрудник надиктовывает итоги смены голосом за 2 минуты вместо 20 минут заполнения таблиц.',
      'ИИ Рапорт автоматически извлекает показатели, инциденты и заполняет шаблон отчета.'
    ],
    faq: [
      {
        question: 'Сколько времени занимает внедрение голосовых отчетов ИИ Рапорт?',
        answer: 'Подключение компании, настройка шаблонов и Telegram-бота занимает от 5 до 15 минут. Сотрудники сразу могут сдавать отчеты голосом без дополнительного обучения.'
      }
    ],
    content: '## Введение\n\nТекст статьи...\n\n[[MEDIA_BLOCK_0]]'
  },
  null,
  2
);

export function computeRawContentHash(input: { title: string; summary: string; content: string }): string {
  return crypto
    .createHash('sha256')
    .update(`${input.title || ''}\n---\n${input.summary || ''}\n---\n${input.content || ''}`)
    .digest('hex')
    .slice(0, 32);
}

export async function ensureBlogRssRewritePrompt(db: PgDbAdapter): Promise<{
  entity_type: string;
  system_prompt: string;
  example_response: string;
  chat_id_rule: string;
  updated_at?: string;
}> {
  await db.run(
    `INSERT INTO protalk_prompts (entity_type, system_prompt, example_response, chat_id_rule, updated_at)
     VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT (entity_type) DO NOTHING`,
    [
      BLOG_RSS_REWRITE_ENTITY,
      DEFAULT_BLOG_RSS_REWRITE_PROMPT,
      DEFAULT_BLOG_RSS_EXAMPLE_JSON,
      DEFAULT_BLOG_RSS_CHAT_ID,
    ]
  );

  const row = await db.get(`SELECT * FROM protalk_prompts WHERE entity_type = ?`, [BLOG_RSS_REWRITE_ENTITY]);
  return {
    entity_type: BLOG_RSS_REWRITE_ENTITY,
    system_prompt: String(row?.system_prompt || DEFAULT_BLOG_RSS_REWRITE_PROMPT),
    example_response: String(row?.example_response || DEFAULT_BLOG_RSS_EXAMPLE_JSON),
    chat_id_rule: String(row?.chat_id_rule || DEFAULT_BLOG_RSS_CHAT_ID).trim() || DEFAULT_BLOG_RSS_CHAT_ID,
    updated_at: row?.updated_at,
  };
}

function protectMediaBlocksAndExtractLinks(markdown: string): {
  maskedContent: string;
  mediaBlocks: Array<{ token: string; originalBlock: string }>;
  originalLinks: Array<{ label: string; url: string; isImage: boolean }>;
} {
  const mediaBlocks: Array<{ token: string; originalBlock: string }> = [];
  let idx = 0;

  // 1. Protect ```tg-video ...```, ```tg-gallery ...```, ```tg-buttons ...```, ```tg-collapse ...``` blocks verbatim
  const maskedContent = String(markdown || '').replace(
    /```tg-(?:video|gallery|buttons|collapse)\b[\s\S]*?```/gi,
    (block) => {
      const token = `[[MEDIA_BLOCK_${idx++}]]`;
      mediaBlocks.push({ token, originalBlock: normalizeProTalkFileUrl(replaceSavDefaultImage(block)) });
      return `\n\n${token}\n\n`;
    }
  );

  // 2. Collect all markdown links & images so none get lost if AI accidentally drops one
  const originalLinks: Array<{ label: string; url: string; isImage: boolean }> = [];
  const seenUrls = new Set<string>();
  const linkRegex = /(!?)\[([^\]]*)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRegex.exec(maskedContent)) !== null) {
    const isImage = m[1] === '!';
    const label = (m[2] || '').trim();
    const url = normalizeProTalkFileUrl(replaceSavDefaultImage(m[3].trim()));
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    originalLinks.push({ label, url, isImage });
  }

  return { maskedContent: maskedContent.trim(), mediaBlocks, originalLinks };
}

function restoreMediaBlocksAndEnsureLinks(
  aiContent: string,
  mediaBlocks: Array<{ token: string; originalBlock: string }>,
  originalLinks: Array<{ label: string; url: string; isImage: boolean }>,
  keyTakeaways: string[],
  faq: BlogFaqItem[],
  originalHashtags: string[] = []
): string {
  let out = normalizeProTalkFileUrl(replaceSavDefaultImage(String(aiContent || '').trim()));

  // Restore protected tg-* blocks at placeholder positions; append any dropped block safely
  const missingBlocks: string[] = [];
  for (const b of mediaBlocks) {
    if (out.includes(b.token)) {
      out = out.split(b.token).join(b.originalBlock);
    } else {
      missingBlocks.push(b.originalBlock);
    }
  }
  if (missingBlocks.length > 0) {
    out = `${out}\n\n${missingBlocks.join('\n\n')}`.trim();
  }

  // Ensure every original non-internal link or image from source content still exists
  const outLower = out.toLowerCase();
  const missingLinks: string[] = [];
  for (const link of originalLinks) {
    const cleanCheck = link.url.split('?')[0].toLowerCase();
    if (!outLower.includes(cleanCheck)) {
      if (link.isImage) {
        missingLinks.push(`![${link.label || 'Иллюстрация'}](${link.url})`);
      } else {
        missingLinks.push(`- [${link.label || link.url}](${link.url})`);
      }
    }
  }

  // Append Key Takeaways if missing from content
  if (keyTakeaways.length > 0 && !/##\s*коротко о главном/i.test(out)) {
    const bullets = keyTakeaways.map((t) => `- ${t}`).join('\n');
    out = `## Коротко о главном\n\n${bullets}\n\n${out}`;
  }

  // Append FAQ Markdown block if structured FAQ was returned but not in body
  if (faq.length > 0 && !/##\s*(?:частые вопросы|faq)/i.test(out)) {
    const faqSection = faq
      .map((item) => `### ${item.question}\n\n${item.answer}`)
      .join('\n\n');
    out = `${out}\n\n## Частые вопросы (FAQ)\n\n${faqSection}`;
  }

  if (missingLinks.length > 0) {
    const missingImgs = missingLinks.filter((x) => x.startsWith('!['));
    const missingAnchors = missingLinks.filter((x) => !x.startsWith('!['));
    if (missingImgs.length > 0) {
      out = `${out}\n\n${missingImgs.join('\n\n')}`;
    }
    if (missingAnchors.length > 0) {
      out = `${out}\n\n### Полезные материалы и ссылки из статьи\n\n${missingAnchors.join('\n')}`;
    }
  }

  if (originalHashtags.length > 0) {
    const existingInOut = new Set(extractBlogHashtags(out));
    const missingHashtags = originalHashtags.filter((tag) => !existingInOut.has(tag));
    if (missingHashtags.length > 0) {
      out = `${out}\n\n${missingHashtags.join(' ')}`;
    }
  }

  return out.replace(/\n{3,}/g, '\n\n').trim();
}

function cleanSeoTitle(raw: string, fallback: string): string {
  const cleaned = String(raw || fallback || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

export async function loadEcosystemPromptContext(db: PgDbAdapter): Promise<string> {
  try {
    const rows = await db.all(
      `SELECT title, url FROM footer_ecosystem_products WHERE COALESCE(is_active, 1) = 1 ORDER BY COALESCE(sort_order, 0) ASC, id ASC LIMIT 25`
    );
    const list = (rows || [])
      .filter((r: any) => r?.title && r?.url)
      .map((r: any) => `- ${String(r.title).trim()}: ${String(r.url).trim()}`);
    if (list.length > 0) {
      return [
        '- ИИ Ревизор & ИИ Рапорт (основная платформа): https://ii-rr.ru/',
        '- Блог и кейсы: https://ii-rr.ru/blog',
        '- Академия и регламенты: https://ii-rr.ru/academy',
        ...list,
      ].join('\n');
    }
  } catch {
    // Fallback below if table not yet seeded
  }
  return [
    '- ИИ Ревизор & ИИ Рапорт (основная платформа): https://ii-rr.ru/',
    '- Блог и кейсы: https://ii-rr.ru/blog',
    '- Академия и регламенты: https://ii-rr.ru/academy',
    '- Робот Рекрутер (ИИ-найм): https://hr-rr.ru/',
  ].join('\n');
}

export async function rewriteRssArticleWithAi(
  db: PgDbAdapter,
  input: RssRewriteInput
): Promise<RssRewriteOutput> {
  const promptRow = await ensureBlogRssRewritePrompt(db);
  const ecosystemList = await loadEcosystemPromptContext(db);
  const originalHashtags = extractBlogHashtags(input.content, input.tags, input.seoKeywords);
  const { maskedContent, mediaBlocks, originalLinks } = protectMediaBlocksAndExtractLinks(input.content);

  const userPromptPayload = [
    `ПЕРЕПИШИ СТАТЬЮ ДЛЯ БЛОГА ПЛАТФОРМЫ «ИИ РЕВИЗОР» И «ИИ РАПОРТ».`,
    ``,
    `ПРОДУКТЫ И РАЗДЕЛЫ НАШЕЙ ЭКОСИСТЕМЫ (для нативной перелинковки):`,
    ecosystemList,
    ``,
    `ИСХОДНЫЕ ДАННЫЕ СТАТЬИ:`,
    `Заголовок: ${input.title}`,
    `Категория: ${input.category || 'ИИ в бизнесе'}`,
    `Аннотация: ${input.summary || ''}`,
    `SEO Title (исходный): ${input.seoTitle || ''}`,
    `SEO Desc (исходный): ${input.seoDesc || ''}`,
    `SEO Keywords (исходные): ${input.seoKeywords || ''}`,
    originalHashtags.length > 0
      ? `ОБЯЗАТЕЛЬНЫЕ #ХЭШТЕГИ ИЗ ОРИГИНАЛА (сохрани в тексте content и в поле tags): ${originalHashtags.join(' ')}`
      : '',
    input.sourceUrl ? `Ссылка-источник: ${input.sourceUrl}` : '',
    input.telegramPostUrl ? `Ссылка на Telegram-пост: ${input.telegramPostUrl}` : '',
    ``,
    `ЗАЩИЩЕННЫЕ МЕДИАБЛОКИ (НЕ ИЗМЕНЯЙ И НЕ УДАЛЯЙ ПЛЕЙСХОЛДЕРЫ!): ${mediaBlocks.map((b) => b.token).join(', ') || 'нет'}`,
    `ОБЯЗАТЕЛЬНЫЕ ССЫЛКИ ДЛЯ СОХРАНЕНИЯ:`,
    originalLinks.length > 0
      ? originalLinks.map((l) => `- ${l.isImage ? 'IMAGE' : 'LINK'}: [${l.label || 'без текста'}](${l.url})`).join('\n')
      : '- внешних ссылок нет',
    ``,
    `ТЕКСТ ИСХОДНОЙ СТАТЬИ (Markdown):`,
    maskedContent,
  ]
    .filter(Boolean)
    .join('\n');

  const usedChatId = promptRow.chat_id_rule || DEFAULT_BLOG_RSS_CHAT_ID;

  const aiResult = await callProTalkAi({
    entityType: BLOG_RSS_REWRITE_ENTITY,
    overrideChatId: usedChatId,
    systemPrompt: promptRow.system_prompt,
    prompt: userPromptPayload,
    jsonOutput: true,
    temperature: 0.35,
    timeoutMs: 120000,
  });

  const parsed = safeParseAiJson<Record<string, any>>(aiResult.reply, {});
  if (!parsed || typeof parsed !== 'object' || !parsed.content || String(parsed.content).trim().length < 80) {
    throw new Error('Нейросеть вернула неполный JSON при рерайте статьи');
  }

  const allowedCategories = ['ИИ в бизнесе', 'Технологии', 'Интеграции', 'Мотивация', 'ИИ-Коучинг'];
  const rawCat = String(parsed.category || input.category || 'ИИ в бизнесе').trim();
  const category = allowedCategories.includes(rawCat) ? rawCat : (input.category || 'ИИ в бизнесе');

  const nextTitle = cleanSeoTitle(parsed.title, input.title).slice(0, 140);
  const nextSummary = cleanSeoTitle(parsed.summary, input.summary || nextTitle).slice(0, 320);
  const nextSeoTitle = cleanSeoTitle(parsed.seoTitle, nextTitle).slice(0, 120);
  const nextSeoDesc = cleanSeoTitle(parsed.seoDesc, nextSummary).slice(0, 260);
  const nextSeoKeywords = String(parsed.seoKeywords || input.seoKeywords || `${category}, ИИ Ревизор, ИИ Рапорт`)
    .replace(/\s+/g, ' ')
    .trim();
  const nextOgTitle = cleanSeoTitle(parsed.ogTitle, nextSeoTitle).slice(0, 120);
  const nextOgDesc = cleanSeoTitle(parsed.ogDescription, nextSeoDesc).slice(0, 220);
  const rawNextTags = String(parsed.tags || input.tags || nextSeoKeywords).trim();

  const keyTakeaways: string[] = Array.isArray(parsed.keyTakeaways)
    ? parsed.keyTakeaways.map((x: unknown) => String(x || '').trim()).filter(Boolean).slice(0, 6)
    : [];

  const faq: BlogFaqItem[] = Array.isArray(parsed.faq)
    ? parsed.faq
        .filter((x: any) => x && typeof x === 'object' && String(x.question || '').trim() && String(x.answer || '').trim())
        .map((x: any) => ({
          question: String(x.question).trim(),
          answer: String(x.answer).trim(),
        }))
        .slice(0, 8)
    : [];

  const finalContent = restoreMediaBlocksAndEnsureLinks(
    String(parsed.content),
    mediaBlocks,
    originalLinks,
    keyTakeaways,
    faq,
    originalHashtags
  );
  const mergedHashtags = extractBlogHashtags(finalContent, originalHashtags, rawNextTags);
  const nextTags = mergeTagsWithHashtags(rawNextTags, mergedHashtags);

  return {
    title: nextTitle,
    summary: nextSummary,
    content: finalContent,
    seoTitle: nextSeoTitle,
    seoDesc: nextSeoDesc,
    seoKeywords: nextSeoKeywords,
    ogTitle: nextOgTitle,
    ogDescription: nextOgDesc,
    category,
    tags: nextTags,
    keyTakeaways,
    faq,
    usedChatId,
  };
}

export async function rewriteBlogPostByIdAndSave(
  db: PgDbAdapter,
  postId: string
): Promise<{ success: boolean; post?: any; usedChatId?: string; error?: string }> {
  const existing = await db.get(`SELECT * FROM blog_posts WHERE id = ? OR slug = ? LIMIT 1`, [postId, postId]);
  if (!existing) {
    return { success: false, error: 'Статья не найдена' };
  }

  const rewritten = await rewriteRssArticleWithAi(db, {
    title: String(existing.title || ''),
    summary: String(existing.summary || existing.excerpt || ''),
    content: String(existing.content || ''),
    category: String(existing.category || 'ИИ в бизнесе'),
    tags: String(existing.tags || ''),
    seoTitle: String(existing.seoTitle || existing.seotitle || ''),
    seoDesc: String(existing.seoDesc || existing.seodesc || ''),
    seoKeywords: String(existing.seoKeywords || existing.seokeywords || ''),
    sourceUrl: String(existing.source_url || ''),
    telegramPostUrl: String(existing.telegram_post_url || ''),
  });

  const wordCount = rewritten.content.trim().split(/\s+/).filter(Boolean).length;
  const readTime = `${Math.max(3, Math.ceil(wordCount / 180))} мин`;
  const rawHash = computeRawContentHash({
    title: String(existing.title || ''),
    summary: String(existing.summary || existing.excerpt || ''),
    content: String(existing.content || ''),
  });

  await db.run(
    `UPDATE blog_posts SET
       title = ?,
       category = ?,
       tags = ?,
       "readTime" = ?,
       readtime = ?,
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
       ai_rewritten = TRUE,
       rewritten_at = CURRENT_TIMESTAMP,
       raw_content_hash = COALESCE(NULLIF(raw_content_hash, ''), ?),
       updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [
      rewritten.title,
      rewritten.category,
      rewritten.tags,
      readTime,
      readTime,
      rewritten.summary,
      rewritten.summary,
      rewritten.content,
      rewritten.seoTitle,
      rewritten.seoTitle,
      rewritten.seoDesc,
      rewritten.seoDesc,
      rewritten.seoKeywords,
      rewritten.seoKeywords,
      rewritten.ogTitle,
      rewritten.ogDescription,
      JSON.stringify(rewritten.faq),
      JSON.stringify(rewritten.keyTakeaways),
      rawHash,
      existing.id,
    ]
  );

  emitDbChange('blog_posts', 'update', String(existing.id));
  const updated = await db.get(`SELECT * FROM blog_posts WHERE id = ?`, [existing.id]);
  return { success: true, post: updated, usedChatId: rewritten.usedChatId };
}

let batchRewriteInFlight: Promise<{
  processed: number;
  succeeded: number;
  failed: number;
  errors: Array<{ id: string; error: string }>;
}> | null = null;

export async function rewritePendingRssPostsBatch(
  db: PgDbAdapter,
  limit = 5
): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
  errors: Array<{ id: string; error: string }>;
}> {
  if (batchRewriteInFlight) {
    return batchRewriteInFlight;
  }

  batchRewriteInFlight = (async () => {
    const safeLimit = Math.min(25, Math.max(1, Math.round(limit)));
    const pending = await db.all(
      `SELECT id, title FROM blog_posts
       WHERE external_id IS NOT NULL
         AND external_id <> ''
         AND COALESCE(ai_rewritten, FALSE) = FALSE
       ORDER BY COALESCE(published_at, created_at) DESC
       LIMIT ?`,
      [safeLimit]
    );

    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    const errors: Array<{ id: string; error: string }> = [];

    for (const row of pending || []) {
      processed++;
      try {
        const res = await rewriteBlogPostByIdAndSave(db, String(row.id));
        if (res.success) {
          succeeded++;
        } else {
          failed++;
          errors.push({ id: String(row.id), error: res.error || 'Unknown error' });
        }
      } catch (err: any) {
        failed++;
        errors.push({ id: String(row.id), error: err?.message || String(err) });
      }
    }

    return { processed, succeeded, failed, errors };
  })().finally(() => {
    batchRewriteInFlight = null;
  });

  return batchRewriteInFlight;
}
