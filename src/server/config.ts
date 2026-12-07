import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

const isProduction = process.env.NODE_ENV === 'production';

function resolveJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (isProduction) {
    console.warn(
      '[security] JWT_SECRET no configurado o demasiado corto; generando clave efímera para esta instancia.'
    );
  }
  return crypto.randomBytes(32).toString('hex');
}

function resolveAdminPasswordHash(): string {
  const preHashed = process.env.ADMIN_PASS_HASH?.trim();
  if (preHashed && preHashed.startsWith('$2')) {
    return preHashed;
  }

  const rawPass = process.env.ADMIN_PASS?.trim() || 'admin123';
  if (isProduction && rawPass === 'admin123') {
    console.warn(
      '[security] ADMIN_PASS está usando la contraseña por defecto en producción. Configura ADMIN_PASS o ADMIN_PASS_HASH.'
    );
  }
  return bcrypt.hashSync(rawPass, 10);
}

const rawPort = Number(process.env.PORT || 3000);

export const config = {
  isProduction,
  port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000,
  dbPath: process.env.DB_PATH?.trim() || 'campo.db',
  jwtSecret: resolveJwtSecret(),
  adminUser: process.env.ADMIN_USER?.trim() || 'admin',
  adminPassHash: resolveAdminPasswordHash(),
  whatsappNumber: (process.env.WHATSAPP_NUMBER || '56912345678').replace(/\D/g, ''),
  // Piso de $15.000 CLP: AI Studio puede inyectar MIN_ORDER=1 desde una
  // configuración anterior; el negocio exige este mínimo, así que se fuerza aquí.
  minOrder: Math.max(15000, Math.max(0, Number(process.env.MIN_ORDER || 15000))),
  deliveryFee: Math.max(0, Number(process.env.DELIVERY_FEE || 3500)),
  mpAccessToken: process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() || '',
  mpWebhookSecret: process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim() || '',
  publicUrl: (
    process.env.PUBLIC_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    `http://localhost:${Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000}`
  ).replace(/\/$/, ''),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
} as const;
