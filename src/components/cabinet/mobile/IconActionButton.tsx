import React, { useRef } from 'react';
import { triggerHapticFeedback } from './useMobileNoScrollViewport';

export interface IconActionInfoPayload {
  id: string;
  title: string;
  description: string;
  stats?: Array<{ label: string; value: string | number }>;
  actionLabel?: string;
  onQuickAction?: () => void;
}

export interface IconActionButtonProps {
  id?: string;
  icon: React.ReactNode;
  info: IconActionInfoPayload;
  onAction: () => void;
  onShowInfo: (info: IconActionInfoPayload) => void;
  isLightTheme: boolean;
  isActive?: boolean;
  isPrimary?: boolean;
  isWarning?: boolean;
  badge?: string | number | null;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Compact icon-only action button (>= 44x44 touch target):
 * - Short tap / click -> executes primary action
 * - Long-press (~450ms, cancelled on drag > 10px) or right-click -> opens info modal
 * Zero text labels on the button itself; uses chocolate/gold transparent styling.
 */
export const IconActionButton: React.FC<IconActionButtonProps> = ({
  id,
  icon,
  info,
  onAction,
  onShowInfo,
  isLightTheme,
  isActive = false,
  isPrimary = false,
  isWarning = false,
  badge,
  disabled = false,
  ariaLabel,
  className = '',
}) => {
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressedRef = useRef<boolean>(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button === 2) return;
    longPressedRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      timerRef.current = null;
      triggerHapticFeedback(18);
      onShowInfo({
        ...info,
        onQuickAction: disabled ? undefined : onAction,
      });
    }, 450);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!startPosRef.current || timerRef.current === null) return;
    const dx = Math.abs(e.clientX - startPosRef.current.x);
    const dy = Math.abs(e.clientY - startPosRef.current.y);
    if (dx > 10 || dy > 10) {
      clearTimer();
    }
  };

  const handlePointerEnd = () => {
    clearTimer();
    startPosRef.current = null;
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (longPressedRef.current) {
      longPressedRef.current = false;
      e.preventDefault();
      return;
    }
    if (disabled) return;
    triggerHapticFeedback(10);
    onAction();
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    clearTimer();
    longPressedRef.current = false;
    triggerHapticFeedback(16);
    onShowInfo({
      ...info,
      onQuickAction: disabled ? undefined : onAction,
    });
  };

  const baseThemeClasses = isPrimary
    ? isLightTheme
      ? 'bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] border-amber-800/45 text-amber-950 shadow-sm'
      : 'bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] border-amber-200/80 text-amber-950 shadow-[0_0_16px_rgba(244,238,142,0.3)]'
    : isActive
      ? isLightTheme
        ? 'bg-amber-300/75 border-amber-900/60 text-amber-950 ring-2 ring-amber-600/40 shadow-sm'
        : 'bg-amber-400/20 border-[#F4EE8E] text-[#F4EE8E] ring-1 ring-[#F4EE8E]/50 shadow-[0_0_16px_rgba(244,238,142,0.28)]'
      : isWarning
        ? isLightTheme
          ? 'bg-amber-200/80 border-amber-900/70 text-amber-950 animate-pulse shadow-sm'
          : 'bg-amber-500/20 border-[#F4EE8E]/80 text-[#F4EE8E] animate-pulse shadow-[0_0_18px_rgba(244,238,142,0.35)]'
        : isLightTheme
          ? 'bg-transparent border-amber-900/35 text-amber-950 hover:bg-amber-200/50'
          : 'bg-transparent border-[#E7C768]/40 text-[#F4EE8E] hover:bg-amber-400/15 shadow-[0_0_12px_rgba(244,238,142,0.1)]';

  const hasBadge = badge !== undefined && badge !== null && String(badge).trim() !== '';

  return (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-label={ariaLabel || info.title}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      className={`relative min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-2xl border backdrop-blur-md transition-all cursor-pointer select-none flex items-center justify-center gap-1 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed shrink-0 ${baseThemeClasses} ${className}`}
    >
      <span className="shrink-0 flex items-center justify-center">{icon}</span>
      {hasBadge && (
        <span
          className={`text-[14px] leading-none font-bold px-1.5 py-0.5 rounded-full border ${
            isPrimary
              ? 'bg-amber-950/15 border-amber-950/30 text-amber-950'
              : isLightTheme
                ? 'bg-amber-200/90 border-amber-800/40 text-amber-950'
                : 'bg-[#1A0F02]/80 border-[#E7C768]/60 text-[#F4EE8E]'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );
};
