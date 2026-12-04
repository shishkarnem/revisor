import fs from 'fs';
import os from 'os';
import path from 'path';
import type { PgDbAdapter } from '../../db/initDb';

const DEFAULT_GALLERY_UPLOAD_TOKEN =
  process.env.GALLERY_UPLOAD_TOKEN ||
  'YGdRXHFtX1thYlh3GHAgBmE4OgoKMCBmBSV2EAZdHRk7YWF0EydVHQwvcSk7ahQYaGtdWGtjUgVvAH9YAmk';

const DEFAULT_TELEGRAM_BOT_TOKEN =
  process.env.TELEGRAM_BOT_TOKEN || '8598472380:AAEfgSiqsOJx4mA3Jk5DKYW8AUFgLGV4Sc8';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const MIN_VALID_IMAGE_BYTES = 200;

export function isExternalTelegramAvatarUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const lower = url.trim().toLowerCase();
  if (!lower) return false;
  return (
    lower.includes('t.me/') ||
    lower.includes('telegram.me/') ||
    lower.includes('api.telegram.org/') ||
    lower.includes('telegram.org/') ||
    lower.includes('telesco.pe/')
  );
}

export function isGalleryOrLocalUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const lower = url.trim().toLowerCase();
  if (!lower) return false;
  return (
    lower.includes('file.pro-talk.ru/') ||
    lower.includes('filestore.pro-talk.ru/') ||
    lower.startsWith('/file/') ||
    lower.startsWith('/uploads/')
  );
}

export function isAllowedTelegramAvatarUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 't.me' ||
      host === 'www.t.me' ||
      host === 'telegram.me' ||
      host === 'api.telegram.org' ||
      host === 'telegram.org' ||
      host.endsWith('.t.me') ||
      host.endsWith('.telegram.org') ||
      host.endsWith('.telesco.pe')
    );
  } catch {
    return false;
  }
}

async function getGalleryUploadTokenFromDb(db: PgDbAdapter): Promise<string> {
  try {
    const row = await db.get("SELECT upload_token FROM gallery_config WHERE id = 'default'");
    if (row?.upload_token) return String(row.upload_token);
  } catch {
    // ignore and fall back
  }
  return DEFAULT_GALLERY_UPLOAD_TOKEN;
}

async function getTelegramBotTokenFromDb(db: PgDbAdapter): Promise<string> {
  try {
    const cfg = await db.get("SELECT * FROM telegram_bot_config WHERE id = 'default'");
    if (cfg?.botToken) return String(cfg.botToken);
  } catch {
    // ignore and fall back
  }
  return DEFAULT_TELEGRAM_BOT_TOKEN;
}

async function ensureImagesFolderId(db: PgDbAdapter): Promise<number | null> {
  try {
    const existing = await db.get("SELECT id FROM file_folders WHERE LOWER(name) = LOWER('Картинки') LIMIT 1");
    if (existing?.id) return Number(existing.id);
    const ins = await db.run("INSERT INTO file_folders (name, color) VALUES (?, ?)", ['Картинки', '#F4EE8E']);
    if (ins?.lastID) return Number(ins.lastID);
    const after = await db.get("SELECT id FROM file_folders WHERE LOWER(name) = LOWER('Картинки') LIMIT 1");
    return after?.id ? Number(after.id) : null;
  } catch {
    return null;
  }
}

function parseUploadResponseUrl(rawText: string): string {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') {
      const candidate = parsed.url || parsed.file_url || parsed.link || '';
      if (typeof candidate === 'string' && (candidate.startsWith('https://') || candidate.startsWith('http://'))) {
        return candidate;
      }
    }
    if (typeof parsed === 'string' && (parsed.startsWith('https://') || parsed.startsWith('http://'))) {
      return parsed;
    }
  } catch {
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
      return trimmed.replace(/^"|"$/g, '');
    }
  }
  return '';
}

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  return 'jpg';
}

