import type { Express } from "express";
import { createCompanyInvitation } from "./service";
import {
  hashPassword,
  normalizeCompanyId,
  normalizeStatus,
  recalculateActiveSeats,
  verifyPassword,
} from "../employees/normalize";

export function registerInvitationRoutes(app: Express, getDb: () => Promise<any>) {
  // List invitations for a company
  app.get("/api/invitations", async (req, res) => {
    try {
      const db = await getDb();
      const companyId = String(req.query.company_id || req.query.companyId || "").trim();
      const directorId = String(req.query.director_id || req.query.directorId || "").trim();
      if (!companyId && !directorId) {
        return res.json({ success: true, invitations: [] });
      }

      const compNorm = normalizeCompanyId(companyId);
      const cleanDir = directorId || compNorm.replace(/^com-/, "");
      const aliases = Array.from(
        new Set([companyId, compNorm, cleanDir, cleanDir ? `com-${cleanDir}` : ""].filter(Boolean))
      );
      const ph = aliases.map(() => "?").join(", ");

      const rows = await db
        .all(
          `SELECT * FROM company_invitations
           WHERE company_id IN (${ph}) OR director_id IN (${ph})
           ORDER BY created_at DESC`,
          [...aliases, ...aliases]
        )
        .catch(() => []);

      const nowMs = Date.now();
      const invitations = (rows || []).map((inv: any) => {
        if (inv.status === "pending" && inv.expires_at && new Date(inv.expires_at).getTime() < nowMs) {
          return { ...inv, status: "expired" };
        }
        return inv;
      });

      res.json({ success: true, invitations });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Create and email a tokenized invitation
  app.post("/api/invitations", async (req, res) => {
    try {
      const db = await getDb();
      const {
        company_id,
        companyId,
        director_id,
        directorId,
        email,
        name,
        position,
        role,
        department_id,
        departmentId,
        invited_by,
        invitedBy,
        origin,
      } = req.body || {};

      const reqOrigin =
        origin ||
        (req.headers.origin ? String(req.headers.origin) : `${req.protocol}://${req.get("host") || "ii-rr.ru"}`);

      const result = await createCompanyInvitation({
        db,
        companyId: String(company_id || companyId || ""),
        directorId: director_id || directorId || null,
        email: String(email || ""),
        name: String(name || ""),
        position: String(position || ""),
        role: String(role || "EMPLOYEE"),
        departmentId: department_id || departmentId || null,
        invitedBy: invited_by || invitedBy || null,
        origin: reqOrigin,
      });

      if (!result.success) {
        return res.status(result.status || 400).json({ success: false, error: result.error });
      }

      res.json({
        success: true,
        invitation: result.invitation,
        inviteUrl: result.inviteUrl,
        emailSent: result.emailSent,
        emailError: result.emailError,
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Revoke invitation
  app.post("/api/invitations/:id/revoke", async (req, res) => {
    try {
      const db = await getDb();
      const { id } = req.params;
      await db.run(`UPDATE company_invitations SET status = 'revoked' WHERE id = ?`, [id]);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Delete / revoke invitation
  app.delete("/api/invitations/:id", async (req, res) => {
    try {
      const db = await getDb();
      const { id } = req.params;
      await db.run(`DELETE FROM company_invitations WHERE id = ?`, [id]);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Lookup invitation metadata by token
  app.get("/api/invitations/token/:token", async (req, res) => {
    try {
      const db = await getDb();
      const token = String(req.params.token || "").trim();
      if (!token) {
        return res.status(400).json({ success: false, error: "Отсутствует токен приглашения" });
      }

      const inv = await db.get(`SELECT * FROM company_invitations WHERE token = ? LIMIT 1`, [token]);
      if (!inv) {
        return res.status(404).json({ success: false, error: "Приглашение не найдено или недействительно" });
      }

      let status = String(inv.status || "pending").toLowerCase();
      if (status === "pending" && inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
        status = "expired";
        await db.run(`UPDATE company_invitations SET status = 'expired' WHERE id = ?`, [inv.id]).catch(() => {});
      }

      const [comp, inviter, dept, existingUser] = await Promise.all([
        db
          .get(`SELECT id, name FROM companies WHERE id = ? OR director_id = ? LIMIT 1`, [
            inv.company_id,
            inv.director_id || "",
          ])
          .catch(() => null),
        inv.invited_by
          ? db.get(`SELECT name FROM users WHERE id = ? LIMIT 1`, [inv.invited_by]).catch(() => null)
          : Promise.resolve(null),
        inv.department_id
          ? db.get(`SELECT id, name FROM departments WHERE id = ? LIMIT 1`, [inv.department_id]).catch(() => null)
          : Promise.resolve(null),
        db.get(`SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`, [inv.email]).catch(() => null),
      ]);

      res.json({
        success: true,
        invitation: {
          id: inv.id,
          email: inv.email,
          name: inv.name || "",
          position: inv.position || "",
          role: inv.role || "EMPLOYEE",
          departmentId: inv.department_id || null,
          departmentName: dept?.name || null,
          companyId: inv.company_id,
          directorId: inv.director_id || "",
          companyName: comp?.name || "Компания",
          inviterName: inviter?.name || "Руководитель компании",
          status,
          existingUser: Boolean(existingUser?.id),
        },
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Accept invitation & bind employee record exclusively to target company
  app.post("/api/invitations/:token/accept", async (req, res) => {
    try {
      const db = await getDb();
      const token = String(req.params.token || "").trim();
      const { name, phone, password } = req.body || {};

      const inv = await db.get(`SELECT * FROM company_invitations WHERE token = ? LIMIT 1`, [token]);
      if (!inv) {
        return res.status(404).json({ success: false, error: "Приглашение не найдено" });
      }
      if (inv.status !== "pending") {
        return res.status(400).json({ success: false, error: "Приглашение уже использовано или отозвано" });
      }
      if (inv.expires_at && new Date(inv.expires_at).getTime() < Date.now()) {
        await db.run(`UPDATE company_invitations SET status = 'expired' WHERE id = ?`, [inv.id]).catch(() => {});
        return res.status(400).json({ success: false, error: "Срок действия приглашения истек" });
      }

      if (!password || String(password).length < 6) {
        return res.status(400).json({ success: false, error: "Пароль должен содержать минимум 6 символов" });
      }

      const cleanEmail = String(inv.email || "").trim().toLowerCase();
      const existingUser = await db
        .get(`SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1`, [cleanEmail])
        .catch(() => null);

      const compRow = await db
        .get(`SELECT id, name, director_id FROM companies WHERE id = ? OR director_id = ? LIMIT 1`, [
          inv.company_id,
          inv.director_id || "",
        ])
        .catch(() => null);

      const targetCompanyId = compRow?.id || inv.company_id;
      const targetCompanyName = compRow?.name || "Компания";
      const targetDirectorId = compRow?.director_id || inv.director_id || targetCompanyId.replace(/^com-/, "");
      const targetRole = String(inv.role || "EMPLOYEE").toUpperCase();
      const targetPos = inv.position || (targetRole === "MANAGER" ? "Руководитель подразделения" : "Специалист");

      let userId = "";

      if (existingUser) {
        if (existingUser.password && !verifyPassword(String(password), existingUser.password)) {
          return res.status(401).json({
            success: false,
            error: "Неверный пароль от вашего существующего аккаунта.",
          });
        }
        userId = String(existingUser.id);
        await db.run(
          `UPDATE users SET
            status = 'active',
            company_id = ?,
            company = ?,
            director_id = ?,
            department_id = ?,
            role = CASE WHEN role = 'SUPER_ADMIN' THEN 'SUPER_ADMIN' ELSE ? END,
            position = ?,
            last_login = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            targetCompanyId,
            targetCompanyName,
            targetDirectorId,
            inv.department_id || null,
            targetRole,
            targetPos,
            userId,
          ]
        );
      } else {
        const finalName = String(name || inv.name || "").trim();
        if (!finalName) {
          return res.status(400).json({ success: false, error: "Введите ваше имя (ФИО)" });
        }
        userId = (10000000000 + Math.floor(Math.random() * 90000000000)).toString();
        const passwordHash = hashPassword(String(password));
        await db.run(
          `INSERT INTO users (
            id, name, email, password, role, phone, position, status,
            company_id, company, director_id, department_id, referred_by, profile_link, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
          [
            userId,
            finalName,
            cleanEmail,
            passwordHash,
            targetRole,
            String(phone || "").trim() || "+7 (999) 000-00-00",
            targetPos,
            targetCompanyId,
            targetCompanyName,
            targetDirectorId,
            inv.department_id || null,
            targetDirectorId,
            `/cabinet/profile/${userId}`,
          ]
        );
      }

      // Upsert company-scoped membership in `employees` without touching other companies' memberships
      const compNorm = normalizeCompanyId(targetCompanyId);
      const companyEmps = await db
        .all(`SELECT * FROM employees WHERE user_id = ? OR LOWER(COALESCE(email, '')) = ? OR id = ?`, [
          userId,
          cleanEmail,
          userId,
        ])
        .catch(() => []);

      const existingMembership = (companyEmps || []).find(
        (m: any) => normalizeCompanyId(m.company_id) === compNorm
      );

      const finalUserRow = await db.get(`SELECT * FROM users WHERE id = ? LIMIT 1`, [userId]);
      const finalDisplayName = finalUserRow?.name || String(name || inv.name || "Сотрудник").trim();

      if (existingMembership) {
        await db.run(
          `UPDATE employees SET
            user_id = ?,
            director_id = ?,
            department_id = ?,
            name = ?,
            email = ?,
            phone = COALESCE(NULLIF(?, ''), phone),
            role = ?,
            position = ?,
            status = 'active',
            dismissed_at = NULL,
            updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            userId,
            targetDirectorId,
            inv.department_id || null,
            finalDisplayName,
            cleanEmail,
            String(phone || finalUserRow?.phone || "").trim(),
            targetRole,
            targetPos,
            existingMembership.id,
          ]
        );
      } else {
        const empId = `emp-${userId}-${Date.now().toString(36)}`;
        await db.run(
          `INSERT INTO employees (
            id, user_id, company_id, director_id, department_id, name, email, phone,
            role, position, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [
            empId,
            userId,
            targetCompanyId,
            targetDirectorId,
            inv.department_id || null,
            finalDisplayName,
            cleanEmail,
            String(phone || finalUserRow?.phone || "").trim(),
            targetRole,
            targetPos,
          ]
        );
      }

      await db.run(
        `UPDATE company_invitations SET status = 'accepted', accepted_by = ?, accepted_at = CURRENT_TIMESTAMP WHERE id = ?`,
        [userId, inv.id]
      );

      await recalculateActiveSeats(db, targetCompanyId, targetDirectorId);

      // Return user with active company memberships list (never returning password hash)
      const allMemberships = await db
        .all(
          `SELECT e.*, c.name as comp_name, c.director_id as comp_director_id
           FROM employees e
           LEFT JOIN companies c ON (c.id = e.company_id OR c.director_id = e.director_id)
           WHERE e.user_id = ? OR e.id = ? OR LOWER(COALESCE(e.email, '')) = ?
           ORDER BY e.updated_at DESC`,
          [userId, userId, cleanEmail]
        )
        .catch(() => []);

      const activeCompanies = (allMemberships || [])
        .filter((m: any) => normalizeStatus(m.status) !== "dismissed")
        .map((m: any) => ({
          company_id: m.company_id,
          company: m.comp_name || targetCompanyName,
          director_id: m.comp_director_id || m.director_id || targetDirectorId,
          role: m.role || "EMPLOYEE",
          position: m.position || "",
          department_id: m.department_id || null,
        }));

      const { password: _removed, ...safeUser } = finalUserRow || {};
      res.json({
        success: true,
        user: {
          ...safeUser,
          companies: activeCompanies,
        },
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message });
    }
  });
}
