import React, { useState } from 'react';
import { Users, Check, Send, Trash2, HelpCircle, Loader2, ExternalLink } from 'lucide-react';
import { useOnboardingStore } from '../../../store/useOnboardingStore';

interface TelegramGroupSetupCardProps {
  userId: string;
  savedChats: any[];
  isLightTheme: boolean;
  selectedChatId?: string;
  onSelectChat?: (chatId: string) => void;
  title?: string;
}

export const TelegramGroupSetupCard: React.FC<TelegramGroupSetupCardProps> = ({
  userId,
  savedChats = [],
  isLightTheme,
  selectedChatId,
  onSelectChat,
  title = 'Группы и каналы Telegram для уведомлений',
}) => {
  const { runAiAction, verifyStep, fetchOnboarding, isProcessingAi, isVerifying } = useOnboardingStore();
  const [chatIdInput, setChatIdInput] = useState('');
  const [chatTitleInput, setChatTitleInput] = useState('');
  const [showGuide, setShowGuide] = useState(true);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const cardClass = isLightTheme
    ? 'rounded-2xl border border-amber-700/35 bg-[#FFFBF5]/85 p-4 text-amber-950 space-y-3.5'
    : 'rounded-2xl border border-[#E7C768]/35 bg-[#1A0F02]/55 p-4 text-amber-100 space-y-3.5';

  const inputClass = isLightTheme
    ? 'w-full rounded-xl border border-amber-700/40 bg-[#FFFBF5]/90 px-3.5 py-2.5 text-sm text-amber-950 placeholder-amber-900/45 focus:outline-none focus:border-amber-800'
    : 'w-full rounded-xl border border-[#E7C768]/35 bg-[#140A01]/65 px-3.5 py-2.5 text-sm text-white placeholder-amber-200/35 focus:outline-none focus:border-[#F4EE8E]';

  const handleBindChat = async () => {
    const cleanId = chatIdInput.trim();
    if (!cleanId) {
      setStatusMsg({ ok: false, text: 'Укажите ID чата (например -100...) или @username канала.' });
      return;
    }
    setStatusMsg(null);
    const res = await runAiAction(userId, 'telegram', {
      action: 'verify_chat',
      payload: {
        chat_id: cleanId,
        chat_title: chatTitleInput.trim() || 'Корпоративный чат',
      },
    });
    if (res.success) {
      setStatusMsg({ ok: true, text: res.message || 'Чат проверен и сохранен в базе данных.' });
      onSelectChat?.(res.data?.chatSaved?.chat_id || cleanId);
      setChatIdInput('');
      setChatTitleInput('');
    } else {
      setStatusMsg({ ok: false, text: res.error || 'Не удалось привязать чат. Проверьте права @ii_rrbot.' });
    }
  };

  const handleTestPing = async () => {
    const target = (selectedChatId || chatIdInput || savedChats[0]?.chat_id || '').trim();
    if (!target) {
      setStatusMsg({ ok: false, text: 'Сначала выберите или привяжите групповой чат.' });
      return;
    }
    setStatusMsg(null);
    const vr = await verifyStep(userId, 'telegram', {
      send_test_telegram: true,
      test_chat_id: target,
    });
    if (vr) {
      setStatusMsg({ ok: Boolean(vr.passed), text: vr.output });
    }
  };

  const handleDeleteChat = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/telegram/saved-chats/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        await fetchOnboarding(userId);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('db-updated'));
        }
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={`text-sm font-bold flex items-center gap-2 min-w-0 ${isLightTheme ? 'text-amber-950' : 'text-[#F4EE8E]'}`}>
          <Users size={16} className="shrink-0" />
          <span className="break-words">{title}</span>
        </div>
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className={`px-3 py-1.5 rounded-xl border text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
            isLightTheme
              ? 'border-amber-700/35 text-amber-950 hover:bg-amber-200/40'
              : 'border-[#E7C768]/35 text-amber-200 hover:bg-white/5'
          }`}
        >
          <HelpCircle size={15} />
          <span>{showGuide ? 'Скрыть инструкцию' : 'Как подключить группу'}</span>
        </button>
      </div>

      {showGuide && (
        <div
          className={`rounded-xl border p-3.5 text-sm space-y-1.5 leading-relaxed ${
            isLightTheme
              ? 'border-amber-700/30 bg-amber-100/45 text-amber-950'
              : 'border-[#E7C768]/30 bg-[#140A01]/45 text-amber-100/90'
          }`}
        >
          <div className="font-bold">Пошаговая инструкция (3 шага):</div>
          <p>1. Добавьте бота <strong>@ii_rrbot</strong> в вашу группу или Telegram-канал и выдайте ему права администратора (минимум отправка сообщений).</p>
          <p>2. Скопируйте числовой ID чата (формат <span className="font-mono">-100...</span>, можно получить через <span className="font-mono">@getmyid_bot</span>) или <span className="font-mono">@username</span> публичного канала.</p>
          <p>3. Вставьте ID ниже, нажмите «Проверить и привязать чат», затем отправьте тестовый пинг — группа сразу станет доступна во всех правилах кабинета.</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="min-w-0">
          <label className="block text-sm font-semibold mb-1.5">ID группы / канала или @username</label>
          <input
            type="text"
            value={chatIdInput}
            onChange={(e) => setChatIdInput(e.target.value)}
            placeholder="-1001234567890 или @my_channel"
            className={inputClass}
          />
        </div>
        <div className="min-w-0">
          <label className="block text-sm font-semibold mb-1.5">Название чата в системе</label>
          <input
            type="text"
            value={chatTitleInput}
            onChange={(e) => setChatTitleInput(e.target.value)}
            placeholder="Например: Отдел продаж — отчеты"
            className={inputClass}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={isProcessingAi}
          onClick={handleBindChat}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-sm shadow-md hover:brightness-105 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {isProcessingAi ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          <span>Проверить и привязать чат</span>
        </button>

        <button
          type="button"
          disabled={isVerifying || (savedChats.length === 0 && !chatIdInput.trim())}
          onClick={handleTestPing}
          className={`px-4 py-2.5 rounded-xl border text-sm font-bold flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
            isLightTheme
              ? 'border-amber-800/45 text-amber-950 hover:bg-amber-200/50'
              : 'border-[#E7C768]/45 text-[#F4EE8E] hover:bg-amber-400/10'
          }`}
        >
          {isVerifying ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
          <span>Тестовый пинг в группу</span>
        </button>

        <a
          href="https://t.me/ii_rrbot"
          target="_blank"
          rel="noreferrer"
          className={`px-3.5 py-2.5 rounded-xl border text-sm font-semibold flex items-center gap-1.5 transition-all ${
            isLightTheme
              ? 'border-amber-700/35 text-amber-950 hover:bg-amber-100/70'
              : 'border-[#E7C768]/30 text-amber-200 hover:bg-white/5'
          }`}
        >
          <ExternalLink size={14} />
          <span>Бот @ii_rrbot</span>
        </a>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-sm break-words ${
            statusMsg.ok
              ? isLightTheme
                ? 'border-amber-700/45 bg-amber-100/70 text-amber-950'
                : 'border-[#E7C768]/50 bg-amber-400/10 text-[#F4EE8E]'
              : 'border-red-400/45 bg-red-500/15 text-red-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {savedChats.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="text-sm font-bold">Подключенные группы и каналы ({savedChats.length}):</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {savedChats.map((c: any) => {
              const isSelected = Boolean(selectedChatId && String(selectedChatId) === String(c.chat_id));
              return (
                <div
                  key={c.id || c.chat_id}
                  onClick={() => onSelectChat?.(String(c.chat_id))}
                  className={`rounded-xl border p-3 text-sm flex items-center justify-between gap-2 transition-all ${
                    onSelectChat ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? isLightTheme
                        ? 'border-amber-800 bg-amber-200/60 text-amber-950 shadow-sm'
                        : 'border-[#F4EE8E] bg-amber-400/15 text-[#F4EE8E]'
                      : isLightTheme
                      ? 'border-amber-700/30 bg-amber-50/60 text-amber-950 hover:bg-amber-100/60'
                      : 'border-[#E7C768]/25 bg-[#140A01]/40 text-amber-100 hover:border-[#E7C768]/50'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold break-words">{c.title || 'Корпоративный чат'}</div>
                    <div className="text-sm opacity-80 font-mono break-all">{c.chat_id}</div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingId === c.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteChat(c.id);
                    }}
                    className={`p-2 rounded-lg border shrink-0 cursor-pointer transition-colors disabled:opacity-50 ${
                      isLightTheme
                        ? 'border-amber-800/30 text-amber-900 hover:bg-red-100 hover:text-red-800'
                        : 'border-amber-400/30 text-amber-200 hover:bg-red-500/15 hover:text-red-300'
                    }`}
                    title="Отвязать чат"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
