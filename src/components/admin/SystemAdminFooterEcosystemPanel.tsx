import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  LayoutGrid,
  Link2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_FOOTER_LAYOUT,
  FooterBlockProportion,
  FooterButtonWidthMode,
  FooterGapSize,
  FooterHorizontalAlign,
  FooterLayoutConfig,
  FooterLayoutMode,
  FooterProductItem,
  FooterVerticalAlign,
  getFooterLayoutStyles,
  getFooterSectionGridCols,
  sanitizeClientFooterUrl,
} from './footerEcosystemTypes';
import { broadcastFooterEcosystemUpdate, useFooterEcosystem } from './useFooterEcosystem';

interface SystemAdminFooterEcosystemPanelProps {
  isDarkTheme: boolean;
  onSuccess?: (msg: string) => void;
  onChanged?: () => void;
}

const LAYOUT_MODE_OPTIONS: Array<{ value: FooterLayoutMode; label: string }> = [
  { value: 'flex-wrap', label: 'Гибкий ряд (перенос)' },
  { value: 'auto-fit', label: 'Равномерная авто-сетка' },
  { value: 'grid-2', label: 'Сетка: 2 в ряд' },
  { value: 'grid-3', label: 'Сетка: 3 в ряд' },
  { value: 'grid-4', label: 'Сетка: 4 в ряд' },
  { value: 'grid-5', label: 'Сетка: 5 в ряд' },
];

const HORIZONTAL_ALIGN_OPTIONS: Array<{ value: FooterHorizontalAlign; label: string }> = [
  { value: 'left', label: 'По левому краю' },
  { value: 'center', label: 'По центру' },
  { value: 'right', label: 'По правому краю' },
  { value: 'between', label: 'По краям (between)' },
  { value: 'evenly', label: 'Равномерно (evenly)' },
  { value: 'stretch', label: 'Растянуть по ширине' },
];

const VERTICAL_ALIGN_OPTIONS: Array<{ value: FooterVerticalAlign; label: string }> = [
  { value: 'start', label: 'По верхнему краю' },
  { value: 'center', label: 'По центру вертикали' },
  { value: 'stretch', label: 'Выровнять по высоте' },
];

const WIDTH_MODE_OPTIONS: Array<{ value: FooterButtonWidthMode; label: string }> = [
  { value: 'auto', label: 'По тексту кнопки' },
  { value: 'equal', label: 'Равная ширина' },
  { value: 'full-row', label: 'Во всю ширину колонки' },
];

const GAP_OPTIONS: Array<{ value: FooterGapSize; label: string }> = [
  { value: 'compact', label: 'Компактные отступы' },
  { value: 'normal', label: 'Оптимальные отступы' },
  { value: 'relaxed', label: 'Широкие отступы' },
];

const PROPORTION_OPTIONS: Array<{ value: FooterBlockProportion; label: string }> = [
  { value: 'balanced', label: '5 / 7 (сбалансировано)' },
  { value: 'wide', label: '4 / 8 (широкий блок)' },
  { value: 'extra-wide', label: '3 / 9 (максимум ширины)' },
];

