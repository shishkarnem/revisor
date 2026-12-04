import type React from 'react';

export type FooterLayoutMode =
  | 'flex-wrap'
  | 'auto-fit'
  | 'grid-2'
  | 'grid-3'
  | 'grid-4'
  | 'grid-5';

export type FooterHorizontalAlign =
  | 'left'
  | 'center'
  | 'right'
  | 'between'
  | 'evenly'
  | 'stretch';

export type FooterVerticalAlign = 'start' | 'center' | 'stretch';
export type FooterGapSize = 'compact' | 'normal' | 'relaxed';
export type FooterButtonWidthMode = 'auto' | 'equal' | 'full-row';
export type FooterBlockProportion = 'balanced' | 'wide' | 'extra-wide';

export interface FooterLayoutConfig {
  layoutMode: FooterLayoutMode;
  horizontalAlign: FooterHorizontalAlign;
  verticalAlign: FooterVerticalAlign;
  gapSize: FooterGapSize;
  buttonWidthMode: FooterButtonWidthMode;
  blockProportion: FooterBlockProportion;
  sectionTitle: string;
}

export interface FooterProductItem {
  id: string;
  title: string;
  url: string;
  sort_order: number;
  is_active: number;
  open_in_new_tab: number;
  created_at?: string;
  updated_at?: string;
}

export const DEFAULT_FOOTER_LAYOUT: FooterLayoutConfig = {
  layoutMode: 'flex-wrap',
  horizontalAlign: 'left',
  verticalAlign: 'center',
  gapSize: 'normal',
  buttonWidthMode: 'auto',
  blockProportion: 'wide',
  sectionTitle: 'Продукты экосистемы',
};

export const FALLBACK_FOOTER_PRODUCTS: FooterProductItem[] = [
  { id: 'eco_prod_1', title: 'Робот Рекрутер', url: 'https://hr-rr.ru/', sort_order: 1, is_active: 1, open_in_new_tab: 1 },
  { id: 'eco_prod_2', title: 'ИИ Ревизор', url: 'https://ii-rr.ru/', sort_order: 2, is_active: 1, open_in_new_tab: 1 },
  { id: 'eco_prod_3', title: 'ИИSMM', url: 'https://iismm.ru/', sort_order: 3, is_active: 1, open_in_new_tab: 1 },
  { id: 'eco_prod_4', title: 'ИИ-Викторины', url: 'https://qaiz.ru/', sort_order: 4, is_active: 1, open_in_new_tab: 1 },
  { id: 'eco_prod_5', title: 'АлхимИИ', url: 'https://aihim.ru/', sort_order: 5, is_active: 1, open_in_new_tab: 1 },
  { id: 'eco_prod_6', title: 'AI РОП', url: 'https://rent-rop.com/ii-dlya-otdela-prodazh/', sort_order: 6, is_active: 1, open_in_new_tab: 1 },
  { id: 'eco_prod_7', title: 'Про Нейросети', url: 'https://t.me/SAV_AI', sort_order: 7, is_active: 1, open_in_new_tab: 1 },
  { id: 'eco_prod_8', title: 'Продукт компании РентРоп', url: 'https://rent-rop.com/', sort_order: 8, is_active: 1, open_in_new_tab: 1 },
  { id: 'eco_prod_9', title: 'Связь с Dr.White', url: 'https://t.me/+Qr9hu55w7tEwNjZi', sort_order: 9, is_active: 1, open_in_new_tab: 1 },
];

export function sanitizeClientFooterUrl(raw: string): string {
  const value = String(raw || '').trim();
  if (!value) return '#';
  if (/^(javascript|data|vbscript|file):/i.test(value)) return '#';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (['https:', 'http:', 'mailto:', 'tel:'].includes(parsed.protocol)) {
      return candidate;
    }
    return '#';
  } catch {
    return '#';
  }
}

export function getFooterSectionGridCols(proportion: FooterBlockProportion): {
  infoColClass: string;
  productsColClass: string;
} {
  switch (proportion) {
    case 'balanced':
      return {
        infoColClass: 'lg:col-span-5',
        productsColClass: 'lg:col-span-7',
      };
    case 'extra-wide':
      return {
        infoColClass: 'lg:col-span-3',
        productsColClass: 'lg:col-span-9',
      };
    case 'wide':
    default:
      return {
        infoColClass: 'lg:col-span-4',
        productsColClass: 'lg:col-span-8',
      };
  }
}

export function getFooterLayoutStyles(layout: FooterLayoutConfig): {
  containerClassName: string;
  containerStyle?: React.CSSProperties;
  buttonClassName: string;
} {
  const gapClass =
    layout.gapSize === 'compact'
      ? 'gap-2'
      : layout.gapSize === 'relaxed'
        ? 'gap-4'
        : 'gap-2.5 sm:gap-3';

  const alignItemsClass =
    layout.verticalAlign === 'start'
      ? 'items-start content-start'
      : layout.verticalAlign === 'stretch'
        ? 'items-stretch'
        : 'items-center';

  const isFlex = layout.layoutMode === 'flex-wrap';

  if (isFlex) {
    const justifyClass =
      layout.horizontalAlign === 'center'
        ? 'justify-center'
        : layout.horizontalAlign === 'right'
          ? 'justify-end'
          : layout.horizontalAlign === 'between'
            ? 'justify-between'
            : layout.horizontalAlign === 'evenly'
              ? 'justify-evenly'
              : 'justify-start';

    const buttonWidthClass =
      layout.horizontalAlign === 'stretch' || layout.buttonWidthMode === 'full-row'
        ? 'flex-1 min-w-[min(100%,185px)]'
        : layout.buttonWidthMode === 'equal'
          ? 'w-full sm:w-auto sm:min-w-[195px] flex-grow sm:flex-grow-0'
          : 'max-w-full';

    return {
      containerClassName: `flex flex-wrap w-full ${gapClass} ${justifyClass} ${alignItemsClass}`,
      buttonClassName: buttonWidthClass,
    };
  }

  let gridColsClass = '';
  let containerStyle: React.CSSProperties | undefined;

  if (layout.layoutMode === 'auto-fit') {
    gridColsClass = 'grid w-full';
    containerStyle = {
      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
    };
  } else if (layout.layoutMode === 'grid-2') {
    gridColsClass = 'grid grid-cols-1 sm:grid-cols-2 w-full';
  } else if (layout.layoutMode === 'grid-3') {
    gridColsClass = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 w-full';
  } else if (layout.layoutMode === 'grid-4') {
    gridColsClass = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 w-full';
  } else {
    gridColsClass = 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 w-full';
  }

  const justifyItemsClass =
    layout.horizontalAlign === 'center'
      ? 'justify-items-center'
      : layout.horizontalAlign === 'right'
        ? 'justify-items-end'
        : layout.horizontalAlign === 'stretch' ||
            layout.horizontalAlign === 'between' ||
            layout.horizontalAlign === 'evenly' ||
            layout.buttonWidthMode === 'full-row' ||
            layout.buttonWidthMode === 'equal'
          ? 'justify-items-stretch'
          : 'justify-items-start';

  const gridButtonWidthClass =
    layout.horizontalAlign === 'stretch' ||
    layout.buttonWidthMode === 'full-row' ||
    layout.buttonWidthMode === 'equal' ||
    layout.layoutMode === 'auto-fit'
      ? 'w-full'
      : 'w-full sm:w-auto max-w-full';

  return {
    containerClassName: `${gridColsClass} ${gapClass} ${alignItemsClass} ${justifyItemsClass}`,
    containerStyle,
    buttonClassName: gridButtonWidthClass,
  };
}
