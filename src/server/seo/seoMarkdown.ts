import { replaceSavDefaultImage } from '../blog/rssSchema';
import { normalizeProTalkFileUrl } from '../blog/filestoreMigration';

export function toAbsoluteUrl(urlOrPath: string | null | undefined, origin: string): string {
  const fallback = `https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKglyGHQMIl8GO04QAiFmJgkpPTkpNBwHWRxecSN9Yw0KMg0ZEyETAjceCgoBGFEKDR4QURx7Lj84bBYpNQQeLA8YFgdnGHEWMGMtN05yTm9kWVx2bl1SGBMkTzhDL1JEJjw_EgstGT0CNywaIC0xBGA3AAwZVgAuOy4GJH9dVHVpW19rZFYD.jpg`;
  if (!urlOrPath || typeof urlOrPath !== 'string') return fallback;
  const trimmed = normalizeProTalkFileUrl(replaceSavDefaultImage(urlOrPath.trim()));
  if (!trimmed) return fallback;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    if (trimmed.includes('unsplash.com')) return fallback;
    return trimmed;
  }
  if (trimmed.startsWith('data:')) return fallback;
  return `${origin}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function isSafeSeoUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return ['https:', 'http:', 'mailto:', 'tel:', 'tg:'].includes(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

export function isVideoSeoUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const clean = raw.trim().split('?')[0].split('#')[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v)$/.test(clean);
}

export function resolveSeoBlogCoverImage(post: any): string {
  const candidates = [post?.cover_image_url, post?.image, post?.cover_image];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim() && !c.includes('unsplash.com') && !isVideoSeoUrl(c)) {
      return normalizeProTalkFileUrl(replaceSavDefaultImage(c.trim()));
    }
  }
  return 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKglyGHQMIl8GO04QAiFmJgkpPTkpNBwHWRxecSN9Yw0KMg0ZEyETAjceCgoBGFEKDR4QURx7Lj84bBYpNQQeLA8YFgdnGHEWMGMtN05yTm9kWVx2bl1SGBMkTzhDL1JEJjw_EgstGT0CNywaIC0xBGA3AAwZVgAuOy4GJH9dVHVpW19rZFYD.jpg';
}

export function renderTgBlockToSemanticHtml(blockType: string, jsonText: string, origin: string): string {
  let data: any;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return '';
  }

  const renderVideoCard = (item: any) => {
    const normUrl = typeof item?.url === 'string' ? normalizeProTalkFileUrl(item.url) : '';
    const normPoster = typeof item?.posterUrl === 'string' ? normalizeProTalkFileUrl(item.posterUrl) : '';
    const normPostUrl = typeof item?.postUrl === 'string' ? normalizeProTalkFileUrl(item.postUrl) : '';
    const safeUrl = isSafeSeoUrl(normUrl) ? normUrl : '';
    const safePoster = isSafeSeoUrl(normPoster) ? normPoster : '';
    const safePostUrl = isSafeSeoUrl(normPostUrl) ? normPostUrl : '';
    if (!item?.tooLarge && safeUrl) {
      return `<div style="margin:18px 0;"><video src="${escapeHtml(safeUrl)}" controls playsinline preload="metadata" style="width:100%;max-height:520px;border-radius:12px;"></video></div>`;
    }
    const imgPart = item?.tooLarge && safePoster
      ? `<img src="${escapeHtml(toAbsoluteUrl(safePoster, origin))}" alt="Превью видео" style="max-width:100%;height:auto;border-radius:10px;margin-bottom:10px;" />`
      : '';
    const btnPart = safePostUrl
      ? `<a href="${escapeHtml(safePostUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 16px;background:#e7c768;color:#1a0f02;font-weight:bold;border-radius:8px;text-decoration:none;">Смотреть видео в Telegram</a>`
      : '';
    return `<div style="margin:18px 0;padding:14px;border:1px solid #d4af37;border-radius:12px;">${imgPart}<div>${btnPart}</div></div>`;
  };

  if (blockType === 'tg-video') {
    return renderVideoCard(data);
  }

  if (blockType === 'tg-gallery' && Array.isArray(data)) {
    const itemsHtml = data.map((entry: any) => {
      if (!entry || typeof entry !== 'object') return '';
      if (entry.type === 'video') return renderVideoCard(entry);
      const normEntryUrl = typeof entry.url === 'string' ? normalizeProTalkFileUrl(entry.url) : '';
      if (isSafeSeoUrl(normEntryUrl)) {
        const absImg = toAbsoluteUrl(normEntryUrl, origin);
        return `<figure style="margin:8px 0;"><img src="${escapeHtml(absImg)}" alt="${escapeHtml(entry.caption || 'Иллюстрация')}" style="max-width:100%;height:auto;border-radius:10px;" /></figure>`;
      }
      return '';
    }).join('');
    return `<div style="display:grid;gap:12px;margin:18px 0;">${itemsHtml}</div>`;
  }

  if (blockType === 'tg-buttons' && Array.isArray(data)) {
    const rowsHtml = data.map((row: any) => {
      if (!Array.isArray(row)) return '';
      const btns = row.map((b: any) => {
        const normBtnUrl = typeof b?.url === 'string' ? normalizeProTalkFileUrl(b.url) : '';
        if (!b?.text || !isSafeSeoUrl(normBtnUrl)) return '';
        return `<a href="${escapeHtml(normBtnUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:8px 14px;margin:4px;border:1px solid #d4af37;border-radius:8px;color:#1a0f02;font-weight:bold;text-decoration:none;">${escapeHtml(b.text)}</a>`;
      }).join('');
      return btns ? `<div style="margin:4px 0;">${btns}</div>` : '';
    }).join('');
    return rowsHtml ? `<div style="margin:18px 0;">${rowsHtml}</div>` : '';
  }

  if (blockType === 'tg-collapse' && data && typeof data === 'object' && typeof data.markdown === 'string') {
    const innerHtml = markdownToSemanticHtml(data.markdown, origin, []);
    const titlePart = data.summary ? `<summary style="font-weight:bold;cursor:pointer;">${escapeHtml(String(data.summary))}</summary>` : `<summary style="font-weight:bold;cursor:pointer;">Цитата</summary>`;
    const creditPart = data.credit ? `<footer style="margin-top:8px;font-size:13px;color:#555;">— ${escapeHtml(String(data.credit))}</footer>` : '';
    return `<details${data.isOpen ? ' open' : ''} style="margin:16px 0;padding:12px 16px;border:1px solid #d4af37;border-radius:10px;background:#faf6ec;">${titlePart}<div style="margin-top:8px;">${innerHtml}${creditPart}</div></details>`;
  }

  return '';
}

export function normalizeSeoMarkdownText(raw: string): string {
  if (!raw) return '';
  let text = normalizeProTalkFileUrl(replaceSavDefaultImage(raw));
  text = text.includes('\n') ? text : text.replace(/\\n/g, '\n');
  text = text.replace(/\r\n/g, '\n');

  const fences: string[] = [];
  const prefix = '__SEO_FENCE_';
  text = text.replace(/```[\s\S]*?```/g, (block) => {
    const token = `${prefix}${fences.length}__`;
    fences.push(block);
    return token;
  });

  text = text.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch || !isSafeSeoUrl(srcMatch[1])) return '';
    const altMatch = attrs.match(/\balt\s*=\s*["']([^"']*)["']/i);
    const alt = (altMatch?.[1] || 'Иллюстрация').replace(/[\[\]]/g, '');
    return `\n\n![${alt}](${srcMatch[1].trim()})\n\n`;
  });

  text = text.replace(/([^\n])(!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))/g, '$1\n\n$2');
  text = text.replace(/(!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))([^\n\r])/g, '$1\n\n$2');

  text = text.replace(new RegExp(`${prefix}(\\d+)__`, 'g'), (_m, idxStr) => fences[Number(idxStr)] || '');
  return text;
}

function preprocessSavRichBlocksForSeo(markdown: string, origin: string): { cleanMarkdown: string; placeholders: Map<string, string> } {
  const placeholders = new Map<string, string>();
  const normalized = normalizeSeoMarkdownText(markdown);
  let out = '';
  let idx = 0;
  let counter = 0;

  while (idx < normalized.length) {
    const fenceIdx = normalized.indexOf('```', idx);
    if (fenceIdx === -1) {
      out += normalized.slice(idx);
      break;
    }

    out += normalized.slice(idx, fenceIdx);
    const afterFence = normalized.slice(fenceIdx + 3);
    const tgMatch = afterFence.match(/^(tg-(?:video|gallery|buttons|collapse))\b/);
    if (!tgMatch) {
      const closeIdx = normalized.indexOf('```', fenceIdx + 3);
      if (closeIdx === -1) {
        out += normalized.slice(fenceIdx);
        break;
      }
      out += normalized.slice(fenceIdx, closeIdx + 3);
      idx = closeIdx + 3;
      continue;
    }

    const blockType = tgMatch[1];
    let cursor = fenceIdx + 3 + blockType.length;
    while (cursor < normalized.length && /\s/.test(normalized[cursor])) cursor++;

    const openChar = normalized[cursor];
    if (openChar === '{' || openChar === '[') {
      const closeChar = openChar === '{' ? '}' : ']';
      let depth = 0;
      let inStr = false;
      let escaped = false;
      let j = cursor;
      for (; j < normalized.length; j++) {
        const ch = normalized[j];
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

      if (depth === 0 && j < normalized.length) {
        const jsonStr = normalized.slice(cursor, j + 1);
        let nextCursor = j + 1;
        while (nextCursor < normalized.length && (normalized[nextCursor] === ' ' || normalized[nextCursor] === '\t' || normalized[nextCursor] === '\r' || normalized[nextCursor] === '\n')) {
          nextCursor++;
        }
        if (normalized.startsWith('```', nextCursor)) {
          nextCursor += 3;
        }
        const rendered = renderTgBlockToSemanticHtml(blockType, jsonStr, origin);
        const token = `__SAV_RICH_BLOCK_${counter++}__`;
        placeholders.set(token, rendered);
        out += `\n${token}\n`;
        idx = nextCursor;
        continue;
      }
    }

    out += '```';
    idx = fenceIdx + 3;
  }

  return { cleanMarkdown: out, placeholders };
}