export const SystemAdminFooterEcosystemPanel: React.FC<SystemAdminFooterEcosystemPanelProps> = ({
  isDarkTheme,
  onSuccess,
  onChanged,
}) => {
  const { products, layout, loading, error, refresh } = useFooterEcosystem({ includeInactive: true });

  const [draftLayout, setDraftLayout] = useState<FooterLayoutConfig>(DEFAULT_FOOTER_LAYOUT);
  const [savingLayout, setSavingLayout] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add product form
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newOpenInNewTab, setNewOpenInNewTab] = useState(true);

  // Edit product modal
  const [editingProduct, setEditingProduct] = useState<FooterProductItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editOpenInNewTab, setEditOpenInNewTab] = useState(true);

  // Custom confirm modals (no window.confirm)
  const [deleteTarget, setDeleteTarget] = useState<FooterProductItem | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  useEffect(() => {
    setDraftLayout(layout);
  }, [layout]);

  const cardClass = isDarkTheme
    ? 'bg-transparent border border-amber-400/40 text-white shadow-[0_0_24px_rgba(244,238,142,0.14)] backdrop-blur-md'
    : 'bg-transparent border border-amber-900/35 text-amber-950 shadow-[0_4px_20px_rgba(146,64,14,0.08)] backdrop-blur-md';

  const headingClass = isDarkTheme ? 'text-[#F4EE8E]' : 'text-amber-950';
  const mutedClass = isDarkTheme ? 'text-[#E7C768]/90' : 'text-amber-900/80';
  const inputClass = isDarkTheme
    ? 'bg-transparent border border-amber-400/40 text-white placeholder-amber-200/50 focus:border-[#F4EE8E]'
    : 'bg-transparent border border-amber-900/35 text-amber-950 placeholder-amber-900/50 focus:border-amber-800';
  const goldButtonClass =
    'bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-zinc-950 font-bold shadow-[0_0_16px_rgba(244,238,142,0.28)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer';
  const outlineButtonClass = isDarkTheme
    ? 'bg-transparent border border-amber-400/40 text-[#F4EE8E] hover:border-[#F4EE8E] cursor-pointer transition-all'
    : 'bg-transparent border border-amber-900/35 text-amber-950 hover:border-amber-950 cursor-pointer transition-all';

  const notifyUpdated = (message: string) => {
    broadcastFooterEcosystemUpdate();
    onSuccess?.(message);
    onChanged?.();
  };

  const handleSaveLayout = async () => {
    setSavingLayout(true);
    setActionError(null);
    try {
      const res = await fetch('/api/system-admin/footer-ecosystem/layout', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftLayout),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setActionError(data?.error || 'Не удалось сохранить компоновку');
      } else {
        await refresh();
        notifyUpdated('Компоновка подвала сохранена в PostgreSQL для всех пользователей');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Ошибка сети при сохранении компоновки');
    } finally {
      setSavingLayout(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (!newTitle.trim() || !newUrl.trim()) {
      setActionError('Заполните название и ссылку продукта');
      return;
    }
    setSavingProduct(true);
    try {
      const res = await fetch('/api/system-admin/footer-ecosystem/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          url: newUrl.trim(),
          is_active: 1,
          open_in_new_tab: newOpenInNewTab ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setActionError(data?.error || 'Не удалось добавить кнопку продукта');
      } else {
        setNewTitle('');
        setNewUrl('');
        setNewOpenInNewTab(true);
        await refresh();
        notifyUpdated(`Кнопка «${data.product.title}» добавлена в подвал`);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Ошибка сети при добавлении продукта');
    } finally {
      setSavingProduct(false);
    }
  };

  const openEditModal = (item: FooterProductItem) => {
    setEditingProduct(item);
    setEditTitle(item.title);
    setEditUrl(item.url);
    setEditIsActive(Number(item.is_active ?? 1) === 1);
    setEditOpenInNewTab(Number(item.open_in_new_tab ?? 1) === 1);
    setActionError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setSavingProduct(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/system-admin/footer-ecosystem/products/${encodeURIComponent(editingProduct.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitle.trim(),
          url: editUrl.trim(),
          is_active: editIsActive ? 1 : 0,
          open_in_new_tab: editOpenInNewTab ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setActionError(data?.error || 'Не удалось обновить кнопку');
      } else {
        setEditingProduct(null);
        await refresh();
        notifyUpdated(`Кнопка «${data.product.title}» обновлена в базе данных`);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Ошибка сети при обновлении кнопки');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleActive = async (item: FooterProductItem) => {
    setActionError(null);
    const nextActive = Number(item.is_active ?? 1) === 1 ? 0 : 1;
    try {
      const res = await fetch(`/api/system-admin/footer-ecosystem/products/${encodeURIComponent(item.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        await refresh();
        notifyUpdated(
          nextActive === 1
            ? `Кнопка «${item.title}» включена в подвале`
            : `Кнопка «${item.title}» скрыта из подвала`
        );
      } else {
        setActionError(data?.error || 'Не удалось переключить видимость');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Ошибка сети');
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= products.length) return;
    const reordered = [...products];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    const orderedIds = reordered.map((p) => p.id);

    try {
      const res = await fetch('/api/system-admin/footer-ecosystem/products/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedIds }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        await refresh();
        notifyUpdated('Порядок кнопок сохранен в PostgreSQL');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Ошибка сохранения порядка');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSavingProduct(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/system-admin/footer-ecosystem/products/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        const deletedTitle = deleteTarget.title;
        setDeleteTarget(null);
        await refresh();
        notifyUpdated(`Кнопка «${deletedTitle}» удалена из базы данных`);
      } else {
        setActionError(data?.error || 'Ошибка удаления');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Ошибка сети при удалении');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleConfirmReset = async () => {
    setSavingLayout(true);
    setActionError(null);
    try {
      const res = await fetch('/api/system-admin/footer-ecosystem/reset', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data?.success) {
        setResetConfirmOpen(false);
        await refresh();
        notifyUpdated('Восстановлены 9 базовых продуктов и компоновка по умолчанию');
      } else {
        setActionError(data?.error || 'Ошибка сброса');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Ошибка сети при сбросе');
    } finally {
      setSavingLayout(false);
    }
  };

  const activePreviewProducts = products.filter((p) => Number(p.is_active ?? 1) === 1);
  const { infoColClass, productsColClass } = getFooterSectionGridCols(draftLayout.blockProportion);
  const layoutStyles = getFooterLayoutStyles(draftLayout);

  return (
    <div className="space-y-6 text-sm">
      {/* Header card */}
      <div className={`p-5 sm:p-6 rounded-3xl space-y-4 ${cardClass}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className={`text-base sm:text-lg font-bold flex items-center gap-2.5 ${headingClass}`}>
              <LayoutGrid size={20} className="text-[#D4AF37] shrink-0" />
              <span>Настройка подвала и продуктов экосистемы</span>
            </h3>
            <p className={`text-sm leading-relaxed ${mutedClass}`}>
              Управление неограниченным количеством кнопок-ссылок и единой системой компоновок с сохранением в PostgreSQL для всех посетителей.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void refresh()}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 ${outlineButtonClass}`}
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 ${outlineButtonClass}`}
            >
              <RotateCcw size={15} />
              <span>Базовые 9 кнопок</span>
            </button>
          </div>
        </div>

        {(error || actionError) && (
          <div className={`p-3.5 rounded-2xl border text-sm font-medium ${
            isDarkTheme ? 'border-amber-400/60 text-[#F4EE8E]' : 'border-amber-900/50 text-amber-950'
          }`}>
            {actionError || error}
          </div>
        )}
      </div>

      {/* Live Preview matching actual Footer */}
      <div className={`p-5 sm:p-6 rounded-3xl space-y-4 ${cardClass}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h4 className={`text-base font-bold flex items-center gap-2 ${headingClass}`}>
            <Sparkles size={18} className="text-[#D4AF37] shrink-0" />
            <span>Живой предпросмотр подвала ({activePreviewProducts.length} активных кнопок)</span>
          </h4>
          <span className={`text-sm ${mutedClass}`}>
            Внешний вид в реальном времени (отступы по краям 5% на сайте)
          </span>
        </div>

        <div className="w-full px-[3%] py-4 rounded-2xl border border-amber-400/35 bg-transparent">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Merged Info & Requisites Block */}
            <div className={`${infoColClass} p-4 sm:p-5 rounded-2xl border border-amber-400/40 bg-transparent flex flex-col justify-between gap-3`}>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`font-bold text-base ${headingClass}`}>ИИ Ревизор RR</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-sm border border-amber-400/40 ${headingClass}`}>
                    v.1.54
                  </span>
                </div>
                <p className={`text-sm leading-relaxed ${mutedClass}`}>
                  Умное ИИ-управление проектами и задачами с верификацией результатов и встроенной отчетностью ИИ Рапорт.
                </p>
              </div>
              <div className="pt-3 border-t border-amber-400/25 space-y-1.5 text-sm">
                <p className={`font-bold ${headingClass}`}>Реквизиты оператора · ООО «РентРоп»</p>
                <p className={mutedClass}>ОГРН: 1217700234157 · ИНН: 7726477438</p>
                <div className={`flex items-center gap-1.5 ${headingClass}`}>
                  <Shield size={14} />
                  <span>Публичная оферта сервиса</span>
                </div>
              </div>
            </div>

            {/* Wide Ecosystem Products Preview */}
            <div className={`${productsColClass} p-4 sm:p-5 rounded-2xl border border-amber-400/40 bg-transparent flex flex-col gap-3.5`}>
              <h5 className={`font-bold text-base ${headingClass}`}>
                {draftLayout.sectionTitle || 'Продукты экосистемы'}
              </h5>
              {activePreviewProducts.length === 0 ? (
                <p className={`text-sm ${mutedClass}`}>
                  Нет активных кнопок. Добавьте продукт ниже или включите скрытую кнопку.
                </p>
              ) : (
                <div className={layoutStyles.containerClassName} style={layoutStyles.containerStyle}>
                  {activePreviewProducts.map((prod) => (
                    <span
                      key={prod.id}
                      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-center break-words ${goldButtonClass} ${layoutStyles.buttonClassName}`}
                    >
                      <span>{prod.title}</span>
                      <ExternalLink size={14} className="text-zinc-950 shrink-0" />
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Layout & Alignment Configurator */}
      <div className={`p-5 sm:p-6 rounded-3xl space-y-5 ${cardClass}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className={`text-base font-bold ${headingClass}`}>Компоновка и выравнивание кнопок</h4>
            <p className={`text-sm mt-0.5 ${mutedClass}`}>
              Выбранное расположение сохраняется в базе данных и применяется для всех посетителей.
            </p>
          </div>
          <button
            type="button"
            disabled={savingLayout}
            onClick={() => void handleSaveLayout()}
            className={`px-5 py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 ${goldButtonClass} disabled:opacity-60`}
          >
            <Save size={16} />
            <span>{savingLayout ? 'Сохранение...' : 'Сохранить компоновку'}</span>
          </button>
        </div>

        <div className="space-y-2">
          <label className={`block text-sm font-semibold ${headingClass}`}>Заголовок блока продуктов</label>
          <input
            type="text"
            value={draftLayout.sectionTitle}
            onChange={(e) => setDraftLayout({ ...draftLayout, sectionTitle: e.target.value })}
            placeholder="Продукты экосистемы"
            maxLength={80}
            className={`w-full px-4 py-2.5 rounded-xl text-sm focus:outline-none ${inputClass}`}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Layout mode */}
          <div className="space-y-2">
            <label className={`block text-sm font-semibold ${headingClass}`}>Режим сетки и переноса</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {LAYOUT_MODE_OPTIONS.map((opt) => {
                const active = draftLayout.layoutMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraftLayout({ ...draftLayout, layoutMode: opt.value })}
                    className={`px-3.5 py-2.5 rounded-xl text-sm text-left flex items-center justify-between gap-2 ${
                      active ? goldButtonClass : outlineButtonClass
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check size={15} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Horizontal align */}
          <div className="space-y-2">
            <label className={`block text-sm font-semibold ${headingClass}`}>Центрирование и края</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {HORIZONTAL_ALIGN_OPTIONS.map((opt) => {
                const active = draftLayout.horizontalAlign === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraftLayout({ ...draftLayout, horizontalAlign: opt.value })}
                    className={`px-3.5 py-2.5 rounded-xl text-sm text-left flex items-center justify-between gap-2 ${
                      active ? goldButtonClass : outlineButtonClass
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check size={15} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Button width */}
          <div className="space-y-2">
            <label className={`block text-sm font-semibold ${headingClass}`}>Ширина кнопок</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {WIDTH_MODE_OPTIONS.map((opt) => {
                const active = draftLayout.buttonWidthMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraftLayout({ ...draftLayout, buttonWidthMode: opt.value })}
                    className={`px-3 py-2.5 rounded-xl text-sm text-center ${
                      active ? goldButtonClass : outlineButtonClass
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Block proportion */}
          <div className="space-y-2">
            <label className={`block text-sm font-semibold ${headingClass}`}>Ширина блока продуктов</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PROPORTION_OPTIONS.map((opt) => {
                const active = draftLayout.blockProportion === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraftLayout({ ...draftLayout, blockProportion: opt.value })}
                    className={`px-3 py-2.5 rounded-xl text-sm text-center ${
                      active ? goldButtonClass : outlineButtonClass
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vertical align */}
          <div className="space-y-2">
            <label className={`block text-sm font-semibold ${headingClass}`}>Выравнивание по вертикали</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {VERTICAL_ALIGN_OPTIONS.map((opt) => {
                const active = draftLayout.verticalAlign === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraftLayout({ ...draftLayout, verticalAlign: opt.value })}
                    className={`px-3 py-2.5 rounded-xl text-sm text-center ${
                      active ? goldButtonClass : outlineButtonClass
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Gap size */}
          <div className="space-y-2">
            <label className={`block text-sm font-semibold ${headingClass}`}>Интервалы между кнопками</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {GAP_OPTIONS.map((opt) => {
                const active = draftLayout.gapSize === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraftLayout({ ...draftLayout, gapSize: opt.value })}
                    className={`px-3 py-2.5 rounded-xl text-sm text-center ${
                      active ? goldButtonClass : outlineButtonClass
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Add Unlimited Product Button Form */}
      <form onSubmit={handleCreateProduct} className={`p-5 sm:p-6 rounded-3xl space-y-4 ${cardClass}`}>
        <h4 className={`text-base font-bold flex items-center gap-2 ${headingClass}`}>
          <Plus size={18} className="text-[#D4AF37]" />
          <span>Добавить кнопку продукта экосистемы</span>
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          <div className="md:col-span-4 space-y-1.5">
            <label className={`block text-sm font-semibold ${headingClass}`}>Название на кнопке *</label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Например: ИИ Аналитик"
              maxLength={120}
              className={`w-full px-4 py-2.5 rounded-xl text-sm focus:outline-none ${inputClass}`}
            />
          </div>

          <div className="md:col-span-5 space-y-1.5">
            <label className={`block text-sm font-semibold ${headingClass}`}>Ссылка на продукт (URL) *</label>
            <input
              type="text"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://example.com/"
              maxLength={2000}
              className={`w-full px-4 py-2.5 rounded-xl text-sm focus:outline-none ${inputClass}`}
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={savingProduct}
              className={`w-full px-4 py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 ${goldButtonClass} disabled:opacity-60`}
            >
              <Plus size={16} />
              <span>{savingProduct ? 'Добавление...' : 'Добавить кнопку'}</span>
            </button>
          </div>
        </div>

        <label className={`inline-flex items-center gap-2.5 cursor-pointer text-sm ${mutedClass}`}>
          <input
            type="checkbox"
            checked={newOpenInNewTab}
            onChange={(e) => setNewOpenInNewTab(e.target.checked)}
            className="w-4 h-4 accent-[#E7C768]"
          />
          <span>Открывать ссылку в новой вкладке</span>
        </label>
      </form>

      {/* Product Buttons List */}
      <div className={`p-5 sm:p-6 rounded-3xl space-y-4 ${cardClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className={`text-base font-bold ${headingClass}`}>
            Список кнопок подвала ({products.length})
          </h4>
          <span className={`text-sm ${mutedClass}`}>
            Сортировка стрелками сохраняется в базе данных сразу
          </span>
        </div>

        {products.length === 0 ? (
          <div className={`p-6 rounded-2xl border border-amber-400/30 text-center text-sm ${mutedClass}`}>
            Кнопки не добавлены. Добавьте первую кнопку выше или восстановите базовый набор.
          </div>
        ) : (
          <div className="space-y-3">
            {products.map((item, idx) => {
              const isActive = Number(item.is_active ?? 1) === 1;
              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-2xl border border-amber-400/35 bg-transparent flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 transition-all ${
                    isActive ? '' : 'opacity-65'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <span className={`px-2.5 py-1 rounded-lg border border-amber-400/35 text-sm font-bold shrink-0 ${headingClass}`}>
                      #{idx + 1}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`font-bold text-sm sm:text-base break-words ${headingClass}`}>
                          {item.title}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full border border-amber-400/35 text-sm ${mutedClass}`}>
                          {isActive ? 'Отображается' : 'Скрыта'}
                        </span>
                      </div>
                      <a
                        href={sanitizeClientFooterUrl(item.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1.5 text-sm hover:underline break-all ${mutedClass}`}
                      >
                        <Link2 size={14} className="shrink-0" />
                        <span>{item.url}</span>
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleMove(idx, -1)}
                      disabled={idx === 0}
                      title="Переместить выше"
                      className={`p-2 rounded-xl text-sm disabled:opacity-35 ${outlineButtonClass}`}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMove(idx, 1)}
                      disabled={idx === products.length - 1}
                      title="Переместить ниже"
                      className={`p-2 rounded-xl text-sm disabled:opacity-35 ${outlineButtonClass}`}
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(item)}
                      className={`px-3 py-2 rounded-xl text-sm flex items-center gap-1.5 ${outlineButtonClass}`}
                    >
                      {isActive ? <EyeOff size={15} /> : <Eye size={15} />}
                      <span>{isActive ? 'Скрыть' : 'Показать'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className={`px-3 py-2 rounded-xl text-sm flex items-center gap-1.5 ${goldButtonClass}`}
                    >
                      <Edit2 size={15} />
                      <span>Изменить</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className={`px-3 py-2 rounded-xl text-sm flex items-center gap-1.5 ${outlineButtonClass}`}
                    >
                      <Trash2 size={15} />
                      <span>Удалить</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Modal (Transparent glass, no dark backdrop overlay) */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-transparent backdrop-blur-md">
          <div className={`w-full max-w-lg p-6 rounded-3xl space-y-4 ${cardClass} backdrop-blur-2xl`}>
            <div className="flex items-center justify-between pb-3 border-b border-amber-400/25">
              <h4 className={`text-base font-bold ${headingClass}`}>Редактирование кнопки продукта</h4>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className={`p-1.5 rounded-xl ${outlineButtonClass}`}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="space-y-1.5">
                <label className={`block text-sm font-semibold ${headingClass}`}>Название кнопки *</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={120}
                  className={`w-full px-4 py-2.5 rounded-xl text-sm focus:outline-none ${inputClass}`}
                />
              </div>

              <div className="space-y-1.5">
                <label className={`block text-sm font-semibold ${headingClass}`}>Ссылка (URL) *</label>
                <input
                  type="text"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  maxLength={2000}
                  className={`w-full px-4 py-2.5 rounded-xl text-sm focus:outline-none ${inputClass}`}
                />
              </div>

              <div className="flex flex-col gap-2.5">
                <label className={`inline-flex items-center gap-2.5 cursor-pointer text-sm ${headingClass}`}>
                  <input
                    type="checkbox"
                    checked={editIsActive}
                    onChange={(e) => setEditIsActive(e.target.checked)}
                    className="w-4 h-4 accent-[#E7C768]"
                  />
                  <span>Показывать кнопку в подвале сайта</span>
                </label>

                <label className={`inline-flex items-center gap-2.5 cursor-pointer text-sm ${headingClass}`}>
                  <input
                    type="checkbox"
                    checked={editOpenInNewTab}
                    onChange={(e) => setEditOpenInNewTab(e.target.checked)}
                    className="w-4 h-4 accent-[#E7C768]"
                  />
                  <span>Открывать ссылку в новой вкладке</span>
                </label>
              </div>

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className={`px-4 py-2.5 rounded-xl text-sm ${outlineButtonClass}`}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className={`px-5 py-2.5 rounded-xl text-sm ${goldButtonClass} disabled:opacity-60`}
                >
                  {savingProduct ? 'Сохранение...' : 'Сохранить изменения'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-transparent backdrop-blur-md">
          <div className={`w-full max-w-md p-6 rounded-3xl space-y-4 ${cardClass} backdrop-blur-2xl`}>
            <h4 className={`text-base font-bold ${headingClass}`}>Удалить кнопку из подвала?</h4>
            <p className={`text-sm leading-relaxed ${mutedClass}`}>
              Кнопка «{deleteTarget.title}» будет удалена из таблицы PostgreSQL и исчезнет из подвала у всех пользователей.
            </p>
            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className={`px-4 py-2.5 rounded-xl text-sm ${outlineButtonClass}`}
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={savingProduct}
                onClick={() => void handleConfirmDelete()}
                className={`px-5 py-2.5 rounded-xl text-sm ${goldButtonClass} disabled:opacity-60`}
              >
                {savingProduct ? 'Удаление...' : 'Подтвердить удаление'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Reset Confirm Modal */}
      {resetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-transparent backdrop-blur-md">
          <div className={`w-full max-w-md p-6 rounded-3xl space-y-4 ${cardClass} backdrop-blur-2xl`}>
            <h4 className={`text-base font-bold ${headingClass}`}>Восстановить базовые настройки?</h4>
            <p className={`text-sm leading-relaxed ${mutedClass}`}>
              Текущий список кнопок и компоновка будут заменены на 9 базовых продуктов экосистемы и стандартную широкую компоновку.
            </p>
            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className={`px-4 py-2.5 rounded-xl text-sm ${outlineButtonClass}`}
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={savingLayout}
                onClick={() => void handleConfirmReset()}
                className={`px-5 py-2.5 rounded-xl text-sm ${goldButtonClass} disabled:opacity-60`}
              >
                {savingLayout ? 'Сброс...' : 'Восстановить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
