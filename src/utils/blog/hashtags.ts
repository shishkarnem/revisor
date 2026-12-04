const HASH_WORD_REGEX =
  /(^|[\s(>«"'*,[_])#([a-zA-Zа-яА-ЯёЁ0-9][a-zA-Zа-яА-ЯёЁ0-9_-]{1,39}|3d)(?=$|[\s.,!?;:)>»"'*\]\/—–-])/gu;

const PURE_DIGITS_REGEX = /^#\d+$/;
const CSS_HEX_COLOR_REGEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8}|fff|000|ccc|ddd|eee|aaa|bbb)$/i;
const SHORT_DIGITS_HEX_REGEX = /^#(?=.*\d)[0-9a-f]{3,4}$/i;

function stripNonHashtagContexts(raw: string): string {
  return String(raw || '')
    // Fenced code & telegram rich blocks (e.g. ```tg-video...``` or ```css...```)
    .replace(/```[\s\S]*?```/g, ' ')
    // Inline code snippets
    .replace(/`[^`]*`/g, ' ')
    // Markdown images ![alt](url)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    // Markdown links [text](url#anchor)
    .replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
    // Plain URLs https://...#fragment
    .replace(/https?:\/\/\S+/gi, ' ')
    // Markdown headings (# Title, ## Section, ### Item) — never confuse with #hashtag
    .replace(/^\s*#{1,6}(?:\s+.*)?$/gm, ' ');
}

export function normalizeBlogHashtagQuery(raw?: string | null): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned || cleaned === 'Все') return '';
  const withoutHash = cleaned.replace(/^#+/, '').trim().toLowerCase();
  if (!withoutHash || PURE_DIGITS_REGEX.test(`#${withoutHash}`)) return '';
  return `#${withoutHash}`;
}

export function extractBlogHashtags(
  ...inputs: Array<string | string[] | null | undefined>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of inputs) {
    if (!item) continue;
    let text = '';
    if (Array.isArray(item)) {
      text = item.join(' ');
    } else {
      const trimmed = String(item).trim();
      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        try {
          const parsed = JSON.parse(trimmed);
          text = Array.isArray(parsed) ? parsed.join(' ') : trimmed;
        } catch {
          text = trimmed;
        }
      } else {
        text = trimmed;
      }
    }

    const cleaned = stripNonHashtagContexts(text);
    HASH_WORD_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = HASH_WORD_REGEX.exec(cleaned)) !== null) {
      const body = String(match[2] || '').replace(/^[_-]+|[_-]+$/g, '');
      if (!body || body.length < 2) continue;
      const tag = `#${body.toLowerCase()}`;
      if (PURE_DIGITS_REGEX.test(tag)) continue;
      if (CSS_HEX_COLOR_REGEX.test(tag)) continue;
      if (SHORT_DIGITS_HEX_REGEX.test(tag)) continue;
      if (seen.has(tag)) continue;
      seen.add(tag);
      result.push(tag);
    }
  }

  return result;
}

export function mergeTagsWithHashtags(
  existingTags: string | null | undefined,
  hashtags: string[]
): string {
  const raw = String(existingTags || '').trim();
  let tokens: string[] = [];

  if (raw.startsWith('[') && raw.endsWith(']')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        tokens = parsed.map((x) => String(x || '').trim()).filter(Boolean);
      }
    } catch {
      tokens = [];
    }
  }

  if (tokens.length === 0 && raw) {
    tokens = raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }

  const seenLower = new Set(tokens.map((t) => t.toLowerCase()));
  for (const h of hashtags) {
    const normalized = normalizeBlogHashtagQuery(h);
    if (!normalized) continue;
    if (!seenLower.has(normalized)) {
      seenLower.add(normalized);
      tokens.push(normalized);
    }
  }

  return tokens.join(', ');
}
