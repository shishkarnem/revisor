import React from 'react';
import { Sparkles, Trash2, X } from 'lucide-react';
import { BlogPost } from '../../types';

export const DEFAULT_BLOG_COVER_URL =
  'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGDQjUQkQMR8fbWVWaWh8CDBXEDshGkg6KlEjKC0sKyAqCkQeBXAyRwQ9SQ1MCTMyDy0dBg8cEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg';

export const DEFAULT_ARTICLE_TEMPLATE = `## Введение в тему

Напишите здесь вводный абзац о решении задач бизнеса с помощью голосовых отчетов ИИ Рапорт...

> **Главная концепция публикации**
> Внедрение искусственного интеллекта сокращает время сдачи смены в 4 раза и исключает человеческий фактор.

## Практический разбор и преимущества

Используйте списки и форматирование:
- **Голосовой ввод:** достаточно проговорить факт смены на диктофон
- **Магазин Благ:** геймификация и автоначисление баллов
- **Прозрачность:** автоматическая валидация данных

### Пример использования

| Параметр | До внедрения | С ИИ Рапорт |
| :--- | :--- | :--- |
| Время сдачи отчета | 25 минут | 3 минуты |
| Ошибки во вводе | 12% | 0.1% |

Успешного внедрения технологий!`;

export const PRESET_BLOG_IMAGES = [
  { url: DEFAULT_BLOG_COVER_URL, label: 'Автопилот ИИ Ревизор' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGCgjUQkQIjsMKRMmfzBMLSNlHRs2Fh8LBTgPLT0sKyMQCkQeBXAyRwQ4GiIrNWAjLzMCNA8cEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg', label: 'Контроль и чек-листы' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGDwjUQkQCVkBADg7R2FzdBFXAHsdcSwBIBsIHQssKyAACkQeBXAyRwQ9AyA-HQoeLBRrBh8cEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg', label: 'Голосовые отчеты' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGAIjUQkQEiUrO2EDDw1AMSxZOHkwBzk8KxEKLBssKyAQCkQeBXAyRwQ9EXQdFwc-CDUAWSkcEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg', label: 'Геймификация и Магазин Благ' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGCAjUQkQBQEQaWtURQkGDDFLHQYBPBMCMSwlKQssKyM6CkQeBXAyRwQ_Lj8eMj4eD3IxHR8cEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg', label: 'Строительный аудит КС-2/КС-3' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGGkjUQkTHSoeIz1XdQhsBABiPwovEh8efwFWMD0sKyMqCkQeBXAyRwQ_Dw8IHRo9DQIcAh8cEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg', label: 'Telegram-бот отчетов' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGA4jUQkQGyw_Ozw0QXQMLjZZPhkOKAoBYzgQfT4oKRghAW84TTIuWSMnNSktbWoYUSY_NwIAECN3FHYHIHxiCjgIQxoTFBh9b1RQbWVQBWEFfCBzFC0eFhMpIScuPW4AKWoYCQMdfh82ChAePyI2HwRcNyZiERR0Y1IGawR2UgRkckB1Qg.jpg', label: 'Финансы и кассовые разрывы' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGCwjUQkQblk4HjQuehhEAjJtMiwfE0wKOFwsfAssKyMACkQeBXAyRwQ9AD1DbStdAgsVWTkcEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg', label: 'Командный мостик 3D' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGAojUQkRNBcrHzcjAht9AFMAMDEePzg_PFAtPC0sKyE6CkQeBXAyRwQ9DxEIPmNFFywLVDkcEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg', label: 'Умный Гантт и смены' },
  { url: 'https://file.pro-talk.ru/tgf/GTUpJwQ9JCkYKlJzP2IIL1oQCjoEGDAjUQkQADwbMzQTY2hkFVR1ExNIER8vAV0pfT0sKyA6CkQeBXAyRwQ_O3xPNAAdViIOCikcEyNBEHQHUlEQCgN1PyQuUFF8Yllfa2FaBmN0ByRUNhgQNAkXGBBQKBteIjJnJn0AYn4gZxcsNQIsbAELXDkmQFlpYlAHaQZwVAtoe0E.jpg', label: 'ИИ Копилот и оценка качества' }
];

