import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Mail, Send, Copy, Check, AlertCircle, Loader2 } from 'lucide-react';

interface InviteEmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyId: string;
  directorId?: string;
  invitedBy?: string;
  departments: any[];
  theme?: 'dark' | 'light';
  onInvited: () => void;
}

export const InviteEmployeeModal: React.FC<InviteEmployeeModalProps> = ({
  isOpen,
  onClose,
  companyId,
  directorId,
  invitedBy,
  departments = [],
  theme = 'dark',
  onInvited,
}) => {
  const isLight = theme === 'light';
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'EMPLOYEE' | 'MANAGER'>('EMPLOYEE');
  const [position, setPosition] = useState('Специалист');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    inviteUrl: string;
    emailSent: boolean;
    emailError?: string | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setCreatedResult(null);
      setCopied(false);
    }
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const inputClass = isLight
    ? 'w-full rounded-xl border border-amber-700/40 bg-transparent px-3.5 py-2.5 text-sm text-amber-950 placeholder-amber-900/45 focus:outline-none focus:border-amber-800'
    : 'w-full rounded-xl border border-[#E7C768]/35 bg-transparent px-3.5 py-2.5 text-sm text-white placeholder-amber-200/35 focus:outline-none focus:border-[#F4EE8E]';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Введите корректный рабочий E-mail адрес');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ii-rr.ru';
      const res = await fetch('/api/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_id: companyId,
          director_id: directorId,
          invited_by: invitedBy,
          email: cleanEmail,
          name: name.trim(),
          role,
          position: position.trim() || (role === 'MANAGER' ? 'Руководитель подразделения' : 'Специалист'),
          department_id: departmentId || null,
          origin,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || 'Не удалось отправить приглашение');
        return;
      }

      setCreatedResult({
        inviteUrl: json.inviteUrl,
        emailSent: Boolean(json.emailSent),
        emailError: json.emailError || null,
      });
      setEmail('');
      setName('');
      onInvited();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('db-updated'));
      }
    } catch (err: any) {
      setError(err?.message || 'Ошибка соединения с сервером');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyUrl = () => {
    if (!createdResult?.inviteUrl) return;
    navigator.clipboard.writeText(createdResult.inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center p-4 backdrop-blur-xl"
      style={{ backgroundColor: isLight ? 'rgba(255, 251, 245, 0.72)' : 'rgba(20, 10, 1, 0.72)' }}
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg rounded-3xl border p-5 sm:p-6 shadow-2xl space-y-4 backdrop-blur-2xl max-h-[92vh] overflow-y-auto ${
          isLight
            ? 'bg-[#FFFBF5]/90 border-amber-700/45 text-amber-950'
            : 'bg-[#1A0F02]/85 border-[#E7C768]/50 text-white shadow-[0_0_40px_rgba(244,238,142,0.22)]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-black flex items-center gap-2 text-amber-950 dark:text-[#F4EE8E]">
              <Mail className="w-5 h-5 text-[#E7C768] shrink-0" />
              <span>Пригласить сотрудника по E-mail</span>
            </h3>
            <p className="text-sm opacity-80 mt-1 break-words">
              Сотрудник или руководитель получит персональную ссылку на почту и самостоятельно создаст пароль при входе.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-amber-400/30 hover:bg-amber-400/10 cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl border border-red-400/45 bg-red-500/15 text-red-700 dark:text-red-200 text-sm flex items-start gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {createdResult && (
          <div
            className={`p-4 rounded-2xl border space-y-2.5 text-sm ${
              isLight
                ? 'border-amber-700/40 bg-amber-100/50 text-amber-950'
                : 'border-[#E7C768]/45 bg-amber-400/10 text-[#F4EE8E]'
            }`}
          >
            <div className="font-bold">
              {createdResult.emailSent
                ? 'Приглашение успешно отправлено на почту!'
                : `Приглашение создано (письмо не отправлено: ${createdResult.emailError || 'проверьте SMTP'}).`}
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                readOnly
                value={createdResult.inviteUrl}
                className={`${inputClass} font-mono flex-1`}
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 font-bold text-sm flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                <span>{copied ? 'Скопировано' : 'Копировать'}</span>
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          <div>
            <label className="block font-bold mb-1">Рабочий E-mail *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="colleague@company.ru"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">ФИО (необязательно)</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Иванов Иван"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block font-bold mb-1">Роль в компании</label>
              <select
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE';
                  setRole(nextRole);
                  if (position === 'Специалист' && nextRole === 'MANAGER') setPosition('Руководитель отдела');
                  if (position === 'Руководитель отдела' && nextRole === 'EMPLOYEE') setPosition('Специалист');
                }}
                className={inputClass}
              >
                <option value="EMPLOYEE" className={isLight ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#1A0F02] text-white'}>
                  Сотрудник
                </option>
                <option value="MANAGER" className={isLight ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#1A0F02] text-white'}>
                  Руководитель отдела
                </option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold mb-1">Должность</label>
              <input
                type="text"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="Например: Менеджер продаж"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block font-bold mb-1">Отдел / подразделение</label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className={inputClass}
              >
                <option value="" className={isLight ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#1A0F02] text-white'}>
                  Флагман (Штаб)
                </option>
                {(departments || []).map((d: any) => (
                  <option
                    key={d.id}
                    value={d.id}
                    className={isLight ? 'bg-[#FFFBF5] text-amber-950' : 'bg-[#1A0F02] text-white'}
                  >
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2.5 rounded-xl border text-sm font-bold cursor-pointer ${
                isLight
                  ? 'border-amber-700/35 text-amber-950 hover:bg-amber-200/40'
                  : 'border-[#E7C768]/35 text-amber-200 hover:bg-white/5'
              }`}
            >
              Закрыть
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 border border-amber-300 font-black text-sm shadow-md hover:brightness-110 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
              <span>{isSubmitting ? 'Отправка...' : 'Отправить приглашение'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
