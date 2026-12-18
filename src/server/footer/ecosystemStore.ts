import crypto from 'crypto';

export type FooterLayoutMode =
  | 'flex-wrap'
  | 'auto-fit'
  | 'grid-2'
  | 'grid-3'
  | 'grid-4'
  | 'grid-5';

export type FooterHorizontalAlign =
  | 'left'
  | 'center'
  | 'right'
  | 'between'
  | 'evenly'
  | 'stretch';

export type FooterVerticalAlign = 'start' | 'center' | 'stretch';
export type FooterGapSize = 'compact' | 'normal' | 'relaxed';
export type FooterButtonWidthMode = 'auto' | 'equal' | 'full-row';
export type FooterBlockProportion = 'balanced' | 'wide' | 'extra-wide';

export interface FooterLayoutConfig {
  layoutMode: FooterLayoutMode;
  horizontalAlign: FooterHorizontalAlign;
  verticalAlign: FooterVerticalAlign;
  gapSize: FooterGapSize;
  buttonWidthMode: FooterButtonWidthMode;
  blockProportion: FooterBlockProportion;
  sectionTitle: string;
}

export interface FooterProductItem {
  id: string;
  title: string;
  url: string;
  sort_order: number;
  is_active: number;
  open_in_new_tab: number;
  created_at?: string;
  updated_at?: string;
}

export const DEFAULT_FOOTER_LAYOUT: FooterLayoutConfig = {
  layoutMode: 'flex-wrap',
  horizontalAlign: 'left',
  verticalAlign: 'center',
  gapSize: 'normal',
  buttonWidthMode: 'auto',
  blockProportion: 'wide',
  sectionTitle: 'Продукты экосистемы',
};

export const DEFAULT_FOOTER_PRODUCTS: Array<{
  id: string;
  title: string;
  url: string;
  sort_order: number;
}> = [
  { id: 'eco_prod_1', title: 'Робот Рекрутер', url: 'https://hr-rr.ru/', sort_order: 1 },
  { id: 'eco_prod_2', title: 'ИИ Ревизор', url: 'https://ii-rr.ru/', sort_order: 2 },
  { id: 'eco_prod_3', title: 'ИИSMM', url: 'https://iismm.ru/', sort_order: 3 },
  { id: 'eco_prod_4', title: 'ИИ-Викторины', url: 'https://qaiz.ru/', sort_order: 4 },
  { id: 'eco_prod_5', title: 'АлхимИИ', url: 'https://aihim.ru/', sort_order: 5 },
  { id: 'eco_prod_6', title: 'AI РОП', url: 'https://rent-rop.com/ii-dlya-otdela-prodazh/', sort_order: 6 },
  { id: 'eco_prod_7', title: 'Про Нейросети', url: 'https://t.me/SAV_AI', sort_order: 7 },
  { id: 'eco_prod_8', title: 'Продукт компании РентРоп', url: 'https://rent-rop.com/', sort_order: 8 },
  { id: 'eco_prod_9', title: 'Связь с Dr.White', url: 'https://t.me/+Qr9hu55w7tEwNjZi', sort_order: 9 },
];

const VALID_LAYOUT_MODES = new Set<FooterLayoutMode>([
  'flex-wrap',
  'auto-fit',
  'grid-2',
  'grid-3',
  'grid-4',
  'grid-5',
]);

const VALID_HORIZONTAL_ALIGNS = new Set<FooterHorizontalAlign>([
  'left',
  'center',
  'right',
  'between',
  'evenly',
  'stretch',
]);

const VALID_VERTICAL_ALIGNS = new Set<FooterVerticalAlign>(['start', 'center', 'stretch']);
const VALID_GAP_SIZES = new Set<FooterGapSize>(['compact', 'normal', 'relaxed']);
const VALID_WIDTH_MODES = new Set<FooterButtonWidthMode>(['auto', 'equal', 'full-row']);
const VALID_PROPORTIONS = new Set<FooterBlockProportion>(['balanced', 'wide', 'extra-wide']);

