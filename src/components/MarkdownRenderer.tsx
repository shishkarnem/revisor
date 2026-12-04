import React from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import { CopyableBlogImage, buildBlogImageProxyUrl } from './blog/CopyableBlogImage';
import {
  isSafeBlogUrl,
  parseSavRichSegments,
  urlTransformForMarkdown,
} from './blog/rich/savRichTypes';
import { TgGalleryBlock, TgVideoBlock } from './blog/rich/TgMediaBlocks';
import { TgButtonsBlock, TgCollapseBlock } from './blog/rich/TgInteractiveBlocks';

interface MarkdownRendererProps {
  content: string;
  theme?: 'dark' | 'light';
  isLightTheme?: boolean;
  isLightProp?: boolean;
  excludeImages?: string[];
  enableImageCopy?: boolean;
}

export default function MarkdownRenderer({
  content,
  theme,
  isLightTheme,
  isLightProp,
  excludeImages = [],
  enableImageCopy = true,
}: MarkdownRendererProps) {
  if (!content) return null;

  const isLight =
    isLightProp ??
    isLightTheme ??
    (theme ? theme === 'light' : false);

  const normalizeImgUrl = (url: string) => url.trim().split('?')[0].split('#')[0].toLowerCase();
  const excludedImages = new Set<string>(excludeImages.filter(Boolean).map(normalizeImgUrl));

  const renderMarkdownText = (markdownText: string, keyPrefix: string) => {
    const components: Components = {
      h1: ({ children }) => (
        <h1
          className={`text-xl sm:text-2xl font-bold font-sans mt-6 mb-3 tracking-tight border-b pb-2 ${
            isLight
              ? 'text-amber-950 border-amber-900/15'
              : 'text-[#F4EE8E] border-amber-400/20'
          }`}
        >
          {children}
        </h1>
      ),
      h2: ({ children }) => (
        <h2
          className={`text-lg sm:text-xl font-bold font-sans mt-6 mb-2.5 tracking-tight border-b pb-1.5 ${
            isLight
              ? 'text-amber-900 border-amber-900/10'
              : 'text-[#E7C768] border-amber-400/15'
          }`}
        >
          {children}
        </h2>
      ),
      h3: ({ children }) => (
        <h3
          className={`text-base sm:text-lg font-bold font-sans mt-5 mb-2 ${
            isLight ? 'text-amber-950' : 'text-amber-200'
          }`}
        >
          {children}
        </h3>
      ),
      h4: ({ children }) => (
        <h4
          className={`text-sm sm:text-base font-bold font-sans mt-4 mb-1.5 ${
            isLight ? 'text-amber-900' : 'text-[#F4EE8E]'
          }`}
        >
          {children}
        </h4>
      ),
      p: ({ node, children }) => {
        const hasImageChild = Boolean(
          node &&
          Array.isArray((node as any).children) &&
          (node as any).children.some(
            (child: any) => child?.type === 'element' && child?.tagName === 'img'
          )
        );
        if (hasImageChild) {
          return (
            <div
              className={`leading-relaxed mb-3 text-sm sm:text-base font-sans break-words ${
                isLight ? 'text-stone-900' : 'text-stone-200'
              }`}
            >
              {children}
            </div>
          );
        }
        return (
          <p
            className={`leading-relaxed mb-3 text-sm sm:text-base font-sans break-words ${
              isLight ? 'text-stone-900' : 'text-stone-200'
            }`}
          >
            {children}
          </p>
        );
      },
      strong: ({ children }) => (
        <strong className={`font-extrabold ${isLight ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
          {children}
        </strong>
      ),
      em: ({ children }) => (
        <em className={`italic ${isLight ? 'text-stone-800' : 'text-amber-100'}`}>
          {children}
        </em>
      ),
      del: ({ children }) => (
        <del className={`line-through opacity-75 ${isLight ? 'text-stone-700' : 'text-amber-100/75'}`}>
          {children}
        </del>
      ),
      blockquote: ({ children }) => (
        <blockquote
          className={`border-l-4 pl-4 italic my-4 py-3 pr-4 rounded-r-xl font-sans text-sm sm:text-base ${
            isLight
              ? 'border-amber-700 bg-amber-50/80 text-stone-900'
              : 'border-[#E7C768] bg-amber-400/10 text-stone-100'
          }`}
        >
          {children}
        </blockquote>
      ),
      ul: ({ className, children }) => (
        <ul
          className={`my-3.5 pl-5 space-y-1.5 text-sm sm:text-base list-disc marker:text-[#E7C768] ${
            isLight ? 'text-stone-900 marker:text-amber-800' : 'text-stone-200'
          } ${className || ''}`}
        >
          {children}
        </ul>
      ),
      ol: ({ children }) => (
        <ol
          className={`my-3.5 pl-6 space-y-1.5 text-sm sm:text-base list-decimal marker:font-bold ${
            isLight ? 'text-stone-900 marker:text-amber-800' : 'text-stone-200 marker:text-[#E7C768]'
          }`}
        >
          {children}
        </ol>
      ),
      li: ({ className, children }) => (
        <li className={`leading-relaxed break-words ${className || ''}`}>{children}</li>
      ),
      input: ({ type, checked, ...rest }) => {
        if (type === 'checkbox') {
          return (
            <input
              type="checkbox"
              checked={Boolean(checked)}
              readOnly
              className="mt-1 w-4 h-4 rounded border-amber-500 accent-amber-600 cursor-default shrink-0"
            />
          );
        }
        return <input type={type} {...rest} />;
      },
      hr: () => (
        <hr className={`my-6 border-t ${isLight ? 'border-amber-900/20' : 'border-amber-400/25'}`} />
      ),
      a: ({ href, children }) => {
        if (!href || !isSafeBlogUrl(href)) {
          return <span>{children}</span>;
        }
        const isInternal = href.startsWith('/') || href.startsWith('#');
        return (
          <a
            href={href}
            target={isInternal ? undefined : '_blank'}
            rel={isInternal ? undefined : 'noopener noreferrer'}
            className={`underline font-semibold break-words transition-colors ${
              isLight ? 'text-amber-900 hover:text-amber-700' : 'text-[#F4EE8E] hover:text-amber-200'
            }`}
          >
            {children}
          </a>
        );
      },
      pre: ({ children }) => (
        <pre
          className={`p-4 rounded-xl border font-mono text-sm overflow-x-auto my-4 whitespace-pre-wrap break-words ${
            isLight
              ? 'bg-amber-50/90 border-amber-900/20 text-stone-900'
              : 'bg-[#140A01]/90 border-amber-400/30 text-amber-200'
          }`}
        >
          {children}
        </pre>
      ),
      code: ({ className, children }) => {
        const isBlock = Boolean(className && className.includes('language-')) || String(children).includes('\n');
        if (isBlock) {
          return <code className="font-mono text-sm whitespace-pre-wrap break-words">{children}</code>;
        }
        return (
          <code
            className={`px-1.5 py-0.5 rounded font-mono text-sm border whitespace-pre-wrap break-words ${
              isLight
                ? 'bg-amber-100 text-amber-950 border-amber-300'
                : 'bg-[#1A0F02] text-amber-200 border-amber-400/25'
            }`}
          >
            {children}
          </code>
        );
      },
      table: ({ children }) => (
        <div
          className={`my-6 overflow-x-auto rounded-2xl border shadow-lg ${
            isLight ? 'border-amber-900/25 bg-[#FFFBF5]' : 'border-amber-400/30 bg-[#140A01]/80'
          }`}
        >
          <table className="w-full text-left border-collapse text-sm">{children}</table>
        </div>
      ),
      thead: ({ children }) => (
        <thead
          className={
            isLight
              ? 'bg-amber-100/90 text-amber-950 border-b border-amber-900/20'
              : 'bg-amber-400/15 text-[#F4EE8E] border-b border-amber-400/30'
          }
        >
          {children}
        </thead>
      ),
      tbody: ({ children }) => (
        <tbody className={`divide-y ${isLight ? 'divide-amber-900/10 text-stone-900' : 'divide-amber-400/15 text-stone-200'}`}>
          {children}
        </tbody>
      ),
      tr: ({ children }) => (
        <tr className={isLight ? 'hover:bg-amber-50/70' : 'hover:bg-amber-400/5'}>{children}</tr>
      ),
      th: ({ children }) => (
        <th className="px-4 py-3 font-extrabold whitespace-nowrap sm:whitespace-normal">{children}</th>
      ),
      td: ({ children }) => (
        <td className="px-4 py-3 align-top leading-relaxed">{children}</td>
      ),
      img: ({ src, alt }) => {
        if (!src || !isSafeBlogUrl(src)) return null;
        const normUrl = normalizeImgUrl(src);
        if (excludedImages.has(normUrl)) {
          return null;
        }

        if (enableImageCopy) {
          return (
            <CopyableBlogImage
              src={src}
              alt={alt || 'Иллюстрация статьи'}
              caption={alt || undefined}
              isLight={isLight}
              variant="inline"
            />
          );
        }

        return (
          <span
            className={`block my-4 rounded-2xl overflow-hidden border shadow-lg ${
              isLight ? 'border-amber-900/20 bg-amber-50/50' : 'border-amber-400/30 bg-[#1A0F02]'
            }`}
          >
            <img
              src={src}
              alt={alt || 'Иллюстрация статьи'}
              loading="lazy"
              onError={(e) => {
                const img = e.currentTarget;
                if (img.dataset.proxyRetried !== '1' && (src.startsWith('http://') || src.startsWith('https://'))) {
                  img.dataset.proxyRetried = '1';
                  img.src = buildBlogImageProxyUrl(src);
                }
              }}
              className="w-full h-auto max-h-[460px] object-cover"
              referrerPolicy="no-referrer"
            />
            {alt && (
              <span className={`block text-center text-sm py-2 px-3 italic ${isLight ? 'text-stone-700' : 'text-amber-200/80'}`}>
                {alt}
              </span>
            )}
          </span>
        );
      },
    };

    return (
      <div key={keyPrefix} className="sav-markdown-body min-w-0">
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkBreaks]}
          urlTransform={urlTransformForMarkdown}
          components={components}
        >
          {markdownText}
        </ReactMarkdown>
      </div>
    );
  };

  const segments = parseSavRichSegments(content);

  return (
    <div
      className={`space-y-4 leading-relaxed font-sans min-w-0 ${isLight ? 'text-stone-900' : 'text-stone-200'}`}
      id="markdown-rendered-body"
    >
      {segments.map((seg, idx) => {
        if (seg.kind === 'markdown') {
          return renderMarkdownText(seg.text, `md-${idx}`);
        }
        if (seg.kind === 'tg-video') {
          return <TgVideoBlock key={`tg-vid-${idx}`} item={seg.data} isLight={isLight} />;
        }
        if (seg.kind === 'tg-gallery') {
          return <TgGalleryBlock key={`tg-gal-${idx}`} items={seg.data} isLight={isLight} />;
        }
        if (seg.kind === 'tg-buttons') {
          return <TgButtonsBlock key={`tg-btn-${idx}`} buttons={seg.data} isLight={isLight} />;
        }
        if (seg.kind === 'tg-collapse') {
          return (
            <TgCollapseBlock
              key={`tg-col-${idx}`}
              data={seg.data}
              isLight={isLight}
              renderMarkdown={(innerMd) => renderMarkdownText(innerMd, `tg-col-${idx}-inner`)}
            />
          );
        }
        return null;
      })}
    </div>
  );
}
