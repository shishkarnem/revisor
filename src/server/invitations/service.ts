import crypto from "crypto";
import { sendCompanyInviteEmail } from "../../utils/mailer";
import { normalizeCompanyId, normalizeStatus } from "../employees/normalize";

export interface CreateInvitationParams {
  db: any;
  companyId: string;
  directorId?: string | null;
  email: string;
  name?: string;
  position?: string;
  role?: string;
  departmentId?: string | null;
  invitedBy?: string | null;
  origin?: string;
}

export async function createCompanyInvitation(params: CreateInvitationParams) {
  const {
    db,
    companyId,
    directorId,
    email,
    name = "",
    position = "",
    role = "EMPLOYEE",
    departmentId = null,
    invitedBy = null,
    origin = "https://ii-rr.ru",
  } = params;

  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { success: false, status: 400, error: "Укажите корректный рабочий E-mail" };
  }

  const cleanCompanyId = String(companyId || (directorId ? `com-${directorId}` : "flagship-main")).trim();
  const compNorm = normalizeCompanyId(cleanCompanyId);
  const cleanDirId = String(directorId || compNorm.replace(/^com-/, "") || "").trim();

  // Check if user is already an active (non-dismissed) member of THIS company
  const existingEmps = await db
    .all(
      `SELECT id, user_id, email, status, company_id FROM employees WHERE LOWER(COALESCE(email, '')) = ?`,
      [cleanEmail]
    )
    .catch(() => []);

  const alreadyActiveInCompany = (existingEmps || []).some(
    (e: any) =>
      normalizeCompanyId(e.company_id) === compNorm && normalizeStatus(e.status) !== "dismissed"
  );
  if (alreadyActiveInCompany) {
    return {
      success: false,
      status: 409,
      error: "Сотрудник с таким E-mail уже состоит в активном штате вашей компании.",
    };
  }

  // Revoke any previous pending invitation for this email in THIS company
  await db
    .run(
      `UPDATE company_invitations SET status = 'revoked' WHERE company_id = ? AND LOWER(email) = ? AND status = 'pending'`,
      [cleanCompanyId, cleanEmail]
    )
    .catch(() => {});

  const upperRole = String(role || "EMPLOYEE").trim().toUpperCase();
  const safeRole = upperRole === "MANAGER" || upperRole === "DIRECTOR" ? upperRole : "EMPLOYEE";
  const defaultPos = safeRole === "MANAGER" ? "Руководитель подразделения" : "Специалист";
  const finalPosition = String(position || defaultPos).trim();

  const token = crypto.randomBytes(24).toString("hex");
  const id = `inv_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await db.run(
    `INSERT INTO company_invitations (
      id, company_id, director_id, email, name, position, role, department_id,
      token, status, invited_by, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, CURRENT_TIMESTAMP)`,
    [
      id,
      cleanCompanyId,
      cleanDirId || null,
      cleanEmail,
      String(name || "").trim() || null,
      finalPosition,
      safeRole,
      departmentId || null,
      token,
      invitedBy || cleanDirId || null,
      expiresAt,
    ]
  );

  const compRow = await db
    .get(`SELECT name FROM companies WHERE id = ? OR director_id = ? LIMIT 1`, [cleanCompanyId, cleanDirId])
    .catch(() => null);
  const inviterRow = invitedBy
    ? await db.get(`SELECT name FROM users WHERE id = ? LIMIT 1`, [invitedBy]).catch(() => null)
    : null;

  const companyName = compRow?.name || "Наша компания";
  const inviterName = inviterRow?.name || "Руководитель";

  const safeOrigin = /^https?:\/\/[^/\s]+/i.test(String(origin || ""))
    ? String(origin).replace(/\/+$/, "")
    : "https://ii-rr.ru";
  const inviteUrl = `${safeOrigin}/invite?token=${encodeURIComponent(token)}`;

  const mailRes = await sendCompanyInviteEmail({
    recipientEmail: cleanEmail,
    inviteUrl,
    companyName,
    inviterName,
    role: safeRole,
    position: finalPosition,
    recipientName: String(name || "").trim(),
  });

  const invitation = await db.get(`SELECT * FROM company_invitations WHERE id = ?`, [id]);

  return {
    success: true,
    invitation,
    inviteUrl,
    emailSent: mailRes.success,
    emailError: mailRes.error || null,
  };
}