export function normalizeFooterLayoutConfig(raw: any): FooterLayoutConfig {
  const source = raw && typeof raw === 'object' ? raw : {};
  const rawTitle = typeof source.sectionTitle === 'string' ? source.sectionTitle.trim() : '';
  return {
    layoutMode: VALID_LAYOUT_MODES.has(source.layoutMode)
      ? source.layoutMode
      : DEFAULT_FOOTER_LAYOUT.layoutMode,
    horizontalAlign: VALID_HORIZONTAL_ALIGNS.has(source.horizontalAlign)
      ? source.horizontalAlign
      : DEFAULT_FOOTER_LAYOUT.horizontalAlign,
    verticalAlign: VALID_VERTICAL_ALIGNS.has(source.verticalAlign)
      ? source.verticalAlign
      : DEFAULT_FOOTER_LAYOUT.verticalAlign,
    gapSize: VALID_GAP_SIZES.has(source.gapSize)
      ? source.gapSize
      : DEFAULT_FOOTER_LAYOUT.gapSize,
    buttonWidthMode: VALID_WIDTH_MODES.has(source.buttonWidthMode)
      ? source.buttonWidthMode
      : DEFAULT_FOOTER_LAYOUT.buttonWidthMode,
    blockProportion: VALID_PROPORTIONS.has(source.blockProportion)
      ? source.blockProportion
      : DEFAULT_FOOTER_LAYOUT.blockProportion,
    sectionTitle: rawTitle ? rawTitle.slice(0, 80) : DEFAULT_FOOTER_LAYOUT.sectionTitle,
  };
}

export function sanitizeFooterTitle(raw: unknown): string {
  const title = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!title) {
    throw new Error('Укажите название продукта');
  }
  if (title.length > 120) {
    throw new Error('Название продукта не должно превышать 120 символов');
  }
  return title;
}

export function sanitizeFooterUrl(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) {
    throw new Error('Укажите ссылку на продукт');
  }
  if (value.length > 2000) {
    throw new Error('Ссылка слишком длинная (максимум 2000 символов)');
  }
  if (/^(javascript|data|vbscript|file):/i.test(value)) {
    throw new Error('Недопустимый протокол ссылки');
  }
  if (value.startsWith('/') && !value.startsWith('//')) {
    return value;
  }
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (!['https:', 'http:', 'mailto:', 'tel:'].includes(parsed.protocol)) {
      throw new Error('Недопустимый протокол ссылки');
    }
    return candidate;
  } catch {
    throw new Error('Некорректный формат ссылки (разрешены https://, http://, mailto:, tel: или /путь)');
  }
}

let schemaReady = false;
let schemaInitPromise: Promise<boolean> | null = null;

export async function ensureFooterEcosystemSchema(db: any): Promise<boolean> {
  if (schemaReady) {
    return true;
  }
  if (schemaInitPromise) {
    return schemaInitPromise;
  }
  schemaInitPromise = (async () => {
    if (typeof db?.ping === 'function' && !(await db.ping(2500))) {
      schemaInitPromise = null;
      return false;
    }
    await db.run(
      `CREATE TABLE IF NOT EXISTS system_settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`
    );

    await db.run(
      `CREATE TABLE IF NOT EXISTS footer_ecosystem_products (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        sort_order INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1,
        open_in_new_tab INTEGER DEFAULT 1,
        created_at TEXT,
        updated_at TEXT
      )`
    );

    try {
      await db.run(
        `ALTER TABLE footer_ecosystem_products ADD COLUMN IF NOT EXISTS open_in_new_tab INTEGER DEFAULT 1`
      );
    } catch {
      // Column already exists or SQLite/adapter ignores
    }

    const seededFlag = await db
      .get(`SELECT value FROM system_settings WHERE key = 'footer_ecosystem_seeded'`)
      .catch(() => null);

    if (!seededFlag?.value) {
      const countRow = await db
        .get(`SELECT COUNT(*) as cnt FROM footer_ecosystem_products`)
        .catch(() => ({ cnt: 0 }));
      const count = Number(countRow?.cnt || 0);
      if (count === 0) {
        const now = new Date().toISOString();
        for (const item of DEFAULT_FOOTER_PRODUCTS) {
          await db.run(
            `INSERT INTO footer_ecosystem_products (id, title, url, sort_order, is_active, open_in_new_tab, created_at, updated_at)
             VALUES (?, ?, ?, ?, 1, 1, ?, ?)
             ON CONFLICT (id) DO NOTHING`,
            [item.id, item.title, item.url, item.sort_order, now, now]
          );
        }
      }
      await db.run(
        `INSERT INTO system_settings (key, value, updated_at) VALUES ('footer_ecosystem_seeded', 'true', CURRENT_TIMESTAMP)
         ON CONFLICT (key) DO UPDATE SET value = 'true', updated_at = CURRENT_TIMESTAMP`
      );
    }

    const layoutRow = await db
      .get(`SELECT value FROM system_settings WHERE key = 'footer_ecosystem_layout'`)
      .catch(() => null);
    if (!layoutRow?.value) {
      await db.run(
        `INSERT INTO system_settings (key, value, updated_at) VALUES ('footer_ecosystem_layout', ?, CURRENT_TIMESTAMP)
         ON CONFLICT (key) DO NOTHING`,
        [JSON.stringify(DEFAULT_FOOTER_LAYOUT)]
      );
    }
    schemaReady = true;
    return true;
  })().catch((err) => {
    schemaInitPromise = null;
    throw err;
  });

  return schemaInitPromise;
}

