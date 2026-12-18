import React, { useEffect, useState, useRef } from 'react';
import { Save, RefreshCw, X, Wand2 } from 'lucide-react';

interface RewriteStats {
  totalRss: number;
  rewrittenRss: number;
  pendingRss: number;
}

interface BlogRssRewriteToolsModalProps {
  isOpen: boolean;
  isDark: boolean;
  onClose: () => void;
  onNotice: (msg: string, durationMs?: number) => void;
  onBatchCompleted: () => Promise<void> | void;
}

export const BlogRssRewriteToolsModal: React.FC<BlogRssRewriteToolsModalProps> = ({
  isOpen,
  isDark,
  onClose,
  onNotice,
  onBatchCompleted,
}) => {
  const [loading, setLoading] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [runningBatch, setRunningBatch] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [chatIdRule, setChatIdRule] = useState('rss');
  const [batchLimit, setBatchLimit] = useState(5);
  const [stats, setStats] = useState<RewriteStats>({ totalRss: 0, rewrittenRss: 0, pendingRss: 0 });
  const [batchResultText, setBatchResultText] = useState<string | null>(null);
  const batchLockRef = useRef(false);

  const loadPromptAndStats = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/blog/rewrite-prompt');
      const data = await res.json();
      if (data.success && data.prompt) {
        setSystemPrompt(data.prompt.system_prompt || '');
        setChatIdRule(data.prompt.chat_id_rule || 'rss');
      }
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err: any) {
      onNotice('Не удалось загрузить настройки AI-рерайта: ' + (err?.message || 'ошибка сети'), 4000);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setBatchResultText(null);
      loadPromptAndStats();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSavePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!systemPrompt.trim()) {
      onNotice('Текст промпта не может быть пустым.', 3500);
      return;
    }
    setSavingPrompt(true);
    try {
      const res = await fetch('/api/blog/rewrite-prompt', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_prompt: systemPrompt.trim(),
          chat_id_rule: chatIdRule.trim() || 'rss',
        }),
      });
      const data = await res.json();
      if (data.success) {
        onNotice('Промпт для SEO/GEO-рерайта RSS сохранён в базу данных (protalk_prompts).', 4500);
      } else {
        onNotice('Ошибка сохранения промпта: ' + (data.error || 'неизвестно'), 4000);
      }
    } catch (err: any) {
      onNotice('Ошибка сохранения промпта: ' + err.message, 4000);
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleRunBatchRewrite = async () => {
    if (batchLockRef.current || runningBatch) return;
    batchLockRef.current = true;
    setRunningBatch(true);
    setBatchResultText(null);
    try {
      const res = await fetch('/api/blog/rewrite-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: batchLimit }),
      });
      const data = await res.json();
      if (data.success) {
        if (data.stats) setStats(data.stats);
        const msg = `Переписано через ProTalk (chat_id="${chatIdRule || 'rss'}"): ${data.succeeded} из ${data.processed}${
          data.failed ? `, ошибок: ${data.failed}` : ''
        }.`;
        setBatchResultText(msg);
        onNotice(msg, 5500);
        await onBatchCompleted();
      } else {
        onNotice('Ошибка пакетного рерайта: ' + (data.error || 'неизвестно'), 4500);
      }
    } catch (err: any) {
      onNotice('Ошибка пакетного рерайта: ' + err.message, 4500);
    } finally {
      batchLockRef.current = false;
      setRunningBatch(false);
    }
  };

  const labelClass = isDark ? 'text-[#F4EE8E]' : 'text-amber-950';
  const mutedClass = isDark ? 'text-amber-200/80' : 'text-amber-900/80';
  const cardBg = isDark
    ? 'bg-[#140A01] border-amber-400/50 text-white shadow-[0_0_35px_rgba(244,238,142,0.22)]'
    : 'bg-[#FFFBF5] border-amber-900/35 text-amber-950 shadow-2xl';
  const subCardBg = isDark
    ? 'bg-[#1A0F02] border-amber-400/30 text-white'
    : 'bg-[#FAF6EC] border-amber-900/20 text-amber-950';
  const inputBg = isDark
    ? 'bg-[#1A0F02] border-amber-400/30 text-white placeholder-amber-200/45 focus:border-[#F4EE8E]'
    : 'bg-[#FAF6EC] border-amber-900/25 text-amber-950 placeholder-amber-900/45 focus:border-amber-800';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-transparent backdrop-blur-md"
      id="blog-rss-rewrite-modal"
    >
      <div className={`rounded-3xl border p-6 sm:p-7 max-w-3xl w-full max-h-[90vh] overflow-y-auto space-y-5 ${cardBg}`}>
        <div className={`flex items-center justify-between border-b pb-4 ${isDark ? 'border-amber-400/25' : 'border-amber-900/15'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <Wand2 size={20} className={isDark ? 'text-[#F4EE8E] shrink-0' : 'text-amber-800 shrink-0'} />
            <h3 className={`font-extrabold text-lg truncate ${labelClass}`}>
              SEO/GEO ИИ-рерайт RSS статей (ProTalk)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-xl cursor-pointer ${mutedClass}`}
            aria-label="Закрыть окно"
          >
            <X size={20} />
          </button>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className={`p-3.5 rounded-2xl border ${subCardBg}`}>
            <p className={`text-sm font-semibold ${mutedClass}`}>Всего из RSS</p>
            <p className={`text-xl font-extrabold mt-0.5 ${labelClass}`}>{stats.totalRss}</p>
          </div>
          <div className={`p-3.5 rounded-2xl border ${subCardBg}`}>
            <p className={`text-sm font-semibold ${mutedClass}`}>Переписано ИИ</p>
            <p className={`text-xl font-extrabold mt-0.5 ${labelClass}`}>{stats.rewrittenRss}</p>
          </div>
          <div className={`p-3.5 rounded-2xl border ${subCardBg}`}>
            <p className={`text-sm font-semibold ${mutedClass}`}>Ожидают рерайта</p>
            <p className={`text-xl font-extrabold mt-0.5 ${labelClass}`}>{stats.pendingRss}</p>
          </div>
        </div>

        {/* Batch action panel */}
        <div className={`p-4 rounded-2xl border space-y-3 ${subCardBg}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className={`text-sm font-extrabold ${labelClass}`}>Пакетная доработка очереди RSS</p>
              <p className={`text-sm ${mutedClass}`}>
                Автоматически переписывает ожидающие статьи под наши продукты, добавляя SEO-мета, FAQPage и перелинковку.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <select
                value={batchLimit}
                onChange={(e) => setBatchLimit(Number(e.target.value))}
                className={`px-3 py-2 rounded-xl border text-sm font-bold focus:outline-none ${inputBg}`}
              >
                <option value={3}>3 статьи</option>
                <option value={5}>5 статей</option>
                <option value={10}>10 статей</option>
              </select>
              <button
                type="button"
                disabled={runningBatch || stats.pendingRss === 0}
                onClick={handleRunBatchRewrite}
                id="btn-run-rss-batch-rewrite"
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-extrabold hover:brightness-105 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={15} className={runningBatch ? 'animate-spin' : ''} />
                <span>{runningBatch ? 'Рерайт ИИ...' : 'Переписать сейчас'}</span>
              </button>
            </div>
          </div>
          {batchResultText && (
            <p className={`text-sm font-bold ${labelClass}`}>{batchResultText}</p>
          )}
        </div>

        {/* Prompt Editor Form */}
        <form onSubmit={handleSavePrompt} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className={`block text-sm font-bold mb-1 ${labelClass}`}>
                Системный промпт в БД (protalk_prompts → blog_rss_rewrite)
              </label>
              <p className={`text-sm ${mutedClass}`}>
                Используется ботом ProTalk при каждом получении новой RSS-статьи и ручном рерайте.
              </p>
            </div>
            <div>
              <label className={`block text-sm font-bold mb-1 ${labelClass}`} htmlFor="rss-chat-id-input">
                Имя chat_id для ProTalk
              </label>
              <input
                id="rss-chat-id-input"
                type="text"
                value={chatIdRule}
                onChange={(e) => setChatIdRule(e.target.value)}
                placeholder="rss"
                className={`w-full px-3.5 py-2 text-sm rounded-xl border font-mono focus:outline-none ${inputBg}`}
              />
            </div>
          </div>

          <textarea
            rows={12}
            value={loading ? 'Загрузка промпта из базы данных...' : systemPrompt}
            disabled={loading}
            onChange={(e) => setSystemPrompt(e.target.value)}
            id="rss-rewrite-system-prompt-textarea"
            className={`w-full p-4 text-sm rounded-2xl border font-mono leading-relaxed focus:outline-none resize-y ${inputBg}`}
          />

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2.5 rounded-xl border text-sm font-bold cursor-pointer ${
                isDark
                  ? 'border-amber-400/30 text-amber-200 hover:bg-amber-400/10'
                  : 'border-amber-900/25 text-amber-950 hover:bg-amber-100'
              }`}
            >
              Закрыть
            </button>
            <button
              type="submit"
              disabled={savingPrompt || loading}
              id="btn-save-rss-rewrite-prompt"
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-[#140A01] text-sm font-extrabold hover:brightness-105 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-lg"
            >
              <Save size={15} />
              <span>{savingPrompt ? 'Сохранение...' : 'Сохранить промпт в БД'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
