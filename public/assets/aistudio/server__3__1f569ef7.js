
import express from 'express';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const db = new Database('campo.db');

const JWT_SECRET = process.env.JWT_SECRET || 'cambia-esta-clave-en-produccion';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin123';
const WHATSAPP_NUMBER = process.env.WHATSAPP_NUMBER || '56900000000';
const MIN_ORDER = Number(process.env.MIN_ORDER || 15000);
const DELIVERY_FEE = Number(process.env.DELIVERY_FEE || 3500);
const MP_ACCESS_TOKEN = process.env.MERCADOPAGO_ACCESS_TOKEN || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price INTEGER NOT NULL,
    image TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT,
    phone TEXT,
    address TEXT,
    delivery_method TEXT NOT NULL DEFAULT 'pickup',
    delivery_fee INTEGER NOT NULL DEFAULT 0,
    items TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    total INTEGER NOT NULL,
    status TEXT DEFAULT 'nuevo',
    payment_status TEXT DEFAULT 'pendiente',
    payment_id TEXT,
    preference_id TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

if (db.prepare('SELECT COUNT(*) AS total FROM products').get().total === 0) {
  const insert = db.prepare('INSERT INTO products (name, price, image) VALUES (?, ?, ?)');

  insert.run('Lomo Vetado 1kg', 12990, 'https://images.unsplash.com/photo-1603360946369-dc9bb6258143?w=600');
  insert.run('Asado de Tira 1kg', 11490, 'https://images.unsplash.com/photo-1544025162-d76694265947?w=600');
  insert.run('Entraña 500g', 13990, 'https://images.unsplash.com/photo-1602470520998-f4a52199a3d6?w=600');
  insert.run('Costillar Cerdo 1kg', 10990, 'https://images.unsplash.com/photo-1594041680534-e8c8cdebd659?w=600');
  insert.run('Huevos Granja Docena', 4990, 'https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?w=600');
  insert.run('Chorizo Artesanal 500g', 5490, 'https://images.unsplash.com/photo-1612392062631-94dd858cba88?w=600');
}

function requireAdmin(req, res, next) {
  const token = req.cookies.admin_token;

  if (!token) return res.status(401).json({ error: 'No autorizado' });

  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Sesión inválida' });
  }
}

app.post('/api/login', (req, res) => {
  const { user, password } = req.body || {};

  if (user !== ADMIN_USER || password !== ADMIN_PASS) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }

  const token = jwt.sign({ user }, JWT_SECRET, { expiresIn: '8h' });

  res.cookie('admin_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  });

  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  res.clearCookie('admin_token');
  res.json({ ok: true });
});

app.get('/api/config', (req, res) => {
  res.json({
    min_order: MIN_ORDER,
    delivery_fee: DELIVERY_FEE,
    mercadopago_enabled: Boolean(MP_ACCESS_TOKEN)
  });
});

app.get('/api/products', (req, res) => {
  const products = db.prepare(`
    SELECT id, name, price, image
    FROM products
    WHERE active = 1
    ORDER BY id ASC
  `).all();

  res.json(products);
});