export async function getFooterLayoutConfig(db: any): Promise<FooterLayoutConfig> {
  const ready = await ensureFooterEcosystemSchema(db);
  if (!ready) {
    return { ...DEFAULT_FOOTER_LAYOUT };
  }
  const row = await db
    .get(`SELECT value FROM system_settings WHERE key = 'footer_ecosystem_layout'`)
    .catch(() => null);
  if (!row?.value) {
    return { ...DEFAULT_FOOTER_LAYOUT };
  }
  try {
    return normalizeFooterLayoutConfig(JSON.parse(row.value));
  } catch {
    return { ...DEFAULT_FOOTER_LAYOUT };
  }
}

export async function saveFooterLayoutConfig(db: any, rawConfig: any): Promise<FooterLayoutConfig> {
  await ensureFooterEcosystemSchema(db);
  const normalized = normalizeFooterLayoutConfig(rawConfig);
  await db.run(
    `INSERT INTO system_settings (key, value, updated_at) VALUES ('footer_ecosystem_layout', ?, CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
    [JSON.stringify(normalized)]
  );
  return normalized;
}

export async function getFooterProducts(
  db: any,
  options?: { includeInactive?: boolean }
): Promise<FooterProductItem[]> {
  const ready = await ensureFooterEcosystemSchema(db);
  if (!ready) {
    return DEFAULT_FOOTER_PRODUCTS.map((item) => ({
      ...item,
      is_active: 1,
      open_in_new_tab: 1,
    }));
  }
  const whereClause = options?.includeInactive ? '' : 'WHERE COALESCE(is_active, 1) = 1';
  const rows = await db.all(
    `SELECT id, title, url, sort_order, is_active, open_in_new_tab, created_at, updated_at
     FROM footer_ecosystem_products
     ${whereClause}
     ORDER BY COALESCE(sort_order, 0) ASC, created_at ASC`
  );
  if (!rows || rows.length === 0) {
    return DEFAULT_FOOTER_PRODUCTS.map((item) => ({
      ...item,
      is_active: 1,
      open_in_new_tab: 1,
    }));
  }
  return rows.map((r: any, idx: number) => ({
    id: String(r.id),
    title: String(r.title || ''),
    url: String(r.url || ''),
    sort_order: Number(r.sort_order ?? idx + 1),
    is_active: Number(r.is_active ?? 1),
    open_in_new_tab: Number(r.open_in_new_tab ?? 1),
    created_at: r.created_at ? String(r.created_at) : undefined,
    updated_at: r.updated_at ? String(r.updated_at) : undefined,
  }));
}

export async function getFooterEcosystemPayload(
  db: any,
  options?: { includeInactive?: boolean }
): Promise<{ products: FooterProductItem[]; layout: FooterLayoutConfig }> {
  const [products, layout] = await Promise.all([
    getFooterProducts(db, options),
    getFooterLayoutConfig(db),
  ]);
  return { products, layout };
}

export async function createFooterProduct(
  db: any,
  input: { title: unknown; url: unknown; is_active?: unknown; open_in_new_tab?: unknown }
): Promise<FooterProductItem> {
  await ensureFooterEcosystemSchema(db);
  const title = sanitizeFooterTitle(input.title);
  const url = sanitizeFooterUrl(input.url);
  const isActive = input.is_active === false || Number(input.is_active) === 0 ? 0 : 1;
  const openInNewTab = input.open_in_new_tab === false || Number(input.open_in_new_tab) === 0 ? 0 : 1;

  const maxOrderRow = await db
    .get(`SELECT COALESCE(MAX(sort_order), 0) as max_order FROM footer_ecosystem_products`)
    .catch(() => ({ max_order: 0 }));
  const nextOrder = Number(maxOrderRow?.max_order || 0) + 1;
  const id = `eco_prod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO footer_ecosystem_products (id, title, url, sort_order, is_active, open_in_new_tab, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, title, url, nextOrder, isActive, openInNewTab, now, now]
  );

  return {
    id,
    title,
    url,
    sort_order: nextOrder,
    is_active: isActive,
    open_in_new_tab: openInNewTab,
    created_at: now,
    updated_at: now,
  };
}

