import React from 'react';
import { createPortal } from 'react-dom';
import { Share, PlusSquare, MoreVertical, Smartphone, X, ExternalLink } from 'lucide-react';

interface PWAInstallGuideModalProps {
  isOpen: boolean;
  isIOS: boolean;
  isInAppBrowser?: boolean;
  theme: 'dark' | 'light';
  onClose: () => void;
}

export const PWAInstallGuideModal: React.FC<PWAInstallGuideModalProps> = ({
  isOpen,
  isIOS,
  isInAppBrowser = false,
  theme,
  onClose,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  const isDark = theme === 'dark';

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-md bg-black/50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border-2 p-5 sm:p-6 space-y-4 transition-all ${
          isDark
            ? 'bg-[#1A0F02]/95 border-[#E7C768]/60 text-white shadow-[0_0_30px_rgba(244,238,142,0.3)]'
            : 'bg-[#FFFBF5] border-amber-800/40 text-amber-950 shadow-2xl'
        }`}
      >
        <div className="w-10 h-1.5 rounded-full bg-amber-500/40 mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-3 border-b border-amber-500/25 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 flex items-center justify-center shrink-0 shadow-md">
              <Smartphone size={22} />
            </div>
            <div className="min-w-0">
              <h3 className={`text-base font-extrabold leading-snug ${isDark ? 'text-[#F4EE8E]' : 'text-amber-950'}`}>
                Добавить иконку приложения
              </h3>
              <p className={`text-[14px] ${isDark ? 'text-amber-100/80' : 'text-amber-900'}`}>
                {isInAppBrowser
                  ? 'Вы открыли сайт внутри встроенного браузера (Telegram/мессенджер)'
                  : isIOS
                    ? 'iOS разрешает добавление на экран «Домой» только через системную кнопку Safari'
                    : 'Завершите закрепление иконки в один шаг через ваш браузер'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
              isDark
                ? 'border-amber-400/40 text-[#F4EE8E] hover:bg-amber-400/15'
                : 'border-amber-800/30 text-amber-950 hover:bg-amber-100'
            }`}
            aria-label="Закрыть"
          >
            <X size={20} />
          </button>
        </div>

        {isInAppBrowser ? (
          <div className="space-y-3 text-[14px] leading-relaxed">
            <div
              className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                isDark ? 'bg-transparent border-amber-400/35 text-white' : 'bg-transparent border-amber-800/25 text-amber-950'
              }`}
            >
              <span className="w-7 h-7 rounded-full bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-amber-950 font-black flex items-center justify-center shrink-0">
                1
              </span>
              <div className="min-w-0">
                <p className="font-bold">Откройте страницу в системном браузере</p>
                <p className={isDark ? 'text-amber-100/80' : 'text-amber-900'}>
                  Нажмите <span className="inline-flex items-center gap-1 font-bold"><ExternalLink size={14} /> Открыть в {isIOS ? 'Safari' : 'Chrome'}</span> — после этого кнопка установки и Push сработают сразу в 1 клик.
                </p>
              </div>
            </div>
          </div>
        ) : isIOS ? (
          <div className="space-y-3 text-[14px] leading-relaxed">
            <div
              className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                isDark ? 'bg-transparent border-amber-400/35 text-white' : 'bg-transparent border-amber-800/25 text-amber-950'
              }`}
            >
              <span className="w-7 h-7 rounded-full bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-amber-950 font-black flex items-center justify-center shrink-0">
                1
              </span>
              <div className="min-w-0">
                <p className="font-bold">Нажмите «Поделиться» в Safari</p>
                <p className={isDark ? 'text-amber-100/80' : 'text-amber-900'}>
                  Иконка <span className="inline-flex items-center gap-1 font-bold"><Share size={15} /> Поделиться</span> находится на нижней панели экрана iPhone или вверху на iPad.
                </p>
              </div>
            </div>

            <div
              className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                isDark ? 'bg-transparent border-amber-400/35 text-white' : 'bg-transparent border-amber-800/25 text-amber-950'
              }`}
            >
              <span className="w-7 h-7 rounded-full bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-amber-950 font-black flex items-center justify-center shrink-0">
                2
              </span>
              <div className="min-w-0">
                <p className="font-bold">Выберите «На экран Домой»</p>
                <p className={isDark ? 'text-amber-100/80' : 'text-amber-900'}>
                  Нажмите <span className="inline-flex items-center gap-1 font-bold"><PlusSquare size={15} /> На экран «Домой»</span> → «Добавить». При запуске иконки все доступы (включая Push) сразу проверятся автоматически.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-[14px] leading-relaxed">
            <div
              className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                isDark ? 'bg-transparent border-amber-400/35 text-white' : 'bg-transparent border-amber-800/25 text-amber-950'
              }`}
            >
              <span className="w-7 h-7 rounded-full bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-amber-950 font-black flex items-center justify-center shrink-0">
                1
              </span>
              <div className="min-w-0">
                <p className="font-bold">Доступные разрешения уже запрошены</p>
                <p className={isDark ? 'text-amber-100/80' : 'text-amber-900'}>
                  Если окно быстрой установки было закрыто ранее или приложение уже установлено, откройте <span className="inline-flex items-center gap-1 font-bold"><MoreVertical size={15} /> меню браузера</span> → «Установить приложение».
                </p>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-[14px] shadow-md hover:brightness-105 active:scale-98 transition-all cursor-pointer"
        >
          Понятно
        </button>
      </div>
    </div>,
    document.body
  );
};
