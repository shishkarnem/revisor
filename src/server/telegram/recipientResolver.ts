export interface ResolvedCompanyScope {
  canonicalCompanyId: string;
  directorId: string;
  companyName: string;
  isFlagship: boolean;
  aliases: string[];
}

export interface ResolvedDirectorTarget {
  id: string;
  name: string;
  telegramId: string | null;
  usernameLabel: string;
}

export function isFlagshipScope(companyId?: string | null, directorId?: string | null): boolean {
  const cStr = String(companyId || '').trim();
  const cleanComp = cStr.replace(/^com-/, '');
  const dStr = String(directorId || '').trim();
  return (
    cStr === 'flagship-main' ||
    cStr === 'com-91827364501' ||
    cleanComp === '91827364501' ||
    dStr === '91827364501'
  );
}

export function normalizeChatId(
  rawChatId: any,
  ownerUserId?: string | null,
  allowFlagshipOwnerId: boolean = false
): string | null {
  if (rawChatId === undefined || rawChatId === null) return null;
  const trimmed = String(rawChatId).trim();
  if (
    !trimmed ||
    trimmed === '{employee_tg}' ||
    trimmed.toLowerCase() === 'null' ||
    trimmed.toLowerCase() === 'undefined'
  ) {
    return null;
  }
  // Protect flagship superadmin personal Telegram ID (169262990) from stale E2E/other-tenant records
  if (trimmed === '169262990' && !allowFlagshipOwnerId && String(ownerUserId || '') !== '91827364501') {
    return null;
  }
  return trimmed;
}

/**
 * Normalizes a Telegram username/handle to a strictly single-@ string (`@username`).
 * Never returns numeric Telegram IDs, raw database IDs, or double `@@`.
 */