export const transliterateBlogSlugClient = (str: string) => {
  const ruMap: Record<string, string> = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh',
    'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o',
    'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'ts',
    'ч': 'ch', 'ш': 'sh', 'щ': 'sch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya'
  };
  return str
    .toLowerCase()
    .split('')
    .map(c => (ruMap[c] !== undefined ? ruMap[c] : c))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

interface BlogEditorModalsProps {
  isDark: boolean;
  showAiModal: boolean;
  aiTopic: string;
  aiCategory: string;
  aiKeyPoints: string;
  isAiGenerating: boolean;
  onCloseAiModal: () => void;
  onAiTopicChange: (val: string) => void;
  onAiCategoryChange: (val: string) => void;
  onAiKeyPointsChange: (val: string) => void;
  onSubmitAi: (e: React.FormEvent) => void;
  deleteTargetPost: BlogPost | null;
  isDeleting: boolean;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

export const BlogEditorModals: React.FC<BlogEditorModalsProps> = ({
  isDark,
  showAiModal,
  aiTopic,
  aiCategory,
  aiKeyPoints,
  isAiGenerating,
  onCloseAiModal,
  onAiTopicChange,
  onAiCategoryChange,
  onAiKeyPointsChange,
  onSubmitAi,
  deleteTargetPost,
  isDeleting,
  onCancelDelete,
  onConfirmDelete,
}) => {
  const labelColor = isDark ? 'text-[#F4EE8E]' : 'text-amber-950';
  const mutedColor = isDark ? 'text-amber-200/80' : 'text-amber-900/80';
  const inputSurface = isDark
    ? 'bg-[#1A0F02] border-amber-400/30 text-white placeholder-amber-200/40 focus:border-[#F4EE8E]'
    : 'bg-[#FAF6EC] border-amber-900/25 text-amber-950 placeholder-amber-900/45 focus:border-amber-800';

  return (
    <>
      {showAiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            className={`rounded-3xl border p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-5 ${
              isDark
                ? 'bg-[#140A01] border-amber-400/60 text-white'
                : 'bg-[#FFFBF5] border-amber-900/40 text-amber-950'
            }`}
          >
            <div className={`flex items-center justify-between border-b pb-4 ${isDark ? 'border-amber-400/20' : 'border-amber-900/15'}`}>
              <div className="flex items-center gap-2.5">
                <Sparkles className={isDark ? 'text-[#F4EE8E]' : 'text-amber-800'} size={20} />
                <h3 className={`font-extrabold text-lg ${labelColor}`}>Генерация экспертной статьи</h3>
              </div>
              <button
                type="button"
                onClick={onCloseAiModal}
                className={`p-1 rounded-xl cursor-pointer ${mutedColor}`}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={onSubmitAi} className="space-y-4">
              <div>
                <label className={`block text-sm font-bold mb-1.5 ${labelColor}`}>Тема или заголовок статьи</label>
                <input
                  type="text"
                  required
                  placeholder="Например: Как автоматизировать проверку отчетов"
                  value={aiTopic}
                  onChange={(e) => onAiTopicChange(e.target.value)}
                  className={`w-full px-4 py-2.5 text-sm rounded-xl border focus:outline-none ${inputSurface}`}
                />
              </div>

              <div>
                <label className={`block text-sm font-bold mb-1.5 ${labelColor}`}>Категория публикации</label>
                <select
                  value={aiCategory}
                  onChange={(e) => onAiCategoryChange(e.target.value)}
                  className={`w-full px-4 py-2.5 text-sm rounded-xl border focus:outline-none ${inputSurface}`}
                >
                  <option value="ИИ в бизнесе">ИИ в бизнесе</option>
                  <option value="Мотивация">Мотивация</option>
                  <option value="Технологии">Технологии</option>
                  <option value="Интеграции">Интеграции</option>
                  <option value="ИИ-Коучинг">ИИ-Коучинг</option>
                </select>
              </div>

              <div>
                <label className={`block text-sm font-bold mb-1.5 ${labelColor}`}>Ключевые тезисы (необязательно)</label>
                <textarea
                  rows={3}
                  placeholder="Укажите цифры, специфику или важные акценты..."
                  value={aiKeyPoints}
                  onChange={(e) => onAiKeyPointsChange(e.target.value)}
                  className={`w-full px-4 py-2.5 text-sm rounded-xl border focus:outline-none ${inputSurface}`}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCloseAiModal}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer ${mutedColor}`}
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isAiGenerating}
                  className="px-6 py-2.5 bg-gradient-to-r from-[#F4EE8E] to-[#E7C768] text-amber-950 font-extrabold text-sm rounded-xl hover:brightness-105 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-lg"
                >
                  <Sparkles size={16} />
                  <span>{isAiGenerating ? 'Генерация...' : 'Сгенерировать'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTargetPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            className={`rounded-3xl border p-6 max-w-md w-full shadow-2xl space-y-4 ${
              isDark
                ? 'bg-[#140A01] border-amber-400/60 text-white'
                : 'bg-[#FFFBF5] border-amber-900/40 text-amber-950'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Trash2 size={20} className="text-red-400" />
                <h3 className={`text-lg font-extrabold ${labelColor}`}>Удалить статью?</h3>
              </div>
              <button
                type="button"
                onClick={onCancelDelete}
                className={`p-1 rounded-xl cursor-pointer ${mutedColor}`}
              >
                <X size={18} />
              </button>
            </div>
            <p className={`text-sm leading-relaxed ${mutedColor}`}>
              Вы действительно хотите удалить публикацию «{deleteTargetPost.title}»? Это действие удалит статью из базы данных.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onCancelDelete}
                className={`px-4 py-2 rounded-xl border text-sm font-bold cursor-pointer ${
                  isDark
                    ? 'border-amber-400/30 text-amber-200 hover:bg-amber-400/10'
                    : 'border-amber-900/25 text-amber-950 hover:bg-amber-100'
                }`}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={onConfirmDelete}
                disabled={isDeleting}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? 'Удаление...' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export async function uploadBlogImageFile(file: File): Promise<string | null> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/upload', { method: 'POST', body: fd });
  const data = await res.json();
  if (data.success && data.url) return data.url;
  throw new Error(data.error || 'Не удалось загрузить изображение');
}

interface BlogGalleryPickerProps {
  mode: 'cover' | 'inline';
  isDark?: boolean;
  images: Array<{ url: string; label: string }>;
  onSelect: (url: string, label: string) => void;
  onClose: () => void;
}

export const BlogGalleryPicker: React.FC<BlogGalleryPickerProps> = ({
  mode,
  isDark = true,
  images,
  onSelect,
  onClose,
}) => (
  <div
    className={`p-4 border-b space-y-2 ${
      isDark ? 'bg-[#1A0F02] border-amber-400/30' : 'bg-[#FAF6EC] border-amber-900/20'
    }`}
  >
    <div className="flex items-center justify-between">
      <span className={`text-sm font-bold ${isDark ? 'text-[#F4EE8E]' : 'text-amber-950'}`}>
        {mode === 'cover' ? 'Выберите обложку из галереи' : 'Вставьте иллюстрацию из галереи'}
      </span>
      <button
        type="button"
        onClick={onClose}
        className={`cursor-pointer ${isDark ? 'text-amber-200/80' : 'text-amber-900/80'}`}
      >
        <X size={16} />
      </button>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-1">
      {images.map((item) => (
        <button
          key={item.url}
          type="button"
          onClick={() => onSelect(item.url, item.label)}
          className={`rounded-xl overflow-hidden border text-left cursor-pointer ${
            isDark
              ? 'border-amber-400/30 hover:border-[#F4EE8E] bg-[#140A01]'
              : 'border-amber-900/20 hover:border-amber-800 bg-[#FFFBF5]'
          }`}
        >
          <img src={item.url} alt={item.label} className="w-full h-16 object-cover" referrerPolicy="no-referrer" />
          <span className={`block p-1.5 text-sm truncate ${isDark ? 'text-amber-100' : 'text-amber-950'}`}>
            {item.label}
          </span>
        </button>
      ))}
    </div>
  </div>
);
