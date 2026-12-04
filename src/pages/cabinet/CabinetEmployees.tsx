import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Shield, X, Mail, Sparkles, UserCheck, RefreshCw
} from 'lucide-react';
import { UserProfile, UserRole } from '../../types';
import { CompanyHeaderNav } from '../../components/ship/CompanyHeaderNav';
import { EmployeeEditModal, EmployeeData } from '../../components/employees/EmployeeEditModal';
import { CascadeDismissModal } from '../../components/employees/offboarding/CascadeDismissModal';
import { OffboardingJobsPanel } from '../../components/employees/OffboardingJobsPanel';
import { InviteEmployeeModal } from '../../components/employees/invites/InviteEmployeeModal';
import { PendingInvitesCard, CompanyInvitationItem } from '../../components/employees/invites/PendingInvitesCard';
import {
  filterActiveEmployees,
  isDismissedEmployee,
  normalizeEmployeeStatus,
} from '../../utils/filters/employeeFilters';

interface CabinetEmployeesProps {
  currentUser: UserProfile | null;
  mockEmployees: UserProfile[];
  setMockEmployees: (val: UserProfile[]) => void;
  departments: any[];
  saveStateToServer: (updated: any) => void;
  company: any;
  templates: any;
  reports: any;
  transactions: any;
  notifications: any;
  tariff: any;
  crmCompanies: any;
  triggerAI?: (prompt: string, sys: string, cb: (text: string) => void, mascot?: any) => void;
  onNavigate?: (path: string) => void;
}

export function translateRole(role: string): string {
  if (role === 'SUPER_ADMIN') return 'Супер-Администратор';
  if (role === 'DIRECTOR') return 'Директор';
  if (role === 'ADMIN') return 'Администратор';
  if (role === 'MANAGER') return 'Руководитель';
  if (role === 'EMPLOYEE') return 'Сотрудник';
  return role || 'Сотрудник';
}

