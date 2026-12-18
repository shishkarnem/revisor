import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, Info, X, ArrowRight } from 'lucide-react';
import { IconActionInfoPayload } from './IconActionButton';

interface IconInfoModalProps {
  info: IconActionInfoPayload | null;
  isLightTheme: boolean;
  onClose: () => void;
}

/**
 * Transparent Info Modal triggered by long-press or right-click on any icon button.
 * Obeys strict theme rules (transparent glass, no dark blocks in light theme,
 * no blue/green hues, min text 14px, zero capslock).
 */
export const IconInfoModal: React.FC<IconInfoModalProps> = ({
  info,
  isLightTheme,
  onClose,
}) => {
  if (!info || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center p-4 backdrop-blur-md bg-transparent animate-fade-in"
      onClick={onClose}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-3xl border p-5 sm:p-6 space-y-4 backdrop-blur-xl transition-all ${
          isLightTheme
            ? 'bg-[#FFFBF5]/85 border-amber-900/45 text-amber-950 shadow-[0_12px_36px_rgba(140,95,20,0.2)]'
            : 'bg-[#1A0F02]/75 border-[#E7C768]/60 text-white shadow-[0_0_32px_rgba(244,238,142,0.28)]'
        }`}
      >
        <div
          className={`flex items-start justify-between gap-3 pb-3 border-b ${
            isLightTheme ? 'border-amber-900/20' : 'border-amber-400/25'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`p-2 rounded-xl border shrink-0 ${
                isLightTheme
                  ? 'bg-amber-200/70 border-amber-900/35 text-amber-950'
                  : 'bg-amber-400/15 border-[#E7C768]/50 text-[#F4EE8E]'
              }`}
            >
              <Info size={18} />
            </div>
            <h3
              className={`text-base font-bold leading-snug break-words ${
                isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'
              }`}
            >
              {info.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть подсказку"
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-all cursor-pointer shrink-0 ${
              isLightTheme
                ? 'border-amber-900/30 text-amber-950 hover:bg-amber-200/50'
                : 'border-amber-400/35 text-[#F4EE8E] hover:bg-amber-400/15'
            }`}
          >
            <X size={18} />
          </button>
        </div>

        <p
          className={`text-[14px] leading-relaxed break-words ${
            isLightTheme ? 'text-amber-950' : 'text-amber-50'
          }`}
        >
          {info.description}
        </p>

        {Array.isArray(info.stats) && info.stats.length > 0 && (
          <div
            className={`p-3 rounded-2xl border space-y-2 ${
              isLightTheme
                ? 'bg-[#FAF6EC]/80 border-amber-900/25 text-amber-950'
                : 'bg-[#140A01]/55 border-amber-400/30 text-amber-100'
            }`}
          >
            {info.stats.map((row, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3 text-[14px]">
                <span className={isLightTheme ? 'text-amber-900' : 'text-amber-200/85'}>
                  {row.label}
                </span>
                <span
                  className={`font-bold ${
                    isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'
                  }`}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        )}

        <div
          className={`flex items-center gap-2 text-[14px] ${
            isLightTheme ? 'text-amber-900' : 'text-amber-200/85'
          }`}
        >
          <HelpCircle size={16} className="shrink-0" />
          <span>Удерживайте любую иконку или нажмите правой кнопкой мыши для справки</span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[44px] px-4 py-2 rounded-xl border text-[14px] font-semibold transition-all cursor-pointer ${
              isLightTheme
                ? 'border-amber-900/35 text-amber-950 hover:bg-amber-200/40'
                : 'border-amber-400/40 text-[#F4EE8E] hover:bg-amber-400/15'
            }`}
          >
            Закрыть
          </button>

          {info.onQuickAction && (
            <button
              type="button"
              onClick={() => {
                const fn = info.onQuickAction;
                onClose();
                fn?.();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] border border-amber-900/30 text-amber-950 text-[14px] font-bold transition-all cursor-pointer flex items-center gap-1.5 hover:brightness-110 active:scale-95"
            >
              <span>{info.actionLabel || 'Открыть'}</span>
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

const HINT_SEEN_KEY = 'cabinet_icon_longpress_hint_seen_v1';

/**
 * Shows a non-intrusive one-time-per-session hint about long-press / right-click on icons.
 */
export const LongPressHintBanner: React.FC<{ isLightTheme: boolean }> = ({ isLightTheme }) => {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(HINT_SEEN_KEY) !== '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      setVisible(false);
      try {
        sessionStorage.setItem(HINT_SEEN_KEY, '1');
      } catch {}
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      onClick={() => {
        setVisible(false);
        try {
          sessionStorage.setItem(HINT_SEEN_KEY, '1');
        } catch {}
      }}
      className={`mx-auto max-w-md px-3 py-1.5 rounded-2xl border backdrop-blur-md text-[14px] leading-snug flex items-center justify-between gap-2 cursor-pointer transition-all ${
        isLightTheme
          ? 'bg-[#FFFBF5]/85 border-amber-900/35 text-amber-950 shadow-sm'
          : 'bg-[#1A0F02]/70 border-[#E7C768]/45 text-[#F4EE8E] shadow-[0_0_16px_rgba(244,238,142,0.18)]'
      }`}
    >
      <span>Удерживайте иконку или жмите правый клик для описания</span>
      <X size={16} className="shrink-0 opacity-75" />
    </div>
  );
};
