export interface TgMediaItem {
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

export interface TgButtonItem {
  text: string;
  url: string;
  isTelegramFallback?: boolean;
}

export interface TgCollapseData {
  markdown: string;
  summary?: string;
  credit?: string;
  isOpen?: boolean;
}

export type SavSegment =
  | { kind: 'markdown'; text: string }
  | { kind: 'tg-video'; data: TgMediaItem }
  | { kind: 'tg-gallery'; data: TgMediaItem[] }
  | { kind: 'tg-buttons'; data: TgButtonItem[][] }
  | { kind: 'tg-collapse'; data: TgCollapseData };

const SAFE_URL_PROTOCOLS = new Set(['https:', 'http:', 'mailto:', 'tel:', 'tg:']);

export function isSafeBlogUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return SAFE_URL_PROTOCOLS.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

export function urlTransformForMarkdown(url: string): string {
  return isSafeBlogUrl(url) ? url.trim() : '';
}

export function isVideoMediaUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const clean = url.trim().split('?')[0].split('#')[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v)$/.test(clean);
}

export function parseButtonsMatrix(raw: unknown): TgButtonItem[][] {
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
  const rows: TgButtonItem[][] = [];
  for (const row of parsed) {
    if (!Array.isArray(row)) continue;
    const cleanRow: TgButtonItem[] = [];
    for (const btn of row) {
      if (!btn || typeof btn !== 'object') continue;
      const b = btn as Record<string, unknown>;
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      const url = isSafeBlogUrl(b.url) ? b.url.trim() : '';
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

function sanitizeMediaItem(raw: unknown): TgMediaItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type === 'video' ? 'video' : 'photo';
  const tooLarge = Boolean(obj.tooLarge);
  const url = isSafeBlogUrl(obj.url) ? obj.url.trim() : undefined;
  const posterUrl = isSafeBlogUrl(obj.posterUrl) ? obj.posterUrl.trim() : undefined;
  const postUrl = isSafeBlogUrl(obj.postUrl) ? obj.postUrl.trim() : undefined;

  if (type === 'photo' && !url) return null;
  if (type === 'video' && !tooLarge && !url && !postUrl) return null;

  return {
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
  };
}

/**
 * Ensures CommonMark parses fenced code blocks cleanly even when closing ``` is attached to the last line
 * (e.g. ```Prompt\nhello``` or concatenated ```code```next) without leaving the block open.
 */
function normalizeMarkdownFences(md: string): string {
  const lines = md.split('\n');
  const out: string[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!inFence) {
      if (trimmed.startsWith('```')) {
        const rest = trimmed.slice(3);
        const inlineClose = rest.indexOf('```');
        if (inlineClose !== -1) {
          // Single-line ```body``` -> convert to proper multiline fence
          const inner = rest.slice(0, inlineClose);
          out.push('```');
          if (inner) out.push(inner);
          out.push('```');
          const trailing = rest.slice(inlineClose + 3).trim();
          if (trailing) out.push(trailing);
        } else {
          inFence = true;
          out.push(line);
        }
      } else {
        out.push(line);
      }
    } else {
      const closePos = line.indexOf('```');
      if (closePos !== -1) {
        const before = line.slice(0, closePos);
        const after = line.slice(closePos + 3).trim();
        if (before) out.push(before);
        out.push('```');
        inFence = false;
        if (after) out.push(after);
      } else {
        out.push(line);
      }
    }
  }

  return out.join('\n');
}

/**
 * Normalizes legacy and SAV RSS Markdown into a unified CommonMark-compatible structure:
 * - Restores escaped newlines when string has no real line breaks
 * - Separates inline concatenated markdown images from adjacent text onto clean paragraphs
 * - Converts standalone HTML <img> / <video> tags outside code fences into Markdown / tg-video blocks
 */
export function normalizeBlogMarkdown(rawContent: string): string {
  if (!rawContent) return '';
  let text = rawContent.includes('\n') ? rawContent : rawContent.replace(/\\n/g, '\n');
  text = text.replace(/\r\n/g, '\n');

  // Protect fenced code blocks before inline image spacing / HTML tag conversion
  const codeFences: string[] = [];
  const placeholderPrefix = '__SAV_CODE_FENCE_PRESERVE_';
  text = text.replace(/```[\s\S]*?```/g, (block) => {
    const token = `${placeholderPrefix}${codeFences.length}__`;
    codeFences.push(block);
    return token;
  });

  // Convert raw <img ...> tags (from legacy HTML or fallback feeds) to Markdown ![alt](src)
  text = text.replace(/<img\b([^>]*)>/gi, (_full, attrs: string) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch || !isSafeBlogUrl(srcMatch[1])) return '';
    const altMatch = attrs.match(/\balt\s*=\s*["']([^"']*)["']/i);
    const alt = (altMatch?.[1] || 'Иллюстрация статьи').replace(/[\[\]]/g, '');
    return `\n\n![${alt}](${srcMatch[1].trim()})\n\n`;
  });

  // Convert raw <video ...> tags outside code blocks to tg-video fence
  text = text.replace(/<video\b([^>]*)>(?:[\s\S]*?<\/video>)?/gi, (_full, attrs: string) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch || !isSafeBlogUrl(srcMatch[1])) return '';
    const payload = JSON.stringify({ type: 'video', tooLarge: false, url: srcMatch[1].trim() });
    return `\n\n\`\`\`tg-video\n${payload}\n\`\`\`\n\n`;
  });

  // Ensure concatenated `![alt](url)Text` or `Text![alt](url)` has paragraph spacing
  text = text.replace(/([^\n])(!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))/g, '$1\n\n$2');
  text = text.replace(/(!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))([^\n\r])/g, '$1\n\n$2');

  // Restore code fences
  text = text.replace(new RegExp(`${placeholderPrefix}(\\d+)__`, 'g'), (_m, idxStr) => {
    return codeFences[Number(idxStr)] || '';
  });

  return text;
}

