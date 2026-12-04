import React, { useState } from 'react';
import { Mail, Copy, Check, Trash2, Clock, Ban } from 'lucide-react';

export interface CompanyInvitationItem {
  id: string;
  company_id: string;
  director_id?: string;
  email: string;
  name?: string;
  position?: string;
  role: string;
  department_id?: string | null;
  token: string;
  status: string;
  expires_at?: string;
  created_at?: string;
}

interface PendingInvitesCardProps {
  invitations: CompanyInvitationItem[];
  theme?: 'dark' | 'light';
  onChanged: () => void;
}

export const PendingInvitesCard: React.FC<PendingInvitesCardProps> = ({
  invitations,
  theme = 'dark',
  onChanged,
}) => {
  const isLight = theme === 'light';
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const visibleInvites = (invitations || []).filter((inv) => {
    const st = String(inv.status || 'pending').toLowerCase();
    return st === 'pending' || st === 'expired' || st === 'revoked';
  });

  if (visibleInvites.length === 0) {
    return null;
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ii-rr.ru';

  const handleCopy = (inv: CompanyInvitationItem) => {
    const url = `${origin}/invite?token=${encodeURIComponent(inv.token)}`;
    navigator.clipboard.writeText(url);
    setCopiedId(inv.id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const handleRevoke = async (id: string) => {
    setBusyId(id);
    try {
      await fetch(`/api/invitations/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
      onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await fetch(`/api/invitations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const statusLabel = (st: string) => {
    if (st === 'expired') return 'Срок истек';
    if (st === 'revoked') return 'Отозвано';
    return 'Ожидает принятия';
  };

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border backdrop-blur-xl space-y-3 bg-transparent ${
        isLight ? 'border-amber-700/35 text-amber-950' : 'border-[#E7C768]/40 text-amber-100'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-base font-black text-amber-950 dark:text-[#F4EE8E]">
          <Mail className="w-5 h-5 text-[#E7C768] shrink-0" />
          <span>Отправленные приглашения по E-mail ({visibleInvites.length})</span>
        </div>
      </div>

      <div className="space-y-2.5">
        {visibleInvites.map((inv) => {
          const st = String(inv.status || 'pending').toLowerCase();
          const roleText = String(inv.role || '').toUpperCase() === 'MANAGER' ? 'Руководитель' : 'Сотрудник';
          return (
            <div
              key={inv.id}
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-transparent ${
                isLight ? 'border-amber-700/30' : 'border-[#E7C768]/30'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm break-all text-amber-950 dark:text-white">
                    {inv.email}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-xl border text-sm font-semibold ${
                      st === 'pending'
                        ? 'border-[#E7C768]/50 text-amber-950 dark:text-[#F4EE8E]'
                        : 'border-amber-500/30 opacity-70'
                    }`}
                  >
                    {statusLabel(st)}
                  </span>
                </div>
                <div className="text-sm opacity-80 break-words flex flex-wrap items-center gap-x-2 gap-y-1">
                  {inv.name && <span>{inv.name} ·</span>}
                  <span>{roleText}</span>
                  {inv.position && <span>({inv.position})</span>}
                  {inv.expires_at && (
                    <span className="inline-flex items-center gap-1 opacity-75">
                      <Clock size={13} />
                      до {new Date(inv.expires_at).toLocaleDateString('ru-RU')}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {st === 'pending' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCopy(inv)}
                      className={`px-3 py-2 rounded-xl border text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isLight
                          ? 'border-amber-800/40 text-amber-950 hover:bg-amber-200/40'
                          : 'border-[#E7C768]/40 text-[#F4EE8E] hover:bg-amber-400/10'
                      }`}
                    >
                      {copiedId === inv.id ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedId === inv.id ? 'Скопировано' : 'Ссылка'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyId === inv.id}
                      onClick={() => handleRevoke(inv.id)}
                      className="px-3 py-2 rounded-xl border border-red-400/40 text-red-700 dark:text-red-300 hover:bg-red-500/10 text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Ban size={14} />
                      <span>Отозвать</span>
                    </button>
                  </>
                )}

                {st !== 'pending' && (
                  <button
                    type="button"
                    disabled={busyId === inv.id}
                    onClick={() => handleDelete(inv.id)}
                    className="px-3 py-2 rounded-xl border border-amber-400/35 text-sm font-bold flex items-center gap-1.5 hover:bg-red-500/10 cursor-pointer disabled:opacity-50"
                    title="Удалить запись"
                  >
                    <Trash2 size={14} />
                    <span>Удалить</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
