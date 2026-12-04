import { normalizeCompanyId, normalizeStatus } from "./normalize";

let migrationsCompleted = false;

export async function ensureCoreMigrations(db: any) {
  if (migrationsCompleted) return;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS company_invitations (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        director_id TEXT,
        email TEXT NOT NULL,
        name TEXT,
        position TEXT,
        role TEXT DEFAULT 'EMPLOYEE',
        department_id TEXT,
        token TEXT UNIQUE NOT NULL,
        status TEXT DEFAULT 'pending',
        invited_by TEXT,
        accepted_by TEXT,
        accepted_at TIMESTAMP,
        expires_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS telegram_saved_chats (
        id TEXT PRIMARY KEY,
        company_id TEXT,
        director_id TEXT,
        chat_id TEXT NOT NULL,
        title TEXT,
        type TEXT DEFAULT 'group',
        username TEXT,
        bot_present INTEGER DEFAULT 1,
        bot_status TEXT DEFAULT 'member',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `).catch(() => {});

    const safeAlterStatements = [
      `ALTER TABLE employees ADD COLUMN IF NOT EXISTS user_id TEXT`,
      `ALTER TABLE employees ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active'`,
      `ALTER TABLE employees ADD COLUMN IF NOT EXISTS dismissed_at TEXT`,
      `ALTER TABLE employees ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active'`,
      `ALTER TABLE companies ADD COLUMN IF NOT EXISTS active_seats INTEGER DEFAULT 1`,
      `ALTER TABLE telegram_saved_chats ADD COLUMN IF NOT EXISTS director_id TEXT`,
      `ALTER TABLE telegram_routing_rules ADD COLUMN IF NOT EXISTS director_id TEXT`,
      `ALTER TABLE task_routing_rules ADD COLUMN IF NOT EXISTS director_id TEXT`,
    ];
    for (const stmt of safeAlterStatements) {
      await db.exec(stmt).catch(() => {});
    }

    // Backfill user_id from matching users where missing
    await db
      .run(
        `UPDATE employees SET user_id = id WHERE (user_id IS NULL OR user_id = '') AND EXISTS (SELECT 1 FROM users u WHERE u.id = employees.id)`
      )
      .catch(() => {});

    // PostgreSQL dual-case column synchronization triggers for tasks and projects
    await db
      .exec(`
        CREATE OR REPLACE FUNCTION fn_sync_tasks_case_cols() RETURNS TRIGGER AS $$
        BEGIN
          IF NEW."projectId" IS NULL AND NEW.projectid IS NOT NULL THEN NEW."projectId" := NEW.projectid; END IF;
          IF NEW.projectid IS NULL AND NEW."projectId" IS NOT NULL THEN NEW.projectid := NEW."projectId"; END IF;

          IF NEW."executorId" IS NULL AND NEW.executorid IS NOT NULL THEN NEW."executorId" := NEW.executorid; END IF;
          IF NEW.executorid IS NULL AND NEW."executorId" IS NOT NULL THEN NEW.executorid := NEW."executorId"; END IF;

          IF NEW."executorName" IS NULL AND NEW.executorname IS NOT NULL THEN NEW."executorName" := NEW.executorname; END IF;
          IF NEW.executorname IS NULL AND NEW."executorName" IS NOT NULL THEN NEW.executorname := NEW."executorName"; END IF;

          IF NEW."executorRole" IS NULL AND NEW.executorrole IS NOT NULL THEN NEW."executorRole" := NEW.executorrole; END IF;
          IF NEW.executorrole IS NULL AND NEW."executorRole" IS NOT NULL THEN NEW.executorrole := NEW."executorRole"; END IF;

          IF NEW."deadLine" IS NULL AND NEW.deadline IS NOT NULL THEN NEW."deadLine" := NEW.deadline; END IF;
          IF NEW.deadline IS NULL AND NEW."deadLine" IS NOT NULL THEN NEW.deadline := NEW."deadLine"; END IF;

          IF NEW."startDate" IS NULL AND NEW.startdate IS NOT NULL THEN NEW."startDate" := NEW.startdate; END IF;
          IF NEW.startdate IS NULL AND NEW."startDate" IS NOT NULL THEN NEW.startdate := NEW."startDate"; END IF;

          IF NEW."createdAt" IS NULL AND NEW.createdat IS NOT NULL THEN NEW."createdAt" := NEW.createdat; END IF;
          IF NEW.createdat IS NULL AND NEW."createdAt" IS NOT NULL THEN NEW.createdat := NEW."createdAt"; END IF;

          IF NEW."updatedAt" IS NULL AND NEW.updatedat IS NOT NULL THEN NEW."updatedAt" := NEW.updatedat; END IF;
          IF NEW.updatedat IS NULL AND NEW."updatedAt" IS NOT NULL THEN NEW.updatedat := NEW."updatedAt"; END IF;

          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS trg_sync_tasks_case_cols ON tasks;
        CREATE TRIGGER trg_sync_tasks_case_cols
        BEFORE INSERT OR UPDATE ON tasks
        FOR EACH ROW EXECUTE FUNCTION fn_sync_tasks_case_cols();
      `)
      .catch((err: any) => console.warn("tasks trigger setup skipped:", err?.message || err));

    await db
      .exec(`
        CREATE OR REPLACE FUNCTION fn_sync_projects_case_cols() RETURNS TRIGGER AS $$
        BEGIN
          IF NEW."createdAt" IS NULL AND NEW.createdat IS NOT NULL THEN NEW."createdAt" := NEW.createdat; END IF;
          IF NEW.createdat IS NULL AND NEW."createdAt" IS NOT NULL THEN NEW.createdat := NEW."createdAt"; END IF;

          IF NEW."updatedAt" IS NULL AND NEW.updatedat IS NOT NULL THEN NEW."updatedAt" := NEW.updatedat; END IF;
          IF NEW.updatedat IS NULL AND NEW."updatedAt" IS NOT NULL THEN NEW.updatedat := NEW."updatedAt"; END IF;

          IF NEW."startDate" IS NULL AND NEW.startdate IS NOT NULL THEN NEW."startDate" := NEW.startdate; END IF;
          IF NEW.startdate IS NULL AND NEW."startDate" IS NOT NULL THEN NEW.startdate := NEW."startDate"; END IF;

          IF NEW."endDate" IS NULL AND NEW.enddate IS NOT NULL THEN NEW."endDate" := NEW.enddate; END IF;
          IF NEW.enddate IS NULL AND NEW."endDate" IS NOT NULL THEN NEW.enddate := NEW."endDate"; END IF;

          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS trg_sync_projects_case_cols ON projects;
        CREATE TRIGGER trg_sync_projects_case_cols
        BEFORE INSERT OR UPDATE ON projects
        FOR EACH ROW EXECUTE FUNCTION fn_sync_projects_case_cols();
      `)
      .catch((err: any) => console.warn("projects trigger setup skipped:", err?.message || err));

    // Synchronize existing rows once for dual-case consistency
    await db
      .run(
        `UPDATE tasks SET
          "projectId" = COALESCE("projectId", projectid),
          projectid = COALESCE(projectid, "projectId"),
          "executorId" = COALESCE("executorId", executorid),
          executorid = COALESCE(executorid, "executorId"),
          "executorName" = COALESCE("executorName", executorname),
          executorname = COALESCE(executorname, "executorName"),
          "executorRole" = COALESCE("executorRole", executorrole),
          executorrole = COALESCE(executorrole, "executorRole"),
          "deadLine" = COALESCE("deadLine", deadline),
          deadline = COALESCE(deadline, "deadLine")
        WHERE "projectId" IS NULL OR projectid IS NULL OR "executorId" IS NULL OR executorid IS NULL OR "deadLine" IS NULL OR deadline IS NULL`
      )
      .catch(() => {});

    // Safe company-scoped orphan stub deduplication: remove duplicate stub rows lacking email/user_id when a real user row already exists in same company
    try {
      const emps = await db.all(`SELECT id, user_id, company_id, email, name, status FROM employees`);
      const realByCompAndName = new Set<string>();
      for (const e of emps || []) {
        const comp = normalizeCompanyId(e.company_id);
        const hasRealEmail = Boolean(e.email && String(e.email).includes("@"));
        const isLinked = Boolean(e.user_id && String(e.user_id) !== String(e.id));
        if ((hasRealEmail || isLinked) && normalizeStatus(e.status) !== "dismissed" && e.name) {
          realByCompAndName.add(`${comp}::${String(e.name).trim().toLowerCase()}`);
        }
      }
      for (const e of emps || []) {
        const comp = normalizeCompanyId(e.company_id);
        const isStub = !e.email && (!e.user_id || String(e.user_id) === String(e.id)) && String(e.id).startsWith("emp-");
        if (isStub && e.name && realByCompAndName.has(`${comp}::${String(e.name).trim().toLowerCase()}`)) {
          await db.run(`DELETE FROM employees WHERE id = ?`, [e.id]).catch(() => {});
        }
      }
    } catch {}

    migrationsCompleted = true;
  } catch (err) {
    console.warn("ensureCoreMigrations warning:", err);
  }
}
