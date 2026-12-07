import './src/server/env.ts';
import bcrypt from 'bcryptjs';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { generateGrillRecommendation } from './src/server/ai.ts';
import { config } from './src/server/config.ts';
import {
  applyWebhookPaymentUpdate,
  checkDbHealth,
  closeDb,
  createOrderTransaction,
  createProduct,
  deleteProduct,
  getActiveProducts,
  getAllProducts,
  getOrderById,
  listOrdersPaginated,
  markOrderPaymentError,
  setOrderPaymentStatus,
  setOrderPaymentUrl,
  setOrderPreferenceId,
  setProductActive,
  updateOrderStatus,
  updateProduct,
} from './src/server/db.ts';
import {
  buildWhatsappUrl,
  createMercadoPagoPreference,
  createOrderReceiptToken,
  fetchMercadoPagoPayment,
  verifyOrderReceiptToken,
  verifyWebhookSignature,
} from './src/server/mercadopago.ts';
import {
  type AdminRequest,
  createRateLimiter,
  requireAdmin,
  securityHeaders,
  verifySameOrigin,
} from './src/server/middleware.ts';
import type { OrderStatus, PaymentStatus, Product, ProductCategory } from './src/types.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALLOWED_ORDER_STATUSES: readonly OrderStatus[] = [
  'nuevo',
  'pagado',
  'preparando',
  'en_camino',
  'entregado',
  'cancelado',
];
const ALLOWED_CATEGORIES: readonly ProductCategory[] = [
  'Granja',
  'Vacuno',
  'Cerdo y Embutidos',
];
const ALLOWED_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'pendiente',
  'pendiente_coordinacion',
  'pagado',
  'rechazado',
  'error',
];

function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/') || url.startsWith('/assets/')) {
    return !url.includes('..');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

interface CachedJsonPayload {
  buffer: Buffer;
  gzipBuffer: Buffer;
  etag: string;
  data: Product[] | Record<string, unknown>;
}

function buildJsonCacheEntry<T extends Product[] | Record<string, unknown>>(data: T): CachedJsonPayload {
  const buffer = Buffer.from(JSON.stringify(data), 'utf8');
  const gzipBuffer = zlib.gzipSync(buffer, { level: 6 });
  const hash = crypto.createHash('sha1').update(buffer).digest('base64url');
  return { buffer, gzipBuffer, etag: `"${hash}"`, data };
}

