import type { Express, Request, Response } from 'express';
import { emitDbChange } from '../../../src/server/realtimeEvents';
import {
  DEFAULT_FOOTER_LAYOUT,
  DEFAULT_FOOTER_PRODUCTS,
  createFooterProduct,
  deleteFooterProduct,
  getFooterEcosystemPayload,
  reorderFooterProducts,
  resetFooterEcosystemDefaults,
  saveFooterLayoutConfig,
  updateFooterProduct,
} from '../../../src/server/footer/ecosystemStore';

function setNoCache(res: Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
}

export function registerFooterRoutes(app: Express, getDb: () => Promise<any>) {
  // Public endpoint for landing / global footer
  app.get('/api/system/footer-ecosystem', async (_req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      const payload = await getFooterEcosystemPayload(db, { includeInactive: false });
      return res.json({ success: true, ...payload });
    } catch {
      return res.json({
        success: true,
        products: DEFAULT_FOOTER_PRODUCTS.map((item) => ({
          ...item,
          is_active: 1,
          open_in_new_tab: 1,
        })),
        layout: { ...DEFAULT_FOOTER_LAYOUT },
      });
    }
  });

  // Admin read endpoint (includes inactive items)
  app.get('/api/system-admin/footer-ecosystem', async (_req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      const payload = await getFooterEcosystemPayload(db, { includeInactive: true });
      return res.json({ success: true, ...payload });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        error: error?.message || 'Не удалось загрузить настройки подвала',
      });
    }
  });

  // Admin save layout config
  app.put('/api/system-admin/footer-ecosystem/layout', async (req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      const layout = await saveFooterLayoutConfig(db, req.body || {});
      emitDbChange('system_settings', 'update', 'footer_ecosystem_layout');
      emitDbChange('footer_ecosystem_products', 'update', 'layout');
      return res.json({ success: true, layout });
    } catch (error: any) {
      return res.status(400).json({
        success: false,
        error: error?.message || 'Ошибка сохранения компоновки подвала',
      });
    }
  });

  // Admin create product button
  app.post('/api/system-admin/footer-ecosystem/products', async (req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      const product = await createFooterProduct(db, req.body || {});
      emitDbChange('footer_ecosystem_products', 'insert', product.id);
      return res.json({ success: true, product });
    } catch (error: any) {
      return res.status(400).json({
        success: false,
        error: error?.message || 'Ошибка добавления продукта',
      });
    }
  });

  // Admin reorder product buttons (must be declared before :id route)
  app.put('/api/system-admin/footer-ecosystem/products/reorder', async (req: Request, res: Response) => {
    setNoCache(res);
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
      if (orderedIds.length === 0) {
        return res.status(400).json({ success: false, error: 'Передайте список идентификаторов для сортировки' });
      }
      const db = await getDb();
      const products = await reorderFooterProducts(db, orderedIds);
      emitDbChange('footer_ecosystem_products', 'update', 'reorder');
      return res.json({ success: true, products });
    } catch (error: any) {
      return res.status(400).json({
        success: false,
        error: error?.message || 'Ошибка изменения порядка кнопок',
      });
    }
  });

  // Admin update product button
  app.put('/api/system-admin/footer-ecosystem/products/:id', async (req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      const product = await updateFooterProduct(db, req.params.id, req.body || {});
      if (!product) {
        return res.status(404).json({ success: false, error: 'Продукт не найден' });
      }
      emitDbChange('footer_ecosystem_products', 'update', product.id);
      return res.json({ success: true, product });
    } catch (error: any) {
      return res.status(400).json({
        success: false,
        error: error?.message || 'Ошибка обновления продукта',
      });
    }
  });

  // Admin delete product button
  app.delete('/api/system-admin/footer-ecosystem/products/:id', async (req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      const deleted = await deleteFooterProduct(db, req.params.id);
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'Продукт не найден' });
      }
      emitDbChange('footer_ecosystem_products', 'delete', req.params.id);
      return res.json({ success: true });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        error: error?.message || 'Ошибка удаления продукта',
      });
    }
  });

  // Admin reset defaults
  app.post('/api/system-admin/footer-ecosystem/reset', async (_req: Request, res: Response) => {
    setNoCache(res);
    try {
      const db = await getDb();
      const payload = await resetFooterEcosystemDefaults(db);
      emitDbChange('footer_ecosystem_products', 'update', 'reset');
      emitDbChange('system_settings', 'update', 'footer_ecosystem_layout');
      return res.json({ success: true, ...payload });
    } catch (error: any) {
      return res.status(500).json({
        success: false,
        error: error?.message || 'Ошибка сброса к базовым продуктам',
      });
    }
  });
}
