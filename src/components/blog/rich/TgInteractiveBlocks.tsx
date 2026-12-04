import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Quote } from 'lucide-react';
import { isSafeBlogUrl, parseButtonsMatrix, type TgButtonItem, type TgCollapseData } from './savRichTypes';

interface TgButtonsBlockProps {
  buttons: TgButtonItem[][] | string;
  isLight?: boolean;
}

export const TgButtonsBlock: React.FC<TgButtonsBlockProps> = ({ buttons, isLight = false }) => {
  const rows = Array.isArray(buttons) ? buttons : parseButtonsMatrix(buttons);
  if (!rows || rows.length === 0) return null;

  return (
    <div className="my-5 space-y-2.5" data-sav-buttons="true">
      {rows.map((row, rIdx) => (
        <div key={`tg-btn-row-${rIdx}`} className="flex flex-wrap gap-2.5">
          {row.map((btn, bIdx) => {
            if (!isSafeBlogUrl(btn.url)) return null;
            return (
              <a
                key={`tg-btn-${rIdx}-${bIdx}`}
                href={btn.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-bold transition-all no-underline text-center ${
                  isLight
                    ? 'bg-[#FAF6EC]/85 border-amber-900/30 text-amber-950 hover:bg-gradient-to-r hover:from-[#E7C768] hover:to-[#D4AF37]'
                    : 'bg-[#1A0F02]/70 border-[#E7C768]/45 text-[#F4EE8E] hover:border-[#F4EE8E] hover:bg-[#E7C768]/15 shadow-[0_0_18px_rgba(244,238,142,0.12)]'
                }`}
              >
                <span className="break-words">{btn.text}</span>
                <ExternalLink size={14} className="shrink-0 opacity-80" />
              </a>
            );
          })}
        </div>
      ))}
    </div>
  );
};

interface TgCollapseBlockProps {
  data: TgCollapseData;
  isLight?: boolean;
  renderMarkdown: (md: string) => React.ReactNode;
}

export const TgCollapseBlock: React.FC<TgCollapseBlockProps> = ({
  data,
  isLight = false,
  renderMarkdown,
}) => {
  const hasSummary = Boolean(data.summary && data.summary.trim());
  const [expanded, setExpanded] = useState<boolean>(hasSummary ? Boolean(data.isOpen) : false);

  if (hasSummary) {
    return (
      <div
        data-sav-collapse="accordion"
        className={`my-4 rounded-2xl border overflow-hidden transition-all ${
          isLight
            ? 'border-amber-900/25 bg-[#FAF6EC]/75 text-amber-950'
            : 'border-[#E7C768]/40 bg-[#1A0F02]/65 text-white shadow-[0_0_20px_rgba(244,238,142,0.1)]'
        }`}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className={`w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left text-sm font-extrabold cursor-pointer transition-colors ${
            isLight
              ? 'hover:bg-amber-900/5 text-amber-950'
              : 'hover:bg-[#E7C768]/10 text-[#F4EE8E]'
          }`}
        >
          <span className="leading-snug">{data.summary}</span>
          {expanded ? <ChevronUp size={18} className="shrink-0" /> : <ChevronDown size={18} className="shrink-0" />}
        </button>

        {expanded && (
          <div
            className={`px-4 sm:px-5 pb-4 pt-2 border-t text-sm leading-relaxed ${
              isLight ? 'border-amber-900/15' : 'border-[#E7C768]/25'
            }`}
          >
            {renderMarkdown(data.markdown)}
            {data.credit && (
              <p className={`mt-2 text-sm italic ${isLight ? 'text-amber-900/80' : 'text-[#E7C768]/85'}`}>
                — {data.credit}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <blockquote
      data-sav-collapse="quote"
      className={`my-4 rounded-2xl border-l-4 border border-l-[#E7C768] p-4 sm:p-5 relative ${
        isLight
          ? 'border-amber-900/25 border-l-amber-700 bg-[#FAF6EC]/80 text-amber-950'
          : 'border-[#E7C768]/35 border-l-[#F4EE8E] bg-[#1A0F02]/65 text-amber-50'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <Quote size={16} className={`mt-1 shrink-0 ${isLight ? 'text-amber-800' : 'text-[#E7C768]'}`} />
        <div className="min-w-0 flex-1">
          <div className={`relative overflow-hidden transition-all ${expanded ? 'max-h-none' : 'max-h-[140px]'}`}>
            <div className="text-sm leading-relaxed">{renderMarkdown(data.markdown)}</div>
            {!expanded && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t ${
                  isLight ? 'from-[#FAF6EC] to-transparent' : 'from-[#140A01] to-transparent'
                }`}
              />
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm font-bold cursor-pointer transition-colors ${
                isLight
                  ? 'border-amber-900/25 bg-[#FFFBF5] text-amber-950 hover:bg-amber-100'
                  : 'border-[#E7C768]/40 bg-[#140A01]/80 text-[#F4EE8E] hover:border-[#F4EE8E]'
              }`}
            >
              {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              <span>{expanded ? 'Свернуть цитату' : 'Развернуть цитату'}</span>
            </button>

            {data.credit && (
              <span className={`text-sm italic ${isLight ? 'text-amber-900/80' : 'text-[#E7C768]/85'}`}>
                — {data.credit}
              </span>
            )}
          </div>
        </div>
      </div>
    </blockquote>
  );
};
