import React, { useEffect, useState } from 'react';
import { ExternalLink, Shield } from 'lucide-react';
import { useAppVersion } from '../hooks/useAppVersion';
import { useFooterEcosystem } from './admin/useFooterEcosystem';
import {
  getFooterLayoutStyles,
  getFooterSectionGridCols,
  sanitizeClientFooterUrl,
} from './admin/footerEcosystemTypes';

interface FooterProps {
  onNavigate: (path: string) => void;
}

export default function Footer({ onNavigate }: FooterProps) {
  const appVersion = useAppVersion();
  const { products, layout } = useFooterEcosystem({ includeInactive: false });
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return !document.documentElement.classList.contains('theme-light');
  });

  useEffect(() => {
    const handleThemeChange = () => {
      setIsDarkTheme(!document.documentElement.classList.contains('theme-light'));
    };
    window.addEventListener('theme-changed', handleThemeChange);
    return () => window.removeEventListener('theme-changed', handleThemeChange);
  }, []);

  const activeProducts = products.filter((item) => Number(item.is_active ?? 1) === 1);
  const { infoColClass, productsColClass } = getFooterSectionGridCols(layout.blockProportion);
  const layoutStyles = getFooterLayoutStyles(layout);

  const cardSurfaceClass = isDarkTheme
    ? 'bg-transparent border border-amber-400/40 shadow-[0_0_24px_rgba(244,238,142,0.12)] backdrop-blur-sm'
    : 'bg-transparent border border-amber-900/30 shadow-[0_4px_18px_rgba(146,64,14,0.08)] backdrop-blur-sm';

  const headingTextClass = isDarkTheme ? 'text-[#F4EE8E]' : 'text-amber-950';
  const bodyTextClass = isDarkTheme ? 'text-white/90' : 'text-amber-950/90';
  const accentTextClass = isDarkTheme ? 'text-[#E7C768]' : 'text-amber-900 font-semibold';

  return (
    <footer
      className="w-full py-8 sm:py-10 px-[5%] bg-transparent rounded-t-[24px] relative overflow-hidden"
      id="app-footer"
    >
      {/* Transparent Footer Golden Glowing Top Border */}
      <div className="footer-glow-container">
        <div className="footer-glow-shadow" />
        <div className="footer-glow-border" />
      </div>

      <div className="w-full relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Combined Platform Info + Version + Operator Requisites Block */}
          <div
            className={`${infoColClass} flex flex-col justify-between gap-4 p-5 sm:p-6 rounded-2xl text-sm font-sans ${cardSurfaceClass}`}
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <img
                  src="https://file.pro-talk.ru/tgf/GgMpJwQ9JCkYKglyGHQPNGNjO04SHD8GHjUsO189BgAAQTVZKRhQHAVJFUoZEyQqNS0sKx1iPW8KBggIdgUjExITMzg4NRQmEVBrZVICawB2UgdrCjgNKQkRJBVyNhwhaT8nQz0CdhBRAyAcKD4sGAMiDDQMAzouHg5oB3dWCmN4.png"
                  alt="RR Logo"
                  className="w-8 h-8 object-contain shrink-0"
                />
                <span className={`font-extrabold text-base tracking-wide ${headingTextClass}`}>
                  ИИ Ревизор RR
                </span>
                <span
                  className={`px-3 py-0.5 rounded-full text-sm font-mono font-bold border border-amber-400/45 shadow-[0_0_12px_rgba(244,238,142,0.22)] ${
                    isDarkTheme ? 'bg-amber-400/15 text-[#F4EE8E]' : 'bg-amber-100/70 text-amber-950'
                  }`}
                >
                  {appVersion}
                </span>
              </div>

              <p className={`text-sm leading-relaxed ${bodyTextClass}`}>
                Умное ИИ-управление проектами и задачами с верификацией результатов и встроенной отчетностью ИИ Рапорт.
              </p>
            </div>

            <div className="pt-4 border-t border-amber-400/25 flex flex-col gap-2 text-sm">
              <h5 className={`font-bold text-sm ${headingTextClass}`}>Реквизиты оператора</h5>
              <p className={`font-bold text-sm ${isDarkTheme ? 'text-white' : 'text-amber-950'}`}>
                ООО «РентРоп»
              </p>
              <p className={`text-sm leading-relaxed ${bodyTextClass}`}>
                Юридический адрес: 115191, г. Москва, пер. Духовской, д. 17, стр. 15, помещ. 11Н/2
                <br />
                ОГРН: 1217700234157 · ИНН: 7726477438
              </p>
              <p className={`text-sm ${bodyTextClass}`}>
                Электронная почта:{' '}
                <a
                  href="mailto:info@arenda-ropa.com"
                  className={`hover:underline break-all ${accentTextClass}`}
                >
                  info@arenda-ropa.com
                </a>
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/oferta')}
                className={`hover:underline text-sm text-left mt-1 cursor-pointer inline-flex items-center gap-2 w-fit ${accentTextClass}`}
              >
                <Shield size={16} className="shrink-0" />
                <span>Публичная оферта сервиса</span>
              </button>
            </div>
          </div>

          {/* Wide Ecosystem Products Block with DB-driven Layout & Uniform Gold Gradient Buttons */}
          <div
            className={`${productsColClass} flex flex-col gap-4 w-full p-5 sm:p-6 rounded-2xl text-sm font-sans ${cardSurfaceClass}`}
          >
            <h5 className={`font-bold text-base ${headingTextClass}`}>
              {layout.sectionTitle || 'Продукты экосистемы'}
            </h5>

            <div
              className={layoutStyles.containerClassName}
              style={layoutStyles.containerStyle}
            >
              {activeProducts.map((prod) => {
                const safeHref = sanitizeClientFooterUrl(prod.url);
                const openNewTab = Number(prod.open_in_new_tab ?? 1) === 1;
                return (
                  <a
                    key={prod.id}
                    href={safeHref}
                    target={openNewTab ? '_blank' : undefined}
                    rel={openNewTab ? 'noopener noreferrer' : undefined}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all active:scale-[0.98] cursor-pointer bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-zinc-950 hover:brightness-105 shadow-[0_0_16px_rgba(244,238,142,0.22)] text-center break-words leading-snug ${layoutStyles.buttonClassName}`}
                  >
                    <span>{prod.title}</span>
                    <ExternalLink size={14} className="text-zinc-950 shrink-0" />
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
