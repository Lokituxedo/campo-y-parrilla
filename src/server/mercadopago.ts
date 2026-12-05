import crypto from 'node:crypto';
import type { DeliveryMethod, OrderItem, OrderStatus, PaymentStatus } from '../types.ts';
import { config } from './config.ts';

export function createOrderReceiptToken(orderId: number): string {
  return crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`order-receipt:${orderId}`)
    .digest('hex')
    .slice(0, 24);
}

export function verifyOrderReceiptToken(orderId: number, token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const expected = createOrderReceiptToken(orderId);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(token, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildWhatsappUrl(params: {
  orderId: number;
  items: OrderItem[];
  deliveryMethod: DeliveryMethod;
  deliveryFee: number;
  address: string;
  total: number;
  isManualCoordination?: boolean;
}): string {
  const lines = params.items
    .map(item => `- ${item.qty} x ${item.name} — $${(item.price * item.qty).toLocaleString('es-CL')}`)
    .join('\n');

  const deliveryText =
    params.deliveryMethod === 'delivery'
      ? `Delivery: $${params.deliveryFee.toLocaleString('es-CL')}\nDirección: ${params.address}`
      : 'Retiro en local ($0)';

  const headerLine = params.isManualCoordination
    ? `Hola Campo & Parrilla! Quiero coordinar el pago de mi pedido #${params.orderId}:`
    : `Hola Campo & Parrilla! Confirmé mi pedido #${params.orderId}:`;

  const message = [
    headerLine,
    '',
    lines,
    '',
    deliveryText,
    `Total: $${params.total.toLocaleString('es-CL')} CLP`,
  ].join('\n');

  return `https://wa.me/${config.whatsappNumber}?text=${encodeURIComponent(message)}`;
}

export async function createMercadoPagoPreference(params: {
  orderId: number;
  customerName: string;
  phone: string;
  items: OrderItem[];
  deliveryFee: number;
}): Promise<{ id: string; init_point: string }> {
  const receiptToken = createOrderReceiptToken(params.orderId);
  const preferenceItems = params.items.map(item => ({
    id: String(item.id),
    title: item.name,
    quantity: item.qty,
    currency_id: 'CLP',
    unit_price: item.price,
  }));

  if (params.deliveryFee > 0) {
    preferenceItems.push({
      id: 'delivery',
      title: 'Delivery propio en Arica',
      quantity: 1,
      currency_id: 'CLP',
      unit_price: params.deliveryFee,
    });
  }

  const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.mpAccessToken}`,
      'X-Idempotency-Key': `campo-order-${params.orderId}`,
    },
    body: JSON.stringify({
      items: preferenceItems,
      payer: {
        name: params.customerName,
        phone: phoneSanitized(params.phone) ? { number: phoneSanitized(params.phone) } : undefined,
      },
      back_urls: {
        success: `${config.publicUrl}/?pago=exitoso&pedido=${params.orderId}&token=${receiptToken}`,
        failure: `${config.publicUrl}/?pago=fallido&pedido=${params.orderId}&token=${receiptToken}`,
        pending: `${config.publicUrl}/?pago=pendiente&pedido=${params.orderId}&token=${receiptToken}`,
      },
      auto_return: 'approved',
      external_reference: String(params.orderId),
      notification_url: `${config.publicUrl}/api/mercadopago/webhook`,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Mercado Pago ${response.status}: ${errorBody}`);
  }

  return (await response.json()) as { id: string; init_point: string };
}

function phoneSanitized(phone: string): string {
  return phone.replace(/[^\d+]/g, '').slice(0, 20);
}

export function verifyWebhookSignature(params: {
  signatureHeader?: string;
  requestIdHeader?: string;
  dataId?: string;
}): boolean {
  if (!config.mpWebhookSecret) {
    return true;
  }

  if (!params.signatureHeader || !params.dataId) {
    return false;
  }

  const parts = Object.fromEntries(
    params.signatureHeader.split(',').map(part => {
      const [k, v] = part.split('=');
      return [k?.trim(), v?.trim()];
    })
  );

  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) {
    return false;
  }

  const normalizedId = /^[a-zA-Z0-9]+$/.test(params.dataId)
    ? params.dataId.toLowerCase()
    : params.dataId;

  const manifest = `id:${normalizedId};request-id:${params.requestIdHeader || ''};ts:${ts};`;
  const expected = crypto
    .createHmac('sha256', config.mpWebhookSecret)
    .update(manifest)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(v1, 'utf8');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export async function fetchMercadoPagoPayment(paymentId: string): Promise<{
  orderId: number;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  paymentId: string;
} | null> {
  if (!config.mpAccessToken) return null;

  const response = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: {
      Authorization: `Bearer ${config.mpAccessToken}`,
    },
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) {
    return null;
  }

  const payment = (await response.json()) as {
    id: string | number;
    status: string;
    external_reference?: string;
  };

  const orderId = Number(payment.external_reference);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return null;
  }

  const paymentStatus: PaymentStatus =
    payment.status === 'approved'
      ? 'pagado'
      : ['pending', 'in_process', 'authorized'].includes(payment.status)
        ? 'pendiente'
        : 'rechazado';

  const orderStatus: OrderStatus =
    payment.status === 'approved'
      ? 'pagado'
      : ['rejected', 'cancelled', 'refunded'].includes(payment.status)
        ? 'cancelado'
        : 'nuevo';

  return {
    orderId,
    paymentStatus,
    orderStatus,
    paymentId: String(payment.id),
  };
}