export async function updateFooterProduct(
  db: any,
  id: string,
  input: {
    title?: unknown;
    url?: unknown;
    is_active?: unknown;
    open_in_new_tab?: unknown;
    sort_order?: unknown;
  }
): Promise<FooterProductItem | null> {
  await ensureFooterEcosystemSchema(db);
  const existing = await db.get(`SELECT * FROM footer_ecosystem_products WHERE id = ?`, [id]);
  if (!existing) {
    return null;
  }

  const title = input.title !== undefined ? sanitizeFooterTitle(input.title) : String(existing.title);
  const url = input.url !== undefined ? sanitizeFooterUrl(input.url) : String(existing.url);
  const isActive =
    input.is_active !== undefined
      ? input.is_active === false || Number(input.is_active) === 0
        ? 0
        : 1
      : Number(existing.is_active ?? 1);
  const openInNewTab =
    input.open_in_new_tab !== undefined
      ? input.open_in_new_tab === false || Number(input.open_in_new_tab) === 0
        ? 0
        : 1
      : Number(existing.open_in_new_tab ?? 1);
  const sortOrder =
    input.sort_order !== undefined && Number.isFinite(Number(input.sort_order))
      ? Number(input.sort_order)
      : Number(existing.sort_order ?? 0);
  const now = new Date().toISOString();

  await db.run(
    `UPDATE footer_ecosystem_products
     SET title = ?, url = ?, sort_order = ?, is_active = ?, open_in_new_tab = ?, updated_at = ?
     WHERE id = ?`,
    [title, url, sortOrder, isActive, openInNewTab, now, id]
  );

  return {
    id,
    title,
    url,
    sort_order: sortOrder,
    is_active: isActive,
    open_in_new_tab: openInNewTab,
    created_at: existing.created_at ? String(existing.created_at) : undefined,
    updated_at: now,
  };
}

export async function deleteFooterProduct(db: any, id: string): Promise<boolean> {
  await ensureFooterEcosystemSchema(db);
  const existing = await db.get(`SELECT id FROM footer_ecosystem_products WHERE id = ?`, [id]);
  if (!existing) {
    return false;
  }
  await db.run(`DELETE FROM footer_ecosystem_products WHERE id = ?`, [id]);
  return true;
}

export async function reorderFooterProducts(db: any, orderedIds: string[]): Promise<FooterProductItem[]> {
  await ensureFooterEcosystemSchema(db);
  const cleanIds = orderedIds.map((item) => String(item).trim()).filter(Boolean);
  const now = new Date().toISOString();
  for (let i = 0; i < cleanIds.length; i++) {
    await db.run(
      `UPDATE footer_ecosystem_products SET sort_order = ?, updated_at = ? WHERE id = ?`,
      [i + 1, now, cleanIds[i]]
    );
  }
  return getFooterProducts(db, { includeInactive: true });
}

export async function resetFooterEcosystemDefaults(
  db: any
): Promise<{ products: FooterProductItem[]; layout: FooterLayoutConfig }> {
  await ensureFooterEcosystemSchema(db);
  await db.run(`DELETE FROM footer_ecosystem_products`);
  const now = new Date().toISOString();
  for (const item of DEFAULT_FOOTER_PRODUCTS) {
    await db.run(
      `INSERT INTO footer_ecosystem_products (id, title, url, sort_order, is_active, open_in_new_tab, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, 1, ?, ?)`,
      [item.id, item.title, item.url, item.sort_order, now, now]
    );
  }
  const layout = await saveFooterLayoutConfig(db, DEFAULT_FOOTER_LAYOUT);
  await db.run(
    `INSERT INTO system_settings (key, value, updated_at) VALUES ('footer_ecosystem_seeded', 'true', CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE SET value = 'true', updated_at = CURRENT_TIMESTAMP`
  );
  const products = await getFooterProducts(db, { includeInactive: true });
  return { products, layout };
}