function sendCachedJson(req: express.Request, res: express.Response, payload: CachedJsonPayload, cacheControl: string) {
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('ETag', payload.etag);
  res.setHeader('Vary', 'Accept-Encoding');

  if (req.header('if-none-match') === payload.etag) {
    return res.status(304).end();
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const acceptEncoding = req.header('accept-encoding') || '';
  if (payload.buffer.length >= 512 && /\bgzip\b/i.test(acceptEncoding)) {
    res.setHeader('Content-Encoding', 'gzip');
    return res.send(payload.gzipBuffer);
  }
  return res.send(payload.buffer);
}

function warnAboutProductionConfig() {
  if (!config.isProduction) return;

  const issues: string[] = [];
  if ((process.env.JWT_SECRET?.trim().length || 0) < 32) {
    issues.push('JWT_SECRET ausente o menor a 32 caracteres (las sesiones se invalidarán al reiniciar)');
  }
  if (!process.env.ADMIN_PASS_HASH?.trim().startsWith('$2')) {
    issues.push('ADMIN_PASS_HASH no configurado (la contraseña se deriva de ADMIN_PASS)');
  }
  if (config.publicUrl.startsWith('http://localhost')) {
    issues.push('PUBLIC_URL apunta a localhost (Mercado Pago no podrá notificar ni redirigir)');
  } else if (!config.publicUrl.startsWith('https://')) {
    issues.push('PUBLIC_URL no usa HTTPS');
  }

  for (const issue of issues) {
    console.warn(`[producción] Revisar configuración: ${issue}.`);
  }
}

async function createServer() {
  warnAboutProductionConfig();

  const app = express();

  if (config.mpAccessToken && !config.mpWebhookSecret) {
    console.warn(
      '[security] MERCADOPAGO_ACCESS_TOKEN configurado sin MERCADOPAGO_WEBHOOK_SECRET; los webhooks no verificarán firma HMAC.'
    );
  }

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(
    compression({
      filter: (req, res) => {
        if (res.getHeader('Content-Encoding')) return false;
        return compression.filter(req, res);
      },
    })
  );
  app.use(express.json({ limit: '64kb' }));
  app.use(cookieParser());

  let cachedProducts: CachedJsonPayload | null = null;
  const cachedConfig = buildJsonCacheEntry({
    min_order: config.minOrder,
    delivery_fee: config.deliveryFee,
    mercadopago_enabled: Boolean(config.mpAccessToken),
    ai_enabled: Boolean(process.env.GEMINI_API_KEY?.trim() || config.geminiApiKey),
    whatsapp_number: config.whatsappNumber,
  });

  const getCachedProducts = (): CachedJsonPayload => {
    if (!cachedProducts) {
      cachedProducts = buildJsonCacheEntry(getActiveProducts());
    }
    return cachedProducts;
  };

  const invalidateProductsCache = () => {
    cachedProducts = null;
  };

  // Precalienta caché del catálogo al iniciar
  getCachedProducts();

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 12,
    message: 'Demasiados intentos de inicio de sesión. Intenta nuevamente en unos minutos.',
  });

  const orderLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 20,
    message: 'Demasiadas solicitudes de pedido. Espera un momento antes de reintentar.',
  });

  const aiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 15,
    message: 'Has consultado al asistente muy seguido. Espera unos segundos.',
  });

  const webhookLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    message: 'Demasiadas notificaciones webhook.',
  });

  // --- Healthcheck ---
  app.get('/api/health', (_req, res) => {
    const dbOk = checkDbHealth();
    if (!dbOk) {
      return res.status(503).json({ ok: false, db: false });
    }
    res.json({
      ok: true,
      db: true,
      mercadopago: Boolean(config.mpAccessToken),
      ai: Boolean(process.env.GEMINI_API_KEY?.trim() || config.geminiApiKey),
    });
  });

  // --- Storefront Public API ---
  app.get('/api/config', (req, res) => {
    sendCachedJson(req, res, cachedConfig, 'public, max-age=30, stale-while-revalidate=60');
  });

  app.get('/api/products', (req, res) => {
    sendCachedJson(req, res, getCachedProducts(), 'public, max-age=15, stale-while-revalidate=30');
  });

  app.post('/api/ai/recommend', aiLimiter, async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? stripControlChars(req.body.prompt) : '';
    if (!prompt || prompt.length < 3 || prompt.length > 400) {
      return res.status(400).json({
        error: 'Cuéntanos brevemente cuántas personas son, presupuesto o qué cortes prefieres.',
      });
    }

    try {
      const activeProducts = getCachedProducts().data as Product[];
      if (activeProducts.length === 0) {
        return res.status(400).json({ error: 'No hay productos activos en el catálogo.' });
      }
      const recommendation = await generateGrillRecommendation(prompt, activeProducts);
      res.json(recommendation);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error al consultar al asistente.';
      console.error('[ai] Error en recomendación:', message);
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/orders', orderLimiter, async (req, res) => {
    const body = req.body || {};
    const customerName =
      typeof body.customer_name === 'string' ? stripControlChars(body.customer_name) : '';
    const phone = typeof body.phone === 'string' ? stripControlChars(body.phone) : '';
    const address = typeof body.address === 'string' ? stripControlChars(body.address) : '';
    const deliveryMethod = body.delivery_method === 'delivery' ? 'delivery' : 'pickup';
    const items = Array.isArray(body.items) ? body.items : [];
    const idempotencyKey =
      typeof body.idempotency_key === 'string' && body.idempotency_key.trim().length >= 8
        ? stripControlChars(body.idempotency_key).slice(0, 80)
        : null;

    if (!customerName || customerName.length < 2 || customerName.length > 100) {
      return res.status(400).json({ error: 'Ingresa tu nombre completo (2 a 100 caracteres).' });
    }

    if (!phone || phone.length < 7 || phone.length > 25) {
      return res.status(400).json({ error: 'Ingresa un teléfono de contacto válido.' });
    }

    if (items.length === 0 || items.length > 50) {
      return res.status(400).json({ error: 'El carrito está vacío o excede el máximo permitido.' });
    }

    if (deliveryMethod === 'delivery' && (!address || address.length < 5 || address.length > 200)) {
      return res.status(400).json({ error: 'Ingresa la dirección de entrega en Arica.' });
    }

    const deliveryFee = deliveryMethod === 'delivery' ? config.deliveryFee : 0;
    const mpEnabled = Boolean(config.mpAccessToken);

    const tx = createOrderTransaction({
      customerName,
      phone,
      address,
      deliveryMethod,
      deliveryFee,
      requestedItems: items,
      minOrder: config.minOrder,
      paymentStatus: mpEnabled ? 'pendiente' : 'pendiente_coordinacion',
      idempotencyKey,
    });

    if (tx.existingOrder) {
      const existing = tx.existingOrder;
      if (existing.payment_status === 'error' || existing.status === 'cancelado') {
        return res.status(409).json({
          error: 'El pedido anterior no se pudo procesar. Reintenta con un carrito nuevo.',
        });
      }

      // Un reintento con la misma clave de idempotencia debe devolver el MISMO
      // enlace de pago; si no, el cliente cree que debe coordinar por WhatsApp.
      let paymentUrl = existing.payment_url;
      if (mpEnabled && !paymentUrl) {
        try {
          const preference = await createMercadoPagoPreference({
            orderId: existing.id,
            customerName: existing.customer_name,
            phone: existing.phone,
            items: existing.items,
            deliveryFee: existing.delivery_fee,
          });
          setOrderPreferenceId(existing.id, preference.id);
          paymentUrl = preference.init_point;
          setOrderPaymentUrl(existing.id, paymentUrl);
        } catch (error) {
          console.error('[mercadopago] Error recuperando preferencia:', error);
          return res
            .status(502)
            .json({ error: 'No se pudo recuperar el enlace de pago. Intenta nuevamente.' });
        }
      }

      const whatsappUrl = buildWhatsappUrl({
        orderId: existing.id,
        items: existing.items,
        deliveryMethod: existing.delivery_method,
        deliveryFee: existing.delivery_fee,
        address: existing.address,
        total: existing.total,
        isManualCoordination: !mpEnabled,
      });
      return res.json({
        ok: true,
        order_id: existing.id,
        receipt_token: createOrderReceiptToken(existing.id),
        subtotal: existing.subtotal,
        delivery_fee: existing.delivery_fee,
        total: existing.total,
        payment_mode: mpEnabled ? 'mercadopago' : 'whatsapp',
        payment_url: paymentUrl,
        whatsapp_url: whatsappUrl,
      });
    }

    if (tx.error || !tx.orderId || !tx.validatedItems || tx.total === undefined || tx.subtotal === undefined) {
      return res.status(tx.statusCode || 400).json({ error: tx.error || 'Pedido inválido' });
    }

    const orderId = tx.orderId;
    const receiptToken = createOrderReceiptToken(orderId);
    const whatsappUrl = buildWhatsappUrl({
      orderId,
      items: tx.validatedItems,
      deliveryMethod,
      deliveryFee,
      address,
      total: tx.total,
      isManualCoordination: !mpEnabled,
    });

    if (!mpEnabled) {
      return res.status(201).json({
        ok: true,
        order_id: orderId,
        receipt_token: receiptToken,
        subtotal: tx.subtotal,
        delivery_fee: deliveryFee,
        total: tx.total,
        payment_mode: 'whatsapp',
        payment_url: null,
        whatsapp_url: whatsappUrl,
      });
    }

    try {
      const preference = await createMercadoPagoPreference({
        orderId,
        customerName,
        phone,
        items: tx.validatedItems,
        deliveryFee,
      });
      setOrderPreferenceId(orderId, preference.id);
      setOrderPaymentUrl(orderId, preference.init_point);

      return res.status(201).json({
        ok: true,
        order_id: orderId,
        receipt_token: receiptToken,
        subtotal: tx.subtotal,
        delivery_fee: deliveryFee,
        total: tx.total,
        payment_mode: 'mercadopago',
        payment_url: preference.init_point,
        whatsapp_url: whatsappUrl,
      });
    } catch (error) {
      console.error('[mercadopago] Error creando preferencia:', error);
      markOrderPaymentError(orderId);
      return res.status(502).json({
        error: 'No se pudo conectar con Mercado Pago. Intenta nuevamente en unos segundos.',
      });
    }
  });

  app.get('/api/orders/:id/summary', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de pedido inválido' });
    }
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    if (!verifyOrderReceiptToken(id, token)) {
      return res.status(403).json({ error: 'Comprobante no autorizado' });
    }
    const order = getOrderById(id);
    if (!order) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }
    res.json({
      id: order.id,
      status: order.status,
      payment_status: order.payment_status,
      delivery_method: order.delivery_method,
      delivery_fee: order.delivery_fee,
      subtotal: order.subtotal,
      total: order.total,
      items: order.items,
      created_at: order.created_at,
    });
  });

  app.post('/api/mercadopago/webhook', webhookLimiter, async (req, res) => {
    try {
      const eventType = req.body?.type || req.query?.type || req.query?.topic;
      const dataIdRaw =
        req.body?.data?.id ||
        req.query?.['data.id'] ||
        req.query?.id;

      if (eventType !== 'payment' || !dataIdRaw) {
        return res.sendStatus(200);
      }

      const dataId = String(dataIdRaw).trim();
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(dataId)) {
        return res.status(400).json({ error: 'Identificador de pago inválido' });
      }

      const signatureValid = verifyWebhookSignature({
        signatureHeader: req.header('x-signature'),
        requestIdHeader: req.header('x-request-id'),
        dataId,
      });

      if (!signatureValid) {
        console.warn('[mercadopago] Firma de webhook inválida para payment', dataId);
        return res.sendStatus(401);
      }

      const paymentInfo = await fetchMercadoPagoPayment(dataId);
      if (paymentInfo) {
        applyWebhookPaymentUpdate(
          paymentInfo.orderId,
          paymentInfo.paymentStatus,
          paymentInfo.paymentId,
          paymentInfo.orderStatus
        );
      }

      res.sendStatus(200);
    } catch (error) {
      console.error('[mercadopago] Error procesando webhook:', error);
      res.sendStatus(500);
    }
  });

  // --- Admin Auth & API ---
  app.post('/api/login', loginLimiter, async (req, res) => {
    const user = typeof req.body?.user === 'string' ? req.body.user.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const userMatches = timingSafeTextEqual(user, config.adminUser);
    const passMatches = userMatches
      ? await bcrypt.compare(password, config.adminPassHash)
      : await bcrypt.compare(password, '$2b$10$invalidinvalidinvalidinvalidinv1234567890123456789012');

    if (!userMatches || !passMatches) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }

    const token = jwt.sign({ user: config.adminUser }, config.jwtSecret, {
      expiresIn: '8h',
      algorithm: 'HS256',
    });
    res.cookie('admin_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure || config.publicUrl.startsWith('https://'),
      maxAge: 8 * 60 * 60 * 1000,
      path: '/',
    });

    res.json({ ok: true, user: config.adminUser });
  });

  app.post('/api/logout', verifySameOrigin, (_req, res) => {
    res.clearCookie('admin_token', { path: '/' });
    res.json({ ok: true });
  });

  app.use('/api/admin', verifySameOrigin);

  app.get('/api/admin/session', requireAdmin, (req: AdminRequest, res) => {
    res.json({ authenticated: true, user: req.adminUser });
  });

  app.get('/api/admin/products', requireAdmin, (_req, res) => {
    res.json(getAllProducts());
  });

  app.post('/api/admin/products', requireAdmin, (req, res) => {
    const name = typeof req.body?.name === 'string' ? stripControlChars(req.body.name) : '';
    const categoryRaw = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Granja';
    const description =
      typeof req.body?.description === 'string' ? stripControlChars(req.body.description) : '';
    const unitInfo =
      typeof req.body?.unit_info === 'string' ? stripControlChars(req.body.unit_info) : '';
    const yieldInfo =
      typeof req.body?.yield_info === 'string' ? stripControlChars(req.body.yield_info) : '';
    const price = Math.round(Number(req.body?.price));
    const image = typeof req.body?.image === 'string' ? stripControlChars(req.body.image) : '';
    const isAnchor = req.body?.is_anchor ? 1 : 0;
    const sortOrder = Number.isFinite(Number(req.body?.sort_order))
      ? Math.max(0, Math.min(999, Math.round(Number(req.body.sort_order))))
      : 100;

    if (!name || name.length > 100 || !Number.isInteger(price) || price <= 0 || price > 10_000_000) {
      return res.status(400).json({ error: 'Nombre válido y precio entero mayor a $0 son obligatorios.' });
    }

    if (!isSafeImageUrl(image)) {
      return res.status(400).json({ error: 'URL de imagen inválida. Usa ruta local /src/assets/ o https://' });
    }

    const category: ProductCategory = ALLOWED_CATEGORIES.includes(categoryRaw as ProductCategory)
      ? (categoryRaw as ProductCategory)
      : 'Granja';

    const id = createProduct({
      name,
      category,
      description: description.slice(0, 240),
      unit_info: unitInfo.slice(0, 80),
      yield_info: yieldInfo.slice(0, 80),
      price,
      image: image.slice(0, 500),
      is_anchor: isAnchor,
      sort_order: sortOrder,
    });
    invalidateProductsCache();

    res.status(201).json({ ok: true, id });
  });

  app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de producto inválido' });
    }

    const name = typeof req.body?.name === 'string' ? stripControlChars(req.body.name) : '';
    const categoryRaw = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Granja';
    const description =
      typeof req.body?.description === 'string' ? stripControlChars(req.body.description) : '';
    const unitInfo =
      typeof req.body?.unit_info === 'string' ? stripControlChars(req.body.unit_info) : '';
    const yieldInfo =
      typeof req.body?.yield_info === 'string' ? stripControlChars(req.body.yield_info) : '';
    const price = Math.round(Number(req.body?.price));
    const image = typeof req.body?.image === 'string' ? stripControlChars(req.body.image) : '';
    const active = req.body?.active ? 1 : 0;
    const isAnchor = req.body?.is_anchor ? 1 : 0;
    const sortOrder = Number.isFinite(Number(req.body?.sort_order))
      ? Math.max(0, Math.min(999, Math.round(Number(req.body.sort_order))))
      : 100;

    if (!name || name.length > 100 || !Number.isInteger(price) || price <= 0 || price > 10_000_000) {
      return res.status(400).json({ error: 'Nombre válido y precio entero mayor a $0 son obligatorios.' });
    }

    if (!isSafeImageUrl(image)) {
      return res.status(400).json({ error: 'URL de imagen inválida. Usa ruta local /src/assets/ o https://' });
    }

    const category: ProductCategory = ALLOWED_CATEGORIES.includes(categoryRaw as ProductCategory)
      ? (categoryRaw as ProductCategory)
      : 'Granja';

    const updated = updateProduct({
      id,
      name,
      category,
      description: description.slice(0, 240),
      unit_info: unitInfo.slice(0, 80),
      yield_info: yieldInfo.slice(0, 80),
      price,
      image: image.slice(0, 500),
      active,
      is_anchor: isAnchor,
      sort_order: sortOrder,
    });

    if (!updated) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    invalidateProductsCache();
    res.json({ ok: true });
  });

  app.patch('/api/admin/products/:id/active', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de producto inválido' });
    }
    const active = Boolean(req.body?.active);
    const updated = setProductActive(id, active);
    if (!updated) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    invalidateProductsCache();
    res.json({ ok: true, active: active ? 1 : 0 });
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de producto inválido' });
    }
    const deleted = deleteProduct(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    invalidateProductsCache();
    res.json({ ok: true });
  });

  app.get('/api/admin/orders', requireAdmin, (req, res) => {
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const limit = Math.max(5, Math.min(100, Math.floor(Number(req.query.limit) || 20)));
    const statusParam = typeof req.query.status === 'string' ? req.query.status.trim() : 'todos';
    const status =
      statusParam === 'todos' || ALLOWED_ORDER_STATUSES.includes(statusParam as OrderStatus)
        ? statusParam
        : 'todos';

    const result = listOrdersPaginated({ status, page, limit });
    res.json({
      orders: result.orders,
      total: result.total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(result.total / limit)),
      stats: result.stats,
    });
  });

  app.put('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status as OrderStatus;
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de pedido inválido' });
    }
    if (!ALLOWED_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Estado de pedido inválido' });
    }
    const updated = updateOrderStatus(id, status);
    if (!updated) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }
    res.json({ ok: true });
  });

  app.put('/api/admin/orders/:id/payment-status', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const paymentStatus = req.body?.payment_status as PaymentStatus;
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de pedido inválido' });
    }
    if (!ALLOWED_PAYMENT_STATUSES.includes(paymentStatus)) {
      return res.status(400).json({ error: 'Estado de pago inválido' });
    }
    const updated = setOrderPaymentStatus(id, paymentStatus);
    if (!updated) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }
    res.json({ ok: true });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta de API no encontrada' });
  });

  const httpServer = http.createServer(app);

  // --- Frontend Serving (Vite dev middleware vs Production dist) ---
  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const assetsDir = path.join(distDir, 'assets');
    const srcAssetsDir = path.join(distDir, 'src', 'assets');

    if (fs.existsSync(assetsDir)) {
      app.use('/assets', express.static(assetsDir, { maxAge: '1y', immutable: true }));
    }
    if (fs.existsSync(srcAssetsDir)) {
      app.use('/src/assets', express.static(srcAssetsDir, { maxAge: '7d' }));
    }
    app.use(express.static(distDir, { maxAge: '1h' }));

    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = httpServer.listen(config.port, '0.0.0.0', () => {
    console.log(`Campo & Parrilla corriendo en http://localhost:${config.port}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[server] Recibido ${signal}, cerrando servidor y base de datos...`);
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(1);
    }, 8_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

createServer().catch(err => {
  console.error('[server] Error fatal al iniciar:', err);
  closeDb();
  process.exit(1);
});