async function fetchAllowlistedImageBytes(
  initialUrl: string,
  timeoutMs = 5000
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop < 4; hop++) {
    if (!isAllowedTelegramAvatarUrl(currentUrl)) {
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'II-Revisor-AvatarSync/1.0',
        },
      });
      clearTimeout(timer);

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        await resp.body?.cancel().catch(() => {});
        if (!location) return null;
        const resolved = new URL(location, currentUrl).toString();
        if (!isAllowedTelegramAvatarUrl(resolved)) return null;
        currentUrl = resolved;
        continue;
      }

      if (!resp.ok) {
        await resp.body?.cancel().catch(() => {});
        return null;
      }

      const contentType = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!contentType.startsWith('image/')) {
        await resp.body?.cancel().catch(() => {});
        return null;
      }

      const contentLength = Number(resp.headers.get('content-length') || '0');
      if (contentLength > MAX_AVATAR_BYTES) {
        await resp.body?.cancel().catch(() => {});
        return null;
      }

      const arrayBuf = await resp.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length < MIN_VALID_IMAGE_BYTES || buffer.length > MAX_AVATAR_BYTES) {
        return null;
      }

      // Reject Telegram's tiny 1x1 GIF/pixel placeholder even if slightly larger
      if (contentType === 'image/gif' && buffer.length < 512) {
        return null;
      }

      return { buffer, mimeType: contentType || 'image/jpeg' };
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  return null;
}

export async function uploadAvatarBufferToGallery(
  db: PgDbAdapter,
  params: {
    buffer: Buffer;
    mimeType: string;
    filename: string;
    ownerId?: string | null;
  }
): Promise<{ url: string; fileId: number | null; fileKey: string }> {
  const { buffer, mimeType, filename, ownerId } = params;
  const isPng = mimeType.toLowerCase() === 'image/png' || filename.toLowerCase().endsWith('.png');
  const uploadToken = await getGalleryUploadTokenFromDb(db);
  const targetUrl = 'https://file.pro-talk.ru/tgf';

  let uploadedUrl = '';

  const tryRemoteUpload = async (endpoint: string) => {
    const formData = new FormData();
    const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
    formData.append('file', blob, filename);
    const headers: Record<string, string> = { 'X-Upload-Token': uploadToken };
    if (isPng) {
      headers['X-Preserve-Alpha'] = 'true';
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: formData,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) return '';
      const rawUrl = parseUploadResponseUrl(await res.text());
      return rawUrl.replace(/https?:\/\/filestore\.pro-talk\.ru\/(?!up(?:\b|\/|$))/gi, 'https://file.pro-talk.ru/tgf/');
    } catch {
      clearTimeout(timer);
      return '';
    }
  };

  uploadedUrl = await tryRemoteUpload(targetUrl);

  if (!uploadedUrl) {
    const uploadsDir = path.join(os.tmpdir(), 'ii-rr-uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const ext = path.extname(filename) || `.${extensionForMime(mimeType)}`;
    const uniqueFilename = `tg_avatar_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    fs.writeFileSync(path.join(uploadsDir, uniqueFilename), buffer);
    uploadedUrl = `/uploads/${uniqueFilename}`;
  }

  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let fileKey = '';
  for (let i = 0; i < 8; i++) {
    fileKey += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  const folderId = await ensureImagesFolderId(db);
  const fileSize = buffer.length;

  await db.run(
    `INSERT INTO file_storage (file_key, filename, name, url, original_url, mime_type, size_bytes, file_size, preserve_alpha, folder_id, owner_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      fileKey,
      filename,
      filename,
      uploadedUrl,
      uploadedUrl,
      mimeType,
      fileSize,
      fileSize,
      Boolean(isPng),
      folderId,
      ownerId || '169262990',
    ]
  );

  const created = await db.get('SELECT id, url FROM file_storage WHERE file_key = ? LIMIT 1', [fileKey]);
  const createdId = created?.id ? Number(created.id) : null;

  if (createdId && folderId) {
    const relExists = await db
      .get('SELECT 1 FROM file_folder_relations WHERE file_id = ? AND folder_id = ? LIMIT 1', [createdId, folderId])
      .catch(() => null);
    if (!relExists) {
      await db
        .run('INSERT INTO file_folder_relations (file_id, folder_id) VALUES (?, ?)', [createdId, folderId])
        .catch(() => {});
    }
  }

  const finalUrl = created?.url ? String(created.url) : uploadedUrl;
  return { url: finalUrl, fileId: createdId, fileKey };
}