export function formatTelegramUsername(record: any, fallback: string = 'не указан'): string {
  const candidates: any[] =
    typeof record === 'string'
      ? [record]
      : record && typeof record === 'object'
        ? [
            record.resolved_tg_username,
            record.telegram_handle,
            record.telegramHandle,
            record.telegramhandle,
            record.username,
            record.tg_username,
          ]
        : [];

  for (const raw of candidates) {
    if (raw === undefined || raw === null) continue;
    let s = String(raw).trim();
    if (!s) continue;
    const lower = s.toLowerCase();
    if (
      lower === 'null' ||
      lower === 'undefined' ||
      lower === 'не указан' ||
      lower === 'не привязан' ||
      lower === '—' ||
      lower === '-'
    ) {
      continue;
    }
    s = s.replace(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\//i, '').split(/[/?#]/)[0].trim();
    s = s.replace(/^@+/, '').trim();
    if (!s) continue;
    // Skip email addresses and numeric IDs (user requested @username, not numeric ID)
    if (s.includes('@') || /^\d+$/.test(s)) continue;
    return `@${s}`;
  }

  return fallback;
}

/**
 * Formats an employee/executor display label with `@username` (single `@`, never numeric ID).
 */
export function formatNameWithUsername(displayName: any, record?: any): string {
  const rawName = String(displayName || record?.name || '').trim();
  const safeName =
    rawName && !/^\d{5,}$/.test(rawName) && rawName.toLowerCase() !== 'null' && rawName.toLowerCase() !== 'undefined'
      ? rawName
      : (record?.name && !/^\d{5,}$/.test(String(record.name).trim()) ? String(record.name).trim() : 'Сотрудник');

  const tgUsername = formatTelegramUsername(record, '');
  if (!tgUsername) return safeName;
  if (safeName.toLowerCase().includes(tgUsername.toLowerCase())) return safeName;
  return `${safeName} (${tgUsername})`;
}

/**
 * Resolves strict company & director boundaries without cross-tenant leaks.
 */
export async function resolveCompanyScope(
  db: any,
  rawCompanyId?: string | null,
  rawDirectorId?: string | null
): Promise<ResolvedCompanyScope> {
  const cStr = String(rawCompanyId || '').trim();
  const cleanComp = cStr.replace(/^com-/, '');
  const dStr = String(rawDirectorId || '').trim();

  let compRow: any = null;
  if (cStr || dStr) {
    const lookupKeys = Array.from(
      new Set([cStr, cleanComp ? `com-${cleanComp}` : '', cleanComp, dStr, dStr ? `com-${dStr}` : ''].filter(Boolean))
    );
    if (lookupKeys.length > 0) {
      const ph = lookupKeys.map(() => '?').join(', ');
      compRow = await db
        .get(
          `SELECT id, name, director_id FROM companies
           WHERE id IN (${ph}) OR director_id IN (${ph})
           ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END
           LIMIT 1`,
          [...lookupKeys, ...lookupKeys, cStr || '']
        )
        .catch(() => null);
    }
  }

  const effectiveDirId = String(
    compRow?.director_id && compRow.director_id !== 'system-admin'
      ? compRow.director_id
      : dStr || (cStr === 'flagship-main' ? '91827364501' : '')
  ).trim();

  const isFlagship = isFlagshipScope(cStr || compRow?.id, effectiveDirId);

  const canonicalCompanyId = String(
    compRow?.id ||
      (cStr && cStr !== 'flagship-main'
        ? cStr
        : isFlagship
          ? 'com-91827364501'
          : effectiveDirId
            ? `com-${effectiveDirId}`
            : '')
  ).trim();

  const aliasSet = new Set<string>();
  const addAlias = (val?: string | null) => {
    const v = String(val || '').trim();
    if (!v) return;
    aliasSet.add(v);
    const stripped = v.replace(/^com-/, '');
    if (stripped) {
      aliasSet.add(stripped);
      aliasSet.add(`com-${stripped}`);
    }
  };

  addAlias(cStr);
  addAlias(compRow?.id);
  addAlias(canonicalCompanyId);
  addAlias(effectiveDirId);

  if (isFlagship) {
    aliasSet.add('flagship-main');
    aliasSet.add('com-91827364501');
    aliasSet.add('91827364501');
  } else {
    // Strictly prevent non-flagship aliases from ever including flagship tokens
    aliasSet.delete('flagship-main');
    aliasSet.delete('com-91827364501');
    aliasSet.delete('91827364501');
  }

  return {
    canonicalCompanyId,
    directorId: isFlagship && !effectiveDirId ? '91827364501' : effectiveDirId,
    companyName: String(compRow?.name || '').trim(),
    isFlagship,
    aliases: Array.from(aliasSet).filter(Boolean),
  };
}

/**
 * Resolves the exact director of THIS company and their configured Telegram profile ID (no default 169262990 fallback).
 */
export async function resolveCompanyDirector(
  db: any,
  scope: ResolvedCompanyScope
): Promise<ResolvedDirectorTarget | null> {
  if (!scope.directorId && scope.aliases.length === 0) return null;

  let dirRow: any = null;
  if (scope.directorId) {
    dirRow = await db
      .get(
        `SELECT id, name, telegram_id, username, telegram_handle, "telegramHandle"
         FROM users WHERE id = ? LIMIT 1`,
        [scope.directorId]
      )
      .catch(() => null);
  }

  if (!dirRow && scope.aliases.length > 0) {
    const ph = scope.aliases.map(() => '?').join(', ');
    const allowedRoles = scope.isFlagship
      ? `('DIRECTOR', 'SUPER_ADMIN', 'ADMIN', 'MANAGER')`
      : `('DIRECTOR', 'MANAGER')`;
    dirRow = await db
      .get(
        `SELECT id, name, telegram_id, username, telegram_handle, "telegramHandle"
         FROM users
         WHERE company_id IN (${ph}) AND UPPER(role) IN ${allowedRoles}
         ORDER BY CASE WHEN UPPER(role) = 'DIRECTOR' THEN 0 WHEN UPPER(role) = 'SUPER_ADMIN' THEN 1 ELSE 2 END
         LIMIT 1`,
        scope.aliases
      )
      .catch(() => null);
  }

  let telegramId = dirRow
    ? normalizeChatId(dirRow.telegram_id, dirRow.id, scope.isFlagship)
    : null;

  // Company-specific config row (NEVER 'default' for non-flagship companies)
  if (!telegramId && scope.canonicalCompanyId) {
    const companyConfigKey = `company_${scope.canonicalCompanyId}`;
    const cfg = await db
      .get(`SELECT "adminTelegramId" FROM telegram_bot_config WHERE id = ? LIMIT 1`, [companyConfigKey])
      .catch(() => null);
    telegramId = normalizeChatId(cfg?.adminTelegramId ?? cfg?.admintelegramid, dirRow?.id || scope.directorId, scope.isFlagship);
  }

  // Flagship only fallback if DB user had empty telegram_id
  if (!telegramId && scope.isFlagship) {
    const defCfg = await db
      .get(`SELECT "adminTelegramId" FROM telegram_bot_config WHERE id = 'default' LIMIT 1`)
      .catch(() => null);
    telegramId = normalizeChatId((defCfg?.adminTelegramId ?? defCfg?.admintelegramid) || '169262990', '91827364501', true);
  }

  if (!dirRow && !telegramId) return null;

  return {
    id: String(dirRow?.id || scope.directorId || ''),
    name: String(dirRow?.name || 'Руководитель'),
    telegramId,
    usernameLabel: formatTelegramUsername(dirRow),
  };
}

/**
 * Fetches ONLY active employees strictly belonging to THIS company & director, enriched with users.@username.
 */
export async function resolveCompanyActiveEmployees(
  db: any,
  scope: ResolvedCompanyScope,
  targetEmpIds: string[] = [],
  targetDeptIds: string[] = []
): Promise<any[]> {
  if (scope.aliases.length === 0 && !scope.directorId) {
    return [];
  }

  const ph = scope.aliases.map(() => '?').join(', ');
  const conditions: string[] = [];
  const params: any[] = [];

  if (scope.aliases.length > 0) {
    conditions.push(`e.company_id IN (${ph})`);
    params.push(...scope.aliases);
  }
  if (scope.directorId) {
    conditions.push(`((e.company_id IS NULL OR e.company_id = '') AND e.director_id = ?)`);
    params.push(scope.directorId);
  }

  const rows = await db
    .all(
      `SELECT
         e.id,
         e.user_id,
         e.name,
         e.status,
         e.department_id,
         e.company_id,
         e.director_id,
         COALESCE(NULLIF(e.telegram_id, ''), NULLIF(u.telegram_id, '')) AS telegram_id,
         COALESCE(
           NULLIF(e.username, ''),
           NULLIF(u.username, ''),
           NULLIF(e.telegram_handle, ''),
           NULLIF(e."telegramHandle", ''),
           NULLIF(u.telegram_handle, ''),
           NULLIF(u."telegramHandle", '')
         ) AS resolved_tg_username
       FROM employees e
       LEFT JOIN users u ON u.id = COALESCE(NULLIF(e.user_id, ''), e.id)
       WHERE (${conditions.join(' OR ')})
         AND COALESCE(NULLIF(LOWER(TRIM(e.status)), ''), 'active') = 'active'`,
      params
    )
    .catch(() => []);

  let filtered = (rows || []).filter((e: any) => {
    if (!scope.isFlagship && scope.directorId && e.director_id && String(e.director_id) !== String(scope.directorId)) {
      return false;
    }
    return true;
  });

  if (targetEmpIds.length > 0 && !targetEmpIds.includes('all')) {
    const allowedSet = new Set(targetEmpIds.map(String));
    filtered = filtered.filter(
      (e: any) => allowedSet.has(String(e.id)) || (e.user_id && allowedSet.has(String(e.user_id)))
    );
  } else if (targetDeptIds.length > 0 && !targetDeptIds.includes('all')) {
    const allowedDeptSet = new Set(targetDeptIds.map(String));
    filtered = filtered.filter((e: any) => e.department_id && allowedDeptSet.has(String(e.department_id)));
  }

  const seen = new Set<string>();
  const result: any[] = [];
  for (const e of filtered) {
    const key = String(e.id || '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({
      ...e,
      telegram_id: normalizeChatId(e.telegram_id, e.user_id || e.id, scope.isFlagship),
      telegramUsername: formatTelegramUsername(e),
    });
  }

  return result;
}

export async function loadInactiveEmployeeIdSet(db: any): Promise<Set<string>> {
  const rows = await db
    .all(
      `SELECT id, user_id FROM employees
       WHERE COALESCE(NULLIF(LOWER(TRIM(status)), ''), 'active') != 'active'`
    )
    .catch(() => []);
  const set = new Set<string>();
  for (const r of rows || []) {
    if (r.id) set.add(String(r.id));
    if (r.user_id) set.add(String(r.user_id));
  }
  return set;
}
