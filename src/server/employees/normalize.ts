import crypto from "crypto";

export function normalizeCompanyId(raw?: any): string {
  const val = String(raw || "").trim().toLowerCase();
  if (!val) return "";
  if (val === "flagship-main") return "flagship-main";
  if (val.startsWith("com-")) return val;
  if (/^\d+$/.test(val)) return `com-${val}`;
  return val;
}

export function normalizeStatus(raw?: any): "active" | "paused" | "dismissed" {
  const s = String(raw || "active").trim().toLowerCase();
  if (s === "dismissed" || s === "fired" || s === "deleted" || s === "уволен") {
    return "dismissed";
  }
  if (s === "paused" || s === "pause" || s === "на паузе") {
    return "paused";
  }
  return "active";
}

export function normalizeReportDestinationType(
  raw?: any
): "employee_direct" | "director" | "direct" | "group" | "channel" {
  const v = String(raw || "director").trim().toLowerCase();
  if (v === "employee_direct" || v === "executor_direct" || v === "author") {
    return "employee_direct";
  }
  if (v === "group" || v === "group_chat" || v === "project_chat" || v === "department_chat") {
    return "group";
  }
  if (v === "channel" || v === "channel_chat" || v === "custom_chat" || v === "selected_chat") {
    return "channel";
  }
  if (v === "direct" || v === "specific_employee" || v === "custom_user") {
    return "direct";
  }
  return "director";
}

export function normalizeTaskDestinationType(
  raw?: any
): "employee_direct" | "manager_direct" | "project_chat" | "custom_chat" | "specific_employee" {
  const v = String(raw || "employee_direct").trim().toLowerCase();
  if (v === "director" || v === "director_direct" || v === "manager" || v === "manager_direct") {
    return "manager_direct";
  }
  if (v === "group" || v === "department_chat" || v === "project_chat") {
    return "project_chat";
  }
  if (v === "channel" || v === "selected_chat" || v === "custom_chat") {
    return "custom_chat";
  }
  if (v === "custom_user" || v === "direct" || v === "specific_employee") {
    return "specific_employee";
  }
  return "employee_direct";
}

function safeJsonValue<T>(val: any, fallback: T): T {
  if (val === undefined || val === null) return fallback;
  if (typeof val === "object") return val as T;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return fallback;
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function normalizeProjectRow(raw: any): any {
  if (!raw) return raw;
  const createdAt = raw.createdAt || raw.createdat || raw.created_at || new Date().toISOString();
  const updatedAt = raw.updatedAt || raw.updatedat || raw.updated_at || createdAt;
  const startDate = raw.startDate || raw.startdate || raw.start_date || null;
  const endDate = raw.endDate || raw.enddate || raw.end_date || null;

  return {
    ...raw,
    id: String(raw.id || ""),
    title: String(raw.title || "Проект"),
    prompt: String(raw.prompt || ""),
    status: String(raw.status || "active").toLowerCase(),
    manager: String(raw.manager || "Руководитель"),
    budget: Number(raw.budget || 0),
    createdAt,
    updatedAt,
    startDate,
    endDate,
    company_id: raw.company_id || null,
    director_id: raw.director_id ? String(raw.director_id) : null,
    author_id: raw.author_id ? String(raw.author_id) : null,
    tasks: Array.isArray(raw.tasks) ? raw.tasks.map(normalizeTaskRow) : [],
  };
}

export function normalizeTaskRow(raw: any): any {
  if (!raw) return raw;
  const projectId = String(raw.projectId ?? raw.projectid ?? raw.project_id ?? "");
  const executorId = String(raw.executorId ?? raw.executorid ?? raw.executor_id ?? "");
  const executorName = String(raw.executorName ?? raw.executorname ?? raw.executor_name ?? "Сотрудник");
  const executorRole = String(raw.executorRole ?? raw.executorrole ?? raw.executor_role ?? "Сотрудник");
  const taskTitle = String(raw.taskTitle ?? raw.tasktitle ?? raw.title ?? "Задача");
  const createdAt = raw.createdAt || raw.createdat || raw.created_at || new Date().toISOString();
  const updatedAt = raw.updatedAt || raw.updatedat || raw.updated_at || createdAt;
  const dueDate = raw.dueDate || raw.duedate || raw.due_date || null;

  return {
    ...raw,
    id: String(raw.id || ""),
    projectId,
    executorId,
    executorName,
    executorRole,
    taskTitle,
    title: String(raw.title || taskTitle),
    description: String(raw.description || ""),
    status: String(raw.status || "pending").toLowerCase(),
    priority: String(raw.priority || "medium").toLowerCase(),
    createdAt,
    updatedAt,
    dueDate,
    checklist: safeJsonValue<any[]>(raw.checklist, []),
    attachedFiles: safeJsonValue<any[]>(raw.attachedFiles ?? raw.attachedfiles, []),
    answers: safeJsonValue<any[]>(raw.answers, []),
    submission_formats: safeJsonValue<any[]>(raw.submission_formats, []),
  };
}

export async function recalculateActiveSeats(
  db: any,
  companyId?: string | null,
  directorId?: string | null
): Promise<number> {
  try {
    const compNorm = normalizeCompanyId(companyId);
    const cleanDir = String(directorId || compNorm.replace(/^com-/, "") || "").trim();
    const aliases = Array.from(
      new Set([companyId, compNorm, cleanDir, cleanDir ? `com-${cleanDir}` : ""].filter(Boolean))
    );
    if (aliases.length === 0) return 0;

    const ph = aliases.map(() => "?").join(", ");
    const rows = await db
      .all(
        `SELECT id, user_id, email, status FROM employees WHERE company_id IN (${ph}) OR director_id IN (${ph})`,
        [...aliases, ...aliases]
      )
      .catch(() => []);

    const activeUnique = new Set<string>();
    for (const r of rows || []) {
      if (normalizeStatus(r.status) === "dismissed") continue;
      const key = String(r.user_id || r.email || r.id || "").trim().toLowerCase();
      if (key) activeUnique.add(key);
    }

    const count = activeUnique.size;
    if (compNorm) {
      await db
        .run(`UPDATE companies SET active_seats = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ? OR director_id = ?`, [
          count,
          companyId || compNorm,
          cleanDir,
        ])
        .catch(() => {});
    }
    return count;
  } catch (err) {
    console.warn("recalculateActiveSeats warning:", err);
    return 0;
  }
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plain: string, stored?: string | null): boolean {
  if (!stored) return false;
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    try {
      const actualBuf = crypto.scryptSync(plain, salt, 64);
      const expectedBuf = Buffer.from(expectedHex, "hex");
      if (actualBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(actualBuf, expectedBuf);
    } catch {
      return false;
    }
  }
  return stored === plain;
}