async function downloadTelegramAvatarViaBotApi(
  db: PgDbAdapter,
  telegramId: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const token = await getTelegramBotTokenFromDb(db);
  if (!token || !telegramId || !/^\d+$/.test(telegramId)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const photosRes = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/getUserProfilePhotos?user_id=${encodeURIComponent(telegramId)}&limit=1`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!photosRes.ok) {
      await photosRes.body?.cancel().catch(() => {});
      return null;
    }

    const photosJson: any = await photosRes.json();
    const sizes = photosJson?.ok && photosJson?.result?.total_count > 0 ? photosJson.result.photos?.[0] : null;
    if (!Array.isArray(sizes) || sizes.length === 0) return null;

    // Pick ~320px-640px size for sharp avatar rendering
    const preferred =
      sizes
        .slice()
        .reverse()
        .find((s: any) => Number(s?.width || 0) <= 640) || sizes[sizes.length - 1];
    if (!preferred?.file_id) return null;

    const fileController = new AbortController();
    const fileTimer = setTimeout(() => fileController.abort(), 4500);
    const fileRes = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/getFile?file_id=${encodeURIComponent(String(preferred.file_id))}`,
      { signal: fileController.signal }
    );
    clearTimeout(fileTimer);
    if (!fileRes.ok) {
      await fileRes.body?.cancel().catch(() => {});
      return null;
    }

    const fileJson: any = await fileRes.json();
    const filePath = fileJson?.ok ? fileJson?.result?.file_path : null;
    if (!filePath || typeof filePath !== 'string') return null;

    const cleanFilePath = filePath.replace(/^\/+/, '');
    const tgFileUrl = `https://api.telegram.org/file/bot${token}/${cleanFilePath}`;
    return await fetchAllowlistedImageBytes(tgFileUrl, 6000);
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export async function syncTelegramAvatarToGallery(
  db: PgDbAdapter,
  options: {
    userId?: string | null;
    telegramId?: string | number | null;
    username?: string | null;
    sourcePhotoUrl?: string | null;
    force?: boolean;
  }
): Promise<string | null> {
  const userId = options.userId ? String(options.userId).trim() : null;
  const telegramId = options.telegramId ? String(options.telegramId).trim() : null;
  const cleanUsername = options.username ? String(options.username).replace(/^@/, '').trim() : null;
  const sourcePhotoUrl = options.sourcePhotoUrl ? String(options.sourcePhotoUrl).trim() : null;

  // Never copy owner's personal Telegram photo onto non-owner workspace/test accounts
  const isOwnerTgProtected = telegramId === '169262990' && userId !== '91827364501';
  if (isOwnerTgProtected) {
    return null;
  }

  if (sourcePhotoUrl && isGalleryOrLocalUrl(sourcePhotoUrl) && !options.force) {
    return sourcePhotoUrl;
  }

  let existingUser: any = null;
  if (userId) {
    existingUser = await db.get('SELECT id, photo_url, "avatarUrl", avatarurl, telegram_id, username FROM users WHERE id = ? LIMIT 1', [userId]).catch(() => null);
    const currentDbPhoto = existingUser?.photo_url || existingUser?.avatarUrl || existingUser?.avatarurl || null;
    if (!options.force && currentDbPhoto && isGalleryOrLocalUrl(currentDbPhoto) && !isExternalTelegramAvatarUrl(currentDbPhoto)) {
      return String(currentDbPhoto);
    }
  }

  const effectiveTgId = telegramId || (existingUser?.telegram_id ? String(existingUser.telegram_id).trim() : null);
  const effectiveUsername = cleanUsername || (existingUser?.username ? String(existingUser.username).replace(/^@/, '').trim() : null);

  let downloaded: { buffer: Buffer; mimeType: string } | null = null;

  // 1. If a real Telegram photo_url was passed (e.g. WebApp initData), fetch it via server-side allowlist
  if (sourcePhotoUrl && isAllowedTelegramAvatarUrl(sourcePhotoUrl)) {
    downloaded = await fetchAllowlistedImageBytes(sourcePhotoUrl);
  }

  // 2. Prefer Bot API getUserProfilePhotos -> getFile (works reliably even when t.me/i/userpic returns 404)
  if (!downloaded && effectiveTgId) {
    downloaded = await downloadTelegramAvatarViaBotApi(db, effectiveTgId);
  }

  // 3. Fallback to public t.me userpic endpoint on backend (never exposed to browser)
  if (!downloaded && effectiveUsername) {
    downloaded = await fetchAllowlistedImageBytes(`https://t.me/i/userpic/320/${encodeURIComponent(effectiveUsername)}.jpg`);
  }

  if (!downloaded) {
    return null;
  }

  const ext = extensionForMime(downloaded.mimeType);
  const safeBase = (effectiveUsername || effectiveTgId || userId || 'user').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `tg_avatar_${safeBase}.${ext}`;

  const uploaded = await uploadAvatarBufferToGallery(db, {
    buffer: downloaded.buffer,
    mimeType: downloaded.mimeType,
    filename,
    ownerId: effectiveTgId || userId || '169262990',
  });

  if (userId && uploaded.url) {
    await db
      .run(
        `UPDATE users SET
          photo_url = ?,
          "avatarUrl" = CASE WHEN "avatarUrl" IS NULL OR "avatarUrl" = '' OR "avatarUrl" LIKE '%t.me/%' OR "avatarUrl" LIKE '%telegram.org%' THEN ? ELSE "avatarUrl" END,
          avatarurl = CASE WHEN avatarurl IS NULL OR avatarurl = '' OR avatarurl LIKE '%t.me/%' OR avatarurl LIKE '%telegram.org%' THEN ? ELSE avatarurl END
         WHERE id = ?`,
        [uploaded.url, uploaded.url, uploaded.url, userId]
      )
      .catch(() => {});
  }

  return uploaded.url;
}

export async function migrateExistingTelegramAvatars(db: PgDbAdapter): Promise<{ migrated: number; cleared: number }> {
  let migrated = 0;
  let cleared = 0;
  try {
    const candidates = await db.all(
      `SELECT id, username, telegram_id, photo_url, "avatarUrl", avatarurl
       FROM users
       WHERE photo_url LIKE '%t.me/%'
          OR photo_url LIKE '%telegram.org%'
          OR photo_url LIKE '%telesco.pe%'
          OR "avatarUrl" LIKE '%t.me/%'
          OR avatarurl LIKE '%t.me/%'
          OR (telegram_id IS NOT NULL AND telegram_id != '' AND (photo_url IS NULL OR photo_url = ''))`
    );

    for (const u of candidates || []) {
      const userId = String(u.id || '').trim();
      const tgId = u.telegram_id ? String(u.telegram_id).trim() : null;
      if (!userId) continue;
      if (tgId === '169262990' && userId !== '91827364501') continue;

      const galleryUrl = await syncTelegramAvatarToGallery(db, {
        userId,
        telegramId: tgId,
        username: u.username,
        sourcePhotoUrl: isExternalTelegramAvatarUrl(u.photo_url) ? u.photo_url : null,
        force: true,
      });

      if (galleryUrl) {
        migrated++;
      } else if (isExternalTelegramAvatarUrl(u.photo_url)) {
        // Clear dead external Telegram URL so client falls back cleanly without ERR_NETWORK_CHANGED
        await db.run('UPDATE users SET photo_url = NULL WHERE id = ?', [userId]).catch(() => {});
        cleared++;
      }
    }
  } catch (err) {
    console.warn('[AvatarMigration] Warning:', err);
  }
  return { migrated, cleared };
}