/**
 * Parses SAV AI Markdown containing both standard multiline and compact inline/concatenated
 * ```tg-video...```, ```tg-gallery[...]```, ```tg-buttons[[...]]```, ```tg-collapse{...}``` blocks.
 */
export function parseSavRichSegments(rawContent: string): SavSegment[] {
  if (!rawContent) return [];
  const source = normalizeBlogMarkdown(rawContent);
  const segments: SavSegment[] = [];
  let cursor = 0;

  const pushMarkdown = (slice: string) => {
    const cleaned = normalizeMarkdownFences(slice);
    if (cleaned.trim()) {
      segments.push({ kind: 'markdown', text: cleaned });
    }
  };

  while (cursor < source.length) {
    const fenceIdx = source.indexOf('```', cursor);
    if (fenceIdx === -1) {
      pushMarkdown(source.slice(cursor));
      break;
    }

    const afterFence = source.slice(fenceIdx + 3);
    const tgMatch = afterFence.match(/^(tg-(?:video|gallery|buttons|collapse))\b/);
    if (!tgMatch) {
      // Advance past regular code block so we don't accidentally match tg- inside literal code
      const endFence = source.indexOf('```', fenceIdx + 3);
      if (endFence === -1) {
        pushMarkdown(source.slice(cursor));
        break;
      }
      pushMarkdown(source.slice(cursor, endFence + 3));
      cursor = endFence + 3;
      continue;
    }

    if (fenceIdx > cursor) {
      pushMarkdown(source.slice(cursor, fenceIdx));
    }

    const blockType = tgMatch[1] as 'tg-video' | 'tg-gallery' | 'tg-buttons' | 'tg-collapse';
    let jsonStart = fenceIdx + 3 + blockType.length;
    while (jsonStart < source.length && /\s/.test(source[jsonStart])) {
      jsonStart++;
    }

    const openChar = source[jsonStart];
    if (openChar !== '{' && openChar !== '[') {
      // Fallback: treat literally if malformed
      pushMarkdown(source.slice(fenceIdx, jsonStart));
      cursor = jsonStart;
      continue;
    }

    const closeChar = openChar === '{' ? '}' : ']';
    let depth = 0;
    let inStr = false;
    let escaped = false;
    let j = jsonStart;

    for (; j < source.length; j++) {
      const ch = source[j];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === openChar) depth++;
        else if (ch === closeChar) {
          depth--;
          if (depth === 0) break;
        }
      }
    }

    if (depth !== 0 || j >= source.length) {
      pushMarkdown(source.slice(fenceIdx));
      break;
    }

    const jsonText = source.slice(jsonStart, j + 1);
    let nextCursor = j + 1;
    while (nextCursor < source.length && /[ \t\r\n]/.test(source[nextCursor])) {
      nextCursor++;
    }
    if (source.startsWith('```', nextCursor)) {
      nextCursor += 3;
    }

    let parsedOk = false;
    try {
      const parsed = JSON.parse(jsonText);
      if (blockType === 'tg-video') {
        const item = sanitizeMediaItem({ type: 'video', ...(parsed as Record<string, unknown>) });
        if (item) {
          segments.push({ kind: 'tg-video', data: item });
          parsedOk = true;
        }
      } else if (blockType === 'tg-gallery' && Array.isArray(parsed)) {
        const items = parsed.map(sanitizeMediaItem).filter((x): x is TgMediaItem => x !== null);
        if (items.length > 0) {
          segments.push({ kind: 'tg-gallery', data: items });
          parsedOk = true;
        }
      } else if (blockType === 'tg-buttons') {
        const matrix = parseButtonsMatrix(parsed);
        if (matrix.length > 0) {
          segments.push({ kind: 'tg-buttons', data: matrix });
          parsedOk = true;
        }
      } else if (blockType === 'tg-collapse' && parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const rawMd = typeof obj.markdown === 'string' ? obj.markdown : '';
        const markdown = rawMd.includes('\n') ? rawMd : rawMd.replace(/\\n/g, '\n');
        if (markdown.trim()) {
          segments.push({
            kind: 'tg-collapse',
            data: {
              markdown,
              summary: typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : undefined,
              credit: typeof obj.credit === 'string' && obj.credit.trim() ? obj.credit.trim() : undefined,
              isOpen: Boolean(obj.isOpen),
            },
          });
          parsedOk = true;
        }
      }
    } catch {
      parsedOk = false;
    }

    if (!parsedOk) {
      pushMarkdown(source.slice(fenceIdx, nextCursor));
    }

    cursor = nextCursor;
  }

  return segments;
}