export function markdownToSemanticHtml(markdown: string, origin: string, excludeImages: string[] = []): string {
  if (!markdown) return '';
  const normalizeUrl = (u: string) => u.trim().split('?')[0].toLowerCase();
  const excludedImages = new Set<string>(excludeImages.filter(Boolean).map(normalizeUrl));
  const { cleanMarkdown, placeholders } = preprocessSavRichBlocksForSeo(markdown, origin);
  const lines = cleanMarkdown.split('\n');
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  let i = 0;

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  const formatInline = (txt: string): string => {
    let s = escapeHtml(txt);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
    s = s.replace(/`(.+?)`/g, '<code style="white-space:pre-wrap;word-break:break-word;">$1</code>');
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, url) => {
      if (!isSafeSeoUrl(url)) return label;
      const safeUrl = url.startsWith('http') || url.startsWith('mailto:') || url.startsWith('tel:') || url.startsWith('tg:')
        ? url
        : `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
      return `<a href="${escapeHtml(safeUrl)}">${label}</a>`;
    });
    return s;
  };

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    if (!line) {
      closeLists();
      i++;
      continue;
    }

    if (placeholders.has(line)) {
      closeLists();
      out.push(placeholders.get(line) || '');
      i++;
      continue;
    }

    if (line.startsWith('```')) {
      closeLists();
      const firstLineCode = line.slice(3);
      if (firstLineCode.includes('```')) {
        const endFence = firstLineCode.lastIndexOf('```');
        const body = firstLineCode.slice(0, endFence);
        out.push(`<pre style="white-space:pre-wrap;word-break:break-word;background:#faf6ec;padding:12px;border-radius:10px;overflow-x:auto;"><code>${escapeHtml(body)}</code></pre>`);
        i++;
        continue;
      }
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        const current = lines[i];
        const closePos = current.indexOf('```');
        if (closePos !== -1) {
          const beforeClose = current.slice(0, closePos);
          if (beforeClose) codeLines.push(beforeClose);
          break;
        }
        codeLines.push(current);
        i++;
      }
      out.push(`<pre style="white-space:pre-wrap;word-break:break-word;background:#faf6ec;padding:12px;border-radius:10px;overflow-x:auto;"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      i++;
      continue;
    }

    const imgMatch = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch && isSafeSeoUrl(imgMatch[2])) {
      closeLists();
      const absImg = toAbsoluteUrl(imgMatch[2], origin);
      const normRaw = normalizeUrl(imgMatch[2]);
      const normAbs = normalizeUrl(absImg);
      if (!excludedImages.has(normRaw) && !excludedImages.has(normAbs)) {
        out.push(
          `<figure style="margin:24px 0;"><img src="${escapeHtml(absImg)}" alt="${escapeHtml(imgMatch[1] || 'Изображение статьи ИИ Ревизор и ИИ Рапорт')}" style="max-width:100%;height:auto;border-radius:12px;" />${
            imgMatch[1] ? `<figcaption style="font-size:13px;color:#555;margin-top:6px;">${escapeHtml(imgMatch[1])}</figcaption>` : ''
          }</figure>`
        );
      }
      i++;
      continue;
    }

    if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|') && lines[i + 1].includes('-')) {
      closeLists();
      const headers = line.split('|').slice(1, -1).map(c => formatInline(c.trim()));
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(lines[i].trim().split('|').slice(1, -1).map(c => formatInline(c.trim())));
        i++;
      }
      out.push(
        `<div style="overflow-x:auto;"><table border="1" cellpadding="8" cellspacing="0" style="width:100%;border-collapse:collapse;margin:18px 0;"><thead><tr>${headers
          .map(h => `<th style="text-align:left;background:#f5efe0;">${h}</th>`)
          .join('')}</tr></thead><tbody>${bodyRows
          .map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`
      );
      continue;
    }

    if (line === '---' || line === '***') {
      closeLists();
      out.push('<hr />');
    } else if (line.startsWith('# ')) {
      closeLists();
      out.push(`<h2>${formatInline(line.slice(2))}</h2>`);
    } else if (line.startsWith('## ')) {
      closeLists();
      out.push(`<h2>${formatInline(line.slice(3))}</h2>`);
    } else if (line.startsWith('### ')) {
      closeLists();
      out.push(`<h3>${formatInline(line.slice(4))}</h3>`);
    } else if (line.startsWith('#### ')) {
      closeLists();
      out.push(`<h4>${formatInline(line.slice(5))}</h4>`);
    } else if (line.startsWith('>')) {
      closeLists();
      const quoteLines = [formatInline(line.slice(1).trim())];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('>')) {
        i++;
        quoteLines.push(formatInline(lines[i].trim().slice(1).trim()));
      }
      out.push(`<blockquote style="border-left:4px solid #b38c1e;padding:10px 16px;margin:16px 0;background:#faf6ec;">${quoteLines.join('<br/>')}</blockquote>`);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${formatInline(line.slice(2))}</li>`);
    } else if (/^\d+\.\s/.test(line)) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${formatInline(line.replace(/^\d+\.\s/, ''))}</li>`);
    } else {
      closeLists();
      const paraLines = [formatInline(line)];
      while (
        i + 1 < lines.length &&
        lines[i + 1].trim() &&
        !placeholders.has(lines[i + 1].trim()) &&
        !/^(#{1,4}\s|>|- |\* |\d+\.\s|```|\||---|\*\*\*|!\[)/.test(lines[i + 1].trim())
      ) {
        i++;
        paraLines.push(formatInline(lines[i].trim()));
      }
      out.push(`<p>${paraLines.join('<br/>')}</p>`);
    }

    i++;
  }

  closeLists();
  return out.join('\n');
}