export default function CabinetEmployees({
  currentUser,
  mockEmployees,
  setMockEmployees,
  departments,
  company,
  triggerAI,
  onNavigate
}: CabinetEmployeesProps) {
  const [selectedEmpForModal, setSelectedEmpForModal] = useState<EmployeeData | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [dbEmployeesList, setDbEmployeesList] = useState<EmployeeData[]>([]);
  const [invitationsList, setInvitationsList] = useState<CompanyInvitationItem[]>([]);
  const [dbDepartments, setDbDepartments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'active' | 'paused' | 'dismissed' | 'all'>('active');

  const [statusActionModal, setStatusActionModal] = useState<{
    isOpen: boolean;
    emp: any;
    action: 'pause' | 'resume' | 'dismiss' | 'restore';
    title: string;
    description: string;
    warningNote?: string;
  } | null>(null);
  const [isProcessingStatus, setIsProcessingStatus] = useState(false);
  const [cascadeDismissEmp, setCascadeDismissEmp] = useState<any | null>(null);
  const [offboardRefreshSignal, setOffboardRefreshSignal] = useState(0);

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://ii-rr.ru';
  const directorRefId = currentUser?.director_id || currentUser?.id || '91827364501';

  const [empInviteUrl, setEmpInviteUrl] = useState<string>(`${currentOrigin}/invite?${directorRefId}&role=employer`);
  const [mgrInviteUrl, setMgrInviteUrl] = useState<string>(`${currentOrigin}/invite?${directorRefId}&role=manager`);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const origin = window.location.origin;
      const id = currentUser?.director_id || currentUser?.id || '91827364501';
      setEmpInviteUrl(`${origin}/invite?${id}&role=employer`);
      setMgrInviteUrl(`${origin}/invite?${id}&role=manager`);
    }
  }, [currentUser?.id, currentUser?.director_id]);

  const isLight = typeof window !== 'undefined' && document.documentElement.classList.contains('light');
  const [statusActionError, setStatusActionError] = useState<string | null>(null);

  const effectiveCompanyId = currentUser?.company_id || company?.id || (currentUser?.director_id ? `com-${currentUser.director_id}` : (currentUser?.id ? `com-${currentUser.id}` : 'flagship-main'));
  const effectiveDirectorId = currentUser?.director_id || currentUser?.id || '';

  const loadDepartmentsFromDb = async () => {
    try {
      if (!effectiveCompanyId) {
        setDbDepartments([]);
        return;
      }
      const res = await fetch(`/api/departments?company_id=${encodeURIComponent(effectiveCompanyId)}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.departments)) {
          setDbDepartments(json.departments);
        }
      }
    } catch (e) {
      console.warn('Failed to load departments in employees view:', e);
    }
  };

  const loadInvitationsFromDb = async () => {
    try {
      const qs = new URLSearchParams({
        company_id: effectiveCompanyId,
        director_id: effectiveDirectorId,
      });
      const res = await fetch(`/api/invitations?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.invitations)) {
          setInvitationsList(json.invitations);
        }
      }
    } catch (e) {
      console.warn('Failed to load invitations:', e);
    }
  };

  const loadEmployeesFromDb = async () => {
    try {
      setIsLoading(true);
      const uId = currentUser?.id || '';
      const queryParams = new URLSearchParams({
        company_id: effectiveCompanyId,
        director_id: effectiveDirectorId,
        user_id: uId,
        include_dismissed: 'true',
      });
      const res = await fetch(`/api/employees?${queryParams.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.employees)) {
          setDbEmployeesList(json.employees);
          const mapped: UserProfile[] = json.employees.map((e: any) => ({
            id: e.id,
            user_id: e.user_id,
            status: normalizeEmployeeStatus(e.status),
            name: e.name || 'Сотрудник',
            email: e.email || `${e.id}@company.local`,
            role: (e.role as UserRole) || UserRole.EMPLOYEE,
            position: e.position || 'Специалист',
            telegramHandle: e.telegram_handle || '',
            duties: typeof e.duties === 'string' ? JSON.parse(e.duties || '[]') : (e.duties || []),
            referralCode: e.id,
            bonusesEarned: 0,
            invitedUsersCount: 0,
            department_id: e.department_id,
            company_id: e.company_id || effectiveCompanyId,
          } as any));
          // Global pickers/dropdowns across the app receive ONLY non-dismissed staff
          setMockEmployees(filterActiveEmployees(mapped));
        }
      }
    } catch (e) {
      console.error('Failed to load employees:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadEmployeesFromDb();
    loadDepartmentsFromDb();
    loadInvitationsFromDb();

    const handleDbUpdated = () => {
      loadEmployeesFromDb();
      loadDepartmentsFromDb();
      loadInvitationsFromDb();
    };

    window.addEventListener('db-employees-updated', handleDbUpdated);
    window.addEventListener('db-departments-updated', handleDbUpdated);
    window.addEventListener('db-updated', handleDbUpdated);
    return () => {
      window.removeEventListener('db-employees-updated', handleDbUpdated);
      window.removeEventListener('db-departments-updated', handleDbUpdated);
      window.removeEventListener('db-updated', handleDbUpdated);
    };
  }, [currentUser?.id, currentUser?.company_id]);

  const getEmployeeDepartmentNames = (deptIdStr?: string | null) => {
    if (!deptIdStr || deptIdStr === 'flagship' || deptIdStr === 'flagship-main') {
      return 'Флагман (Штаб)';
    }
    const allDepts = dbDepartments.length > 0 ? dbDepartments : departments;
    const ids = String(deptIdStr).split(',').map(s => s.trim()).filter(Boolean);
    const names = ids.map(id => {
      if (id === 'flagship' || id === 'flagship-main') return 'Флагман';
      const found = allDepts.find(d =>
        d.id === id ||
        d.id === `dept-${id}` ||
        d.id === `sub-${id}` ||
        d.id.replace(/^(dept|sub)-/, '') === id.replace(/^(dept|sub)-/, '')
      );
      if (found) {
        const isSub = found.type === 'subdepartment' || String(found.id).startsWith('sub-');
        return `${isSub ? '↳ ' : ''}${found.name}`;
      }
      return id;
    });
    return names.length > 0 ? names.join(', ') : 'Флагман (Штаб)';
  };

  const handleOpenEdit = (emp: any) => {
    setSelectedEmpForModal({
      id: emp.id,
      company_id: emp.company_id || effectiveCompanyId,
      department_id: emp.department_id || null,
      name: emp.name || '',
      email: emp.email || '',
      phone: emp.phone || '',
      role: emp.role || UserRole.EMPLOYEE,
      position: emp.position || '',
      telegram_handle: emp.telegramHandle || emp.telegram_handle || '',
      telegramHandle: emp.telegramHandle || emp.telegram_handle || '',
      telegram_id: emp.telegram_id || '',
      duties: emp.duties || [],
      protalk_notes: emp.protalk_notes || '',
      status: normalizeEmployeeStatus(emp.status),
    });
    setIsModalOpen(true);
  };

  const handleSaveFromModal = async () => {
    await loadEmployeesFromDb();
    setIsModalOpen(false);
  };

  const handleDeleteFromModal = async () => {
    await loadEmployeesFromDb();
    setIsModalOpen(false);
  };

  const handleCopyLink = (url: string, label: string) => {
    navigator.clipboard.writeText(url);
    setCopyFeedback(`${label} скопирована в буфер!`);
    setTimeout(() => setCopyFeedback(null), 3000);
  };

  const handleExecuteStatusAction = async () => {
    if (!statusActionModal?.emp?.id) return;
    setIsProcessingStatus(true);
    setStatusActionError(null);
    const { emp, action } = statusActionModal;
    try {
      const res = await fetch(`/api/employees/${encodeURIComponent(emp.id)}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_id: emp.company_id || effectiveCompanyId }),
      });
      const data = await res.json();
      if (data.success) {
        await loadEmployeesFromDb();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('db-employees-updated'));
          window.dispatchEvent(new CustomEvent('db-updated'));
        }
        setStatusActionModal(null);
      } else {
        setStatusActionError(data.error || 'Ошибка при изменении статуса сотрудника');
      }
    } catch (e: any) {
      setStatusActionError('Ошибка соединения: ' + e.message);
    } finally {
      setIsProcessingStatus(false);
    }
  };

  const openStatusModal = (emp: any, action: 'pause' | 'resume' | 'dismiss' | 'restore') => {
    setStatusActionError(null);
    const empName = emp.name || 'Сотрудник';
    if (action === 'pause') {
      setStatusActionModal({
        isOpen: true,
        emp,
        action: 'pause',
        title: 'Поставить сотрудника на паузу?',
        description: `Сотрудник ${empName} будет временно переведен в статус «На паузе». Он не сможет сдавать рапорты и получать задачи в боте.`,
        warningNote: 'Рабочее место будет исключено из расчета тарифа на следующий период.'
      });
    } else if (action === 'resume') {
      setStatusActionModal({
        isOpen: true,
        emp,
        action: 'resume',
        title: 'Снять сотрудника с паузы?',
        description: `Сотрудник ${empName} вернется к активной работе, получит доступ к чек-листам и сдаче отчетов в боте.`,
        warningNote: 'Сотрудник снова будет учитываться как активное рабочее место в тарифе компании.'
      });
    } else if (action === 'dismiss') {
      if (isDismissedEmployee(emp)) return;
      setCascadeDismissEmp(emp);
    } else if (action === 'restore') {
      setStatusActionModal({
        isOpen: true,
        emp,
        action: 'restore',
        title: 'Восстановить сотрудника в штат?',
        description: `Сотрудник ${empName} будет восстановлен в активном штате компании с сохранением прежней истории.`,
        warningNote: 'Сотрудник снова займет рабочее место в корпоративном тарифе.'
      });
    }
  };

  const allEmployees = dbEmployeesList.length > 0 ? dbEmployeesList : (mockEmployees as any[]);

  const statusCounts = useMemo(() => {
    let active = 0;
    let paused = 0;
    let dismissed = 0;
    for (const emp of allEmployees) {
      const st = normalizeEmployeeStatus(emp.status);
      if (st === 'dismissed') dismissed++;
      else if (st === 'paused') paused++;
      else active++;
    }
    return { active, paused, dismissed, all: allEmployees.length };
  }, [allEmployees]);

  const filteredEmployees = useMemo(() => {
    if (statusFilter === 'all') return allEmployees;
    return allEmployees.filter((emp) => {
      const st = normalizeEmployeeStatus(emp.status);
      if (statusFilter === 'dismissed') return st === 'dismissed';
      if (statusFilter === 'paused') return st === 'paused';
      return st !== 'dismissed' && st !== 'paused';
    });
  }, [allEmployees, statusFilter]);

  return (
    <div className="space-y-6 text-sm">
      <CompanyHeaderNav activeView="employees" onNavigate={onNavigate} />

      {/* Main Title Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black flex items-center gap-2 text-amber-950 dark:text-white break-words">
            <UserCheck className="w-6 h-6 text-[#E7C768] shrink-0" />
            <span>Сотрудники, роли и приглашения</span>
          </h2>
          <p className="text-sm text-amber-900/80 dark:text-amber-200/75 mt-1 break-words">
            Приглашайте сотрудников и руководителей по E-mail — каждый сам задает пароль при входе. Управляйте статусами, паузами и восстановлением штата.
          </p>
        </div>
      </div>

      {copyFeedback && (
        <div className="p-3.5 rounded-xl border border-amber-400/40 bg-amber-500/10 text-amber-950 dark:text-amber-200 text-sm font-semibold flex items-center gap-2 shadow">
          <Sparkles className="w-4 h-4 text-[#E7C768] dark:text-[#F4EE8E] shrink-0" />
          <span>{copyFeedback}</span>
        </div>
      )}

      {/* Invite Links Container */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl border transition-all bg-transparent border-amber-400/35 backdrop-blur-md">
          <div className="flex justify-between items-center gap-2 mb-2">
            <span className="text-sm font-bold text-amber-950 dark:text-[#F4EE8E]">
              Общая ссылка для сотрудников
            </span>
            <span className="text-sm px-2.5 py-0.5 rounded-xl font-bold border border-amber-400/35 text-amber-900 dark:text-amber-200">
              Сотрудник
            </span>
          </div>
          <p className="text-sm text-amber-900/75 dark:text-amber-100/75 mb-3 break-words">
            Передайте ссылку сотруднику или используйте персональное приглашение на E-mail ниже.
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              value={empInviteUrl}
              readOnly
              className="flex-1 min-w-0 px-3 py-2 rounded-xl text-sm font-mono outline-none border border-amber-400/35 bg-transparent text-amber-950 dark:text-[#F4EE8E] truncate"
            />
            <button
              type="button"
              onClick={() => handleCopyLink(empInviteUrl, 'Ссылка сотрудника')}
              className="px-3.5 py-2 rounded-xl font-bold text-sm bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] hover:brightness-110 text-amber-950 transition-colors shrink-0 cursor-pointer"
            >
              Скопировать
            </button>
          </div>
        </div>

        <div className="p-4 rounded-2xl border transition-all bg-transparent border-amber-400/35 backdrop-blur-md">
          <div className="flex justify-between items-center gap-2 mb-2">
            <span className="text-sm font-bold text-amber-950 dark:text-[#F4EE8E]">
              Общая ссылка для руководителей
            </span>
            <span className="text-sm px-2.5 py-0.5 rounded-xl font-bold border border-amber-400/35 text-amber-900 dark:text-amber-200">
              Руководитель
            </span>
          </div>
          <p className="text-sm text-amber-900/75 dark:text-amber-100/75 mb-3 break-words">
            Приглашение для руководителей отделов с правами контроля рапортов и задач команды.
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              value={mgrInviteUrl}
              readOnly
              className="flex-1 min-w-0 px-3 py-2 rounded-xl text-sm font-mono outline-none border border-amber-400/35 bg-transparent text-amber-950 dark:text-[#F4EE8E] truncate"
            />
            <button
              type="button"
              onClick={() => handleCopyLink(mgrInviteUrl, 'Ссылка руководителя')}
              className="px-3.5 py-2 rounded-xl font-bold text-sm bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] hover:brightness-110 text-amber-950 transition-colors shrink-0 cursor-pointer"
            >
              Скопировать
            </button>
          </div>
        </div>
      </div>

      {/* Pending Email Invitations */}
      <PendingInvitesCard
        invitations={invitationsList}
        theme={isLight ? 'light' : 'dark'}
        onChanged={loadInvitationsFromDb}
      />

      {/* Employees Registry */}
      <div className="p-4 sm:p-5 rounded-2xl border overflow-hidden shadow-xl space-y-4 bg-transparent border-[#E7C768]/45 backdrop-blur-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-amber-950 dark:text-[#F4EE8E]">Реестр сотрудников компании</h3>
            <p className="text-sm text-amber-900/75 dark:text-amber-200/75 break-words">
              Кликните на строку сотрудника для редактирования ролей, отделов и обязанностей.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsInviteModalOpen(true)}
              className="px-4 py-2.5 rounded-xl font-bold text-sm bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 border border-amber-300 hover:brightness-110 active:scale-95 transition-all cursor-pointer flex items-center gap-2 shadow-md"
            >
              <Mail className="w-4 h-4" />
              <span>Пригласить по E-mail</span>
            </button>
            <button
              type="button"
              onClick={() => {
                loadEmployeesFromDb();
                loadInvitationsFromDb();
              }}
              className="p-2.5 rounded-xl border border-amber-400/35 text-amber-900 dark:text-[#F4EE8E] hover:bg-amber-400/10 transition-colors cursor-pointer"
              title="Обновить список"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Status Filter Bubble Pills (wraps cleanly on mobile, no horizontal scroll) */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'active' as const, label: `Активные (${statusCounts.active})` },
            { id: 'paused' as const, label: `На паузе (${statusCounts.paused})` },
            { id: 'dismissed' as const, label: `Уволенные (${statusCounts.dismissed})` },
            { id: 'all' as const, label: `Все (${statusCounts.all})` },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-2 rounded-2xl border text-sm font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#F4EE8E] via-[#E7C768] to-[#D99E41] text-amber-950 border-amber-300 shadow-sm'
                    : isLight
                    ? 'bg-transparent border-amber-900/30 text-amber-950 hover:bg-amber-200/30'
                    : 'bg-transparent border-amber-400/35 text-[#F4EE8E] hover:bg-amber-400/10'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Responsive Cards on Mobile + Table on Desktop */}
        {filteredEmployees.length === 0 ? (
          <div className="p-6 rounded-2xl border border-amber-400/25 text-center text-sm text-amber-900/80 dark:text-amber-200/80">
            В выбранной категории пока нет сотрудников.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {filteredEmployees.map((emp) => {
                const deptName = getEmployeeDepartmentNames(emp.department_id);
                const empStatus = normalizeEmployeeStatus(emp.status);
                const isPaused = empStatus === 'paused';
                const isDismissed = empStatus === 'dismissed';
                const isDir = emp.role === 'DIRECTOR' || emp.role === 'SUPER_ADMIN';

                return (
                  <div
                    key={emp.id}
                    onClick={() => handleOpenEdit(emp)}
                    className="p-4 rounded-2xl border border-amber-400/35 bg-transparent space-y-3 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className={`text-sm font-bold break-words ${isDismissed ? 'line-through opacity-70' : ''} text-amber-950 dark:text-white`}>
                          {emp.name || 'Без имени'}
                        </div>
                        <div className="text-sm text-amber-900/80 dark:text-amber-200/80 break-words">
                          {emp.position || 'Специалист'} · {translateRole(emp.role)}
                        </div>
                        <div className="text-sm text-amber-900/75 dark:text-amber-300/80 break-words mt-0.5">
                          {deptName}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-xl text-sm font-bold border border-amber-400/40 shrink-0 text-amber-950 dark:text-[#F4EE8E]">
                        {isDismissed ? 'Уволен' : isPaused ? 'На паузе' : 'Активен'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      {isDismissed ? (
                        <>
                          <button
                            type="button"
                            disabled
                            className="px-3 py-1.5 rounded-xl text-sm font-semibold border border-amber-400/20 text-amber-900/50 dark:text-amber-200/40 opacity-60 cursor-not-allowed"
                          >
                            Уволен
                          </button>
                          <button
                            type="button"
                            onClick={() => openStatusModal(emp, 'restore')}
                            className="px-3 py-1.5 rounded-xl text-sm font-bold bg-gradient-to-r from-[#F4EE8E] to-[#D99E41] text-amber-950 cursor-pointer"
                          >
                            Восстановить
                          </button>
                        </>
                      ) : isPaused ? (
                        <button
                          type="button"
                          onClick={() => openStatusModal(emp, 'resume')}
                          className="px-3 py-1.5 rounded-xl text-sm font-bold border border-amber-400/40 text-amber-950 dark:text-[#F4EE8E] cursor-pointer"
                        >
                          Возобновить
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openStatusModal(emp, 'pause')}
                            className="px-3 py-1.5 rounded-xl text-sm font-semibold border border-amber-400/35 text-amber-950 dark:text-amber-200 cursor-pointer"
                          >
                            Пауза
                          </button>
                          {!isDir && (
                            <button
                              type="button"
                              onClick={() => openStatusModal(emp, 'dismiss')}
                              className="px-3 py-1.5 rounded-xl text-sm font-semibold border border-red-500/40 text-red-500 dark:text-red-400 cursor-pointer"
                            >
                              Уволить
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(emp)}
                        className="px-3 py-1.5 rounded-xl text-sm font-bold border border-amber-400/40 text-amber-950 dark:text-[#F4EE8E] cursor-pointer"
                      >
                        Редакт. →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-amber-500/30 text-sm font-bold text-amber-900 dark:text-amber-300/85">
                    <th className="py-3 px-3">ФИО сотрудника</th>
                    <th className="py-3 px-3">Статус</th>
                    <th className="py-3 px-3">Должность</th>
                    <th className="py-3 px-3">Роль</th>
                    <th className="py-3 px-3">Отдел</th>
                    <th className="py-3 px-3">Telegram</th>
                    <th className="py-3 px-3 text-center">Задачи/обяз.</th>
                    <th className="py-3 px-3 text-right">Управление</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-500/20 text-sm">
                  {filteredEmployees.map((emp) => {
                    const deptName = getEmployeeDepartmentNames(emp.department_id);

                    let dutiesCount = 0;
                    if (Array.isArray(emp.duties)) {
                      dutiesCount = emp.duties.length;
                    } else if (typeof emp.duties === 'string' && emp.duties.trim()) {
                      try {
                        const parsed = JSON.parse(emp.duties);
                        dutiesCount = Array.isArray(parsed) ? parsed.length : 1;
                      } catch {
                        dutiesCount = emp.duties.split('\n').filter(Boolean).length;
                      }
                    }

                    const empStatus = normalizeEmployeeStatus(emp.status);
                    const isPaused = empStatus === 'paused';
                    const isDismissed = empStatus === 'dismissed';
                    const isDir = emp.role === 'DIRECTOR' || emp.role === 'SUPER_ADMIN';

                    return (
                      <tr
                        key={emp.id}
                        onClick={() => handleOpenEdit(emp)}
                        className="hover:bg-amber-500/10 transition-colors cursor-pointer group"
                      >
                        <td className="py-3.5 px-3 font-bold text-amber-950 dark:text-white group-hover:text-[#E7C768] dark:group-hover:text-[#F4EE8E] transition-colors">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg border border-amber-400/40 bg-amber-500/15 flex items-center justify-center font-bold text-sm shrink-0 text-amber-950 dark:text-[#F4EE8E]">
                              {emp.name ? emp.name.charAt(0).toUpperCase() : 'С'}
                            </div>
                            <span className={`font-semibold break-words ${isDismissed ? 'line-through opacity-70' : ''}`}>
                              {emp.name || 'Без имени'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3">
                          {isPaused ? (
                            <span className="px-2.5 py-0.5 rounded-xl text-sm font-bold border border-amber-500/45 text-amber-700 dark:text-amber-300">
                              На паузе
                            </span>
                          ) : isDismissed ? (
                            <span className="px-2.5 py-0.5 rounded-xl text-sm font-bold border border-red-500/40 text-red-500 dark:text-red-400">
                              Уволен
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-xl text-sm font-bold border border-amber-400/45 text-amber-900 dark:text-[#F4EE8E]">
                              Активен
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-amber-900 dark:text-amber-100 font-medium">{emp.position || 'Специалист'}</td>
                        <td className="py-3.5 px-3">
                          <span className="px-2.5 py-1 rounded-lg border border-amber-400/35 text-sm font-bold text-amber-900 dark:text-[#F4EE8E]">
                            {translateRole(emp.role)}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-amber-900 dark:text-amber-200/90 font-medium">
                          <span className="px-2.5 py-1 rounded-lg border border-amber-400/25">
                            {deptName}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-amber-900 dark:text-[#F4EE8E] font-mono">{emp.telegram_handle || emp.telegramHandle || '—'}</td>
                        <td className="py-3.5 px-3 text-center text-amber-900 dark:text-amber-200/85 font-bold">{dutiesCount}</td>

                        <td className="py-3.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            {isPaused ? (
                              <button
                                type="button"
                                onClick={() => openStatusModal(emp, 'resume')}
                                className="px-2.5 py-1 rounded-lg text-sm font-bold border border-amber-400/40 text-amber-900 dark:text-amber-300 hover:bg-amber-500/15 transition-colors cursor-pointer"
                              >
                                Возобновить
                              </button>
                            ) : isDismissed ? (
                              <>
                                <button
                                  type="button"
                                  disabled
                                  className="px-2.5 py-1 rounded-lg text-sm font-semibold border border-amber-400/20 text-amber-900/50 dark:text-amber-200/40 opacity-60 cursor-not-allowed"
                                  title="Сотрудник уже уволен"
                                >
                                  Уволен
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openStatusModal(emp, 'restore')}
                                  className="px-2.5 py-1 rounded-lg text-sm font-bold border border-[#E7C768]/50 text-amber-950 dark:text-[#F4EE8E] hover:bg-amber-400/15 transition-colors cursor-pointer"
                                  title="Восстановить уволенного сотрудника"
                                >
                                  Восстановить
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openStatusModal(emp, 'pause')}
                                  className="px-2.5 py-1 rounded-lg text-sm font-semibold hover:bg-amber-500/10 text-amber-900 dark:text-amber-300 border border-amber-400/35 transition-colors cursor-pointer"
                                  title="Поставить на паузу"
                                >
                                  Пауза
                                </button>
                                {!isDir && (
                                  <button
                                    type="button"
                                    onClick={() => openStatusModal(emp, 'dismiss')}
                                    className="px-2.5 py-1 rounded-lg text-sm font-semibold hover:bg-red-500/10 text-red-500 dark:text-red-400 border border-red-500/35 transition-colors cursor-pointer"
                                    title="Уволить сотрудника"
                                  >
                                    Уволить
                                  </button>
                                )}
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(emp)}
                              className="text-amber-900 dark:text-[#E7C768] font-bold text-sm hover:underline pl-1 cursor-pointer"
                            >
                              Редакт. →
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Live & Completed Background Cascade Offboarding Jobs */}
      <OffboardingJobsPanel
        companyId={effectiveCompanyId}
        refreshSignal={offboardRefreshSignal}
        onJobUpdated={() => {
          loadEmployeesFromDb();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('db-employees-updated'));
            window.dispatchEvent(new CustomEvent('db-updated'));
          }
        }}
      />

      {/* Custom Translucent Modal for Employee Status Action */}
      {statusActionModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9995] flex items-center justify-center p-4 bg-transparent backdrop-blur-md">
          <div className="relative w-full max-w-md p-6 rounded-3xl border border-amber-400/50 shadow-2xl bg-[#FFFBF5]/90 dark:bg-[#1A0F02]/85 backdrop-blur-xl text-amber-950 dark:text-[#F4EE8E] space-y-4">
            <div className="flex justify-between items-start border-b border-amber-500/20 pb-3">
              <h3 className="text-base font-black text-amber-950 dark:text-[#F4EE8E] flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#E7C768]" />
                <span>{statusActionModal.title}</span>
              </h3>
              <button
                type="button"
                onClick={() => setStatusActionModal(null)}
                className="p-1 rounded-lg text-amber-700 dark:text-amber-400/70 hover:text-amber-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-sm text-amber-950 dark:text-amber-100/90 leading-relaxed">
              {statusActionModal.description}
            </p>

            {statusActionModal.warningNote && (
              <div className="p-3.5 rounded-xl border border-amber-400/35 bg-amber-500/10 text-sm text-amber-950 dark:text-[#F4EE8E] font-medium leading-relaxed">
                <strong>Тариф и доступ:</strong> {statusActionModal.warningNote}
              </div>
            )}

            {statusActionError && (
              <div className="p-3 rounded-xl border border-red-500/50 bg-red-500/15 text-sm font-semibold text-red-500 dark:text-red-300">
                {statusActionError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStatusActionModal(null)}
                disabled={isProcessingStatus}
                className="px-4 py-2.5 rounded-xl text-sm font-bold border border-amber-400/40 text-amber-950 dark:text-amber-300 hover:bg-amber-500/10 transition-colors cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleExecuteStatusAction}
                disabled={isProcessingStatus}
                className="px-5 py-2.5 rounded-xl text-sm font-black bg-gradient-to-r from-[#FFF8B4] via-[#D4AF37] to-[#AA7C11] text-amber-950 border border-amber-300 hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-md disabled:opacity-50"
              >
                {isProcessingStatus ? 'Обработка...' : 'Подтвердить'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Email Invitation Modal */}
      <InviteEmployeeModal
        isOpen={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
        companyId={effectiveCompanyId}
        directorId={effectiveDirectorId}
        invitedBy={currentUser?.id || effectiveDirectorId}
        departments={dbDepartments.length > 0 ? dbDepartments : departments}
        theme={isLight ? 'light' : 'dark'}
        onInvited={loadInvitationsFromDb}
      />

      {/* Unified Employee Edit Modal */}
      <EmployeeEditModal
        isOpen={isModalOpen}
        employee={selectedEmpForModal}
        departments={dbDepartments.length > 0 ? dbDepartments : departments}
        companyName={company?.name || 'Моя Организация'}
        companyId={effectiveCompanyId}
        currentUser={currentUser}
        isLight={isLight}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveFromModal}
        onDelete={handleDeleteFromModal}
        onCascadeDismiss={(emp) => {
          setIsModalOpen(false);
          setCascadeDismissEmp(emp);
        }}
        onRestore={() => {
          loadEmployeesFromDb();
          setIsModalOpen(false);
        }}
        triggerAI={triggerAI}
      />

      {/* Cascading Dismissal & Handover Wizard Modal */}
      <CascadeDismissModal
        isOpen={Boolean(cascadeDismissEmp)}
        employee={cascadeDismissEmp}
        currentUser={currentUser}
        companyId={effectiveCompanyId}
        onClose={() => setCascadeDismissEmp(null)}
        onCompleted={() => {
          setOffboardRefreshSignal((n) => n + 1);
          loadEmployeesFromDb();
          loadInvitationsFromDb();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('db-employees-updated'));
            window.dispatchEvent(new CustomEvent('db-updated'));
          }
        }}
      />
    </div>
  );
}

