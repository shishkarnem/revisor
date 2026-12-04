export type CanonicalEmployeeStatus = 'active' | 'paused' | 'dismissed';

export function normalizeEmployeeStatus(status?: any): CanonicalEmployeeStatus {
  const s = String(status || 'active').trim().toLowerCase();
  if (s === 'dismissed' || s === 'fired' || s === 'deleted' || s === 'уволен') {
    return 'dismissed';
  }
  if (s === 'paused' || s === 'pause' || s === 'на паузе') {
    return 'paused';
  }
  return 'active';
}

export function isDismissedEmployee(emp: any): boolean {
  if (!emp) return false;
  return normalizeEmployeeStatus(emp.status) === 'dismissed';
}

export function isActiveEmployee(emp: any): boolean {
  if (!emp) return false;
  return !isDismissedEmployee(emp);
}

export function filterActiveEmployees<T extends Record<string, any>>(
  list: T[] = [],
  includeId?: string | null
): T[] {
  if (!Array.isArray(list)) return [];
  const keepId = includeId ? String(includeId).trim() : '';
  return list.filter((emp) => {
    if (!emp) return false;
    if (!isDismissedEmployee(emp)) return true;
    if (keepId && (String(emp.id || '') === keepId || String(emp.user_id || '') === keepId)) {
      return true;
    }
    return false;
  });
}