app.post('/api/orders', async (req, res) => {
  const {
    customer_name,
    phone,
    address,
    delivery_method,
    items
  } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'El carrito está vacío' });
  }

  if (!MP_ACCESS_TOKEN) {
    return res.status(500).json({ error: 'Mercado Pago no está configurado todavía' });
  }

  const method = delivery_method === 'delivery' ? 'delivery' : 'pickup';

  if (method === 'delivery' && !address) {
    return res.status(400).json({ error: 'Ingresa la dirección de entrega' });
  }

  const productStatement = db.prepare('SELECT id, name, price FROM products WHERE id = ? AND active = 1');
  const validated = [];

  for (const item of items) {
    const product = productStatement.get(item.id);

    if (!product) {
      return res.status(400).json({ error: 'Producto inválido' });
    }

    const qty = Math.max(1, Math.min(99, Number(item.qty) || 1));

    validated.push({
      id: product.id,
      name: product.name,
      price: product.price,
      qty
    });
  }

  const subtotal = validated.reduce((sum, item) => sum + item.price * item.qty, 0);

  if (subtotal < MIN_ORDER) {
    return res.status(400).json({
      error: `El pedido mínimo es $${MIN_ORDER.toLocaleString('es-CL')} CLP`
    });
  }

  const deliveryFee = method === 'delivery' ? DELIVERY_FEE : 0;
  const total = subtotal + deliveryFee;

  const result = db.prepare(`
    INSERT INTO orders
      (customer_name, phone, address, delivery_method, delivery_fee, items, subtotal, total)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    customer_name || '',
    phone || '',
    method === 'delivery' ? address : '',
    method,
    deliveryFee,
    JSON.stringify(validated),
    subtotal,
    total
  );

  const orderId = result.lastInsertRowid;

  const preferenceItems = validated.map(item => ({
    id: String(item.id),
    title: item.name,
    quantity: item.qty,
    currency_id: 'CLP',
    unit_price: item.price
  }));

  if (deliveryFee > 0) {
    preferenceItems.push({
      id: 'delivery',
      title: 'Delivery en Arica',
      quantity: 1,
      currency_id: 'CLP',
      unit_price: deliveryFee
    });
  }

  try {
    const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${MP_ACCESS_TOKEN}`
      },
      body: JSON.stringify({
        items: preferenceItems,
        payer: {
          name: customer_name || '',
          phone: phone ? { number: phone } : undefined
        },
        back_urls: {
          success: `${PUBLIC_URL}/?pago=exitoso&pedido=${orderId}`,
          failure: `${PUBLIC_URL}/?pago=fallido&pedido=${orderId}`,
          pending: `${PUBLIC_URL}/?pago=pendiente&pedido=${orderId}`
        },
        auto_return: 'approved',
        external_reference: String(orderId),
        notification_url: `${PUBLIC_URL}/api/mercadopago/webhook`
      })
    });

    if (!response.ok) {
      const error = await response.text();
      console.error('Error de Mercado Pago:', error);

      db.prepare(`
        UPDATE orders
        SET status = 'cancelado', payment_status = 'error'
        WHERE id = ?
      `).run(orderId);

      return res.status(502).json({ error: 'No se pudo crear el pago en Mercado Pago' });
    }

    const preference = await response.json();

    db.prepare('UPDATE orders SET preference_id = ? WHERE id = ?')
      .run(preference.id, orderId);

    const lines = validated
      .map(item => `- ${item.qty} x ${item.name} — $${(item.price * item.qty).toLocaleString('es-CL')}`)
      .join('\n');

    const deliveryText = method === 'delivery'
      ? `Delivery: $${deliveryFee.toLocaleString('es-CL')}\nDirección: ${address}`
      : 'Retiro en local';

    const message = [
      'Hola Campo & Parrilla! Confirmé mi pedido',
      `#${orderId}:`,
      '',
      lines,
      '',
      deliveryText,
      `Total pagado: $${total.toLocaleString('es-CL')} CLP`
    ].join('\n');

    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

    res.json({
      ok: true,
      order_id: orderId,
      subtotal,
      delivery_fee: deliveryFee,
      total,
      payment_url: preference.init_point,
      whatsapp_url: whatsappUrl
    });
  } catch (error) {
    console.error(error);

    db.prepare(`
      UPDATE orders
      SET status = 'cancelado', payment_status = 'error'
      WHERE id = ?
    `).run(orderId);

    res.status(500).json({ error: 'Error al conectar con Mercado Pago' });
  }
});

app.post('/api/mercadopago/webhook', async (req, res) => {
  try {
    const { type, data } = req.body || {};

    if (type !== 'payment' || !data?.id) {
      return res.sendStatus(200);
    }

    const response = await fetch(`https://api.mercadopago.com/v1/payments/${data.id}`, {
      headers: {
        Authorization: `Bearer ${MP_ACCESS_TOKEN}`
      }
    });

    if (!response.ok) {
      return res.sendStatus(200);
    }

    const payment = await response.json();
    const orderId = payment.external_reference;

    if (!orderId) {
      return res.sendStatus(200);
    }

    const paymentStatus = payment.status === 'approved'
      ? 'pagado'
      : ['pending', 'in_process'].includes(payment.status)
        ? 'pendiente'
        : 'rechazado';

    const orderStatus = payment.status === 'approved'
      ? 'pagado'
      : payment.status === 'rejected'
        ? 'cancelado'
        : 'nuevo';

    db.prepare(`
      UPDATE orders
      SET payment_status = ?, payment_id = ?, status = ?
      WHERE id = ?
    `).run(paymentStatus, String(payment.id), orderStatus, orderId);

    res.sendStatus(200);
  } catch (error) {
    console.error(error);
    res.sendStatus(500);
  }
});

app.get('/api/admin/products', requireAdmin, (req, res) => {
  res.json(db.prepare('SELECT * FROM products ORDER BY id DESC').all());
});

app.post('/api/admin/products', requireAdmin, (req, res) => {
  const { name, price, image } = req.body || {};

  if (!name || !Number(price)) {
    return res.status(400).json({ error: 'Nombre y precio son obligatorios' });
  }

  const result = db.prepare(`
    INSERT INTO products (name, price, image)
    VALUES (?, ?, ?)
  `).run(String(name).trim(), Number(price), image || '');

  res.json({ ok: true, id: result.lastInsertRowid });
});

app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
  const { name, price, image, active } = req.body || {};

  if (!name || !Number(price)) {
    return res.status(400).json({ error: 'Nombre y precio son obligatorios' });
  }

  db.prepare(`
    UPDATE products
    SET name = ?, price = ?, image = ?, active = ?
    WHERE id = ?
  `).run(String(name).trim(), Number(price), image || '', active ? 1 : 0, req.params.id);

  res.json({ ok: true });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();

  res.json(orders.map(order => ({
    ...order,
    items: JSON.parse(order.items)
  })));
});

app.put('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
  const allowed = [
    'nuevo',
    'pagado',
    'preparando',
    'en_camino',
    'entregado',
    'cancelado'
  ];

  const { status } = req.body || {};

  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Estado inválido' });
  }

  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ ok: true });
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

app.listen(process.env.PORT || 3000, () => {
  console.log(`Campo & Parrilla corriendo en http://localhost:${process.env.PORT || 3000}`);
});
