import Database from 'better-sqlite3';
import type {
  Order,
  OrderItem,
  OrderStats,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCategory,
} from '../types.ts';
import { config } from './config.ts';

export const db = new Database(config.dbPath);

// Pragmas optimizados para concurrencia y durabilidad en producción
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');
db.pragma('cache_size = -64000');
db.pragma('temp_store = MEMORY');

db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Granja',
    description TEXT NOT NULL DEFAULT '',
    unit_info TEXT NOT NULL DEFAULT '',
    yield_info TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL CHECK (price > 0),
    image TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    is_anchor INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    delivery_method TEXT NOT NULL DEFAULT 'pickup' CHECK (delivery_method IN ('pickup', 'delivery')),
    delivery_fee INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
    items TEXT NOT NULL,
    subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
    total INTEGER NOT NULL CHECK (total >= 0),
    status TEXT NOT NULL DEFAULT 'nuevo',
    payment_status TEXT NOT NULL DEFAULT 'pendiente',
    payment_id TEXT,
    preference_id TEXT,
    idempotency_key TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

function ensureColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some(c => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('products', 'category', "TEXT NOT NULL DEFAULT 'Granja'");
ensureColumn('products', 'description', "TEXT NOT NULL DEFAULT ''");
ensureColumn('products', 'unit_info', "TEXT NOT NULL DEFAULT ''");
ensureColumn('products', 'yield_info', "TEXT NOT NULL DEFAULT ''");
ensureColumn('products', 'is_anchor', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('products', 'sort_order', 'INTEGER NOT NULL DEFAULT 100');
ensureColumn('products', 'updated_at', "TEXT NOT NULL DEFAULT ''");
ensureColumn('orders', 'idempotency_key', 'TEXT');
ensureColumn('orders', 'payment_url', 'TEXT');
ensureColumn('orders', 'updated_at', "TEXT NOT NULL DEFAULT ''");

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_products_active_order ON products (active, is_anchor DESC, sort_order ASC, id ASC);
  CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (status, id DESC);
  CREATE INDEX IF NOT EXISTS idx_orders_payment_id ON orders (payment_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency ON orders (idempotency_key) WHERE idempotency_key IS NOT NULL;
`);

interface SeedProduct {
  name: string;
  category: ProductCategory;
  description: string;
  unit_info: string;
  yield_info: string;
  price: number;
  image: string;
  is_anchor: number;
  sort_order: number;
}

const CATALOG_PRODUCTS: SeedProduct[] = [
  {
    name: 'Bandeja Huevos Granja 30 un.',
    category: 'Granja',
    description: 'Nuestro producto más vendido: selección fresca de gallinas de libre pastoreo en tonos café y azul araucano.',
    unit_info: '30 unidades · Libre pastoreo',
    yield_info: 'Rendimiento hogar semanal',
    price: 10990,
    image: '/src/assets/images/product_huevos_bandeja_1794959901472.jpg',
    is_anchor: 1,
    sort_order: 1,
  },
  {
    name: 'Huevos Granja Docena',
    category: 'Granja',
    description: 'Docena fresca de gallinas de libre pastoreo, recolección seleccionada y empaque limpio.',
    unit_info: '12 unidades · Libre pastoreo',
    yield_info: 'Ideal para desayuno o complemento',
    price: 4990,
    image: '/src/assets/images/product_huevos_docena_1794959901270.jpg',
    is_anchor: 1,
    sort_order: 2,
  },
  {
    name: 'Lomo Vetado 1kg',
    category: 'Vacuno',
    description: 'Corte marmolado de ganado del sur, jugoso y tierno a la brasa o sartén.',
    unit_info: '1 kg · Sellado al vacío',
    yield_info: 'Rinde 3 a 4 personas',
    price: 12990,
    image: '/src/assets/images/product_lomo_vetado_1794958680733.jpg',
    is_anchor: 0,
    sort_order: 10,
  },
  {
    name: 'Asado de Tira 1kg',
    category: 'Vacuno',
    description: 'Costilla de vacuno con hueso, corte parejo ideal para fuego medio y cocción pausada.',
    unit_info: '1 kg · Sellado al vacío',
    yield_info: 'Rinde 3 personas',
    price: 11490,
    image: '/src/assets/images/product_asado_tira_1794958680818.jpg',
    is_anchor: 0,
    sort_order: 20,
  },
  {
    name: 'Entraña 500g',
    category: 'Vacuno',
    description: 'Corte delgado de sabor intenso para sellado rápido vuelta y vuelta.',
    unit_info: '500 g · Sellado al vacío',
    yield_info: 'Rinde 2 personas',
    price: 13990,
    image: '/src/assets/images/product_entrana_1794958681347.jpg',
    is_anchor: 0,
    sort_order: 30,
  },
  {
    name: 'Costillar Cerdo 1kg',
    category: 'Cerdo y Embutidos',
    description: 'Costillar entero de cerdo nacional, listo para adobo, horno o parrilla.',
    unit_info: '1 kg · Refrigerado',
    yield_info: 'Rinde 3 personas',
    price: 10990,
    image: '/src/assets/images/product_costillar_1794958681819.jpg',
    is_anchor: 0,
    sort_order: 40,
  },
  {
    name: 'Chorizo Artesanal 500g',
    category: 'Cerdo y Embutidos',
    description: 'Embutido artesanal con orégano y ají de color, ideal para picoteo previo a la brasa.',
    unit_info: '500 g · Empaque fresco',
    yield_info: 'Rinde 4 a 5 porciones',
    price: 5490,
    image: '/src/assets/images/product_chorizo_1794958683215.jpg',
    is_anchor: 0,
    sort_order: 50,
  },
];

// Sincronización idempotente de catálogo inicial y corrección de imagen de huevos sin texto en inglés
const syncInitialCatalog = db.transaction(() => {
  const existingRows = db.prepare('SELECT id, name, image, unit_info FROM products').all() as Array<{
    id: number;
    name: string;
    image: string;
    unit_info: string;
  }>;

  if (existingRows.length === 0) {
    const insert = db.prepare(`
      INSERT INTO products (name, category, description, unit_info, yield_info, price, image, is_anchor, sort_order)
      VALUES (@name, @category, @description, @unit_info, @yield_info, @price, @image, @is_anchor, @sort_order)
    `);
    for (const item of CATALOG_PRODUCTS) {
      insert.run(item);
    }
    return;
  }

  // Reemplaza la imagen antigua con texto en inglés si existe en BD previa
  db.prepare(`
    UPDATE products
    SET image = '/src/assets/images/product_huevos_docena_1794959901270.jpg',
        is_anchor = 1,
        sort_order = 2,
        updated_at = CURRENT_TIMESTAMP
    WHERE image = '/src/assets/images/product_huevos_granja_1794958681895.jpg'
       OR name = 'Huevos Granja Docena'
  `).run();

  // Asegura la bandeja de 30 huevos como producto ancla si la BD ya existía sin ella
  const hasBandeja = existingRows.some(r => r.name === 'Bandeja Huevos Granja 30 un.');
  if (!hasBandeja) {
    const bandeja = CATALOG_PRODUCTS[0];
    db.prepare(`
      INSERT INTO products (name, category, description, unit_info, yield_info, price, image, is_anchor, sort_order)
      VALUES (@name, @category, @description, @unit_info, @yield_info, @price, @image, @is_anchor, @sort_order)
    `).run(bandeja);
  }

  // Completa unit_info / yield_info / sort_order en registros existentes que estén vacíos
  const updateSpecs = db.prepare(`
    UPDATE products
    SET unit_info = CASE WHEN unit_info = '' THEN @unit_info ELSE unit_info END,
        yield_info = CASE WHEN yield_info = '' THEN @yield_info ELSE yield_info END,
        is_anchor = @is_anchor,
        sort_order = @sort_order,
        updated_at = CURRENT_TIMESTAMP
    WHERE name = @name
  `);
  for (const item of CATALOG_PRODUCTS) {
    updateSpecs.run(item);
  }
});

// La corrección del catálogo semilla se aplica UNA SOLA VEZ: si se ejecutara en
// cada arranque, sobrescribiría la imagen, el producto ancla y el orden de sort
// que el administrador haya editado desde el panel.
const catalogSeedMarker = db
  .prepare<[string], { value: string }>('SELECT value FROM meta WHERE key = ?')
  .get('catalog_seed_v2');
if (!catalogSeedMarker) {
  syncInitialCatalog();
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(
    'catalog_seed_v2',
    new Date().toISOString()
  );
}

const stmts = {
  getActiveProducts: db.prepare<[], Product>(`
    SELECT id, name, category, description, unit_info, yield_info, price, image, active, is_anchor, sort_order
    FROM products
    WHERE active = 1
    ORDER BY is_anchor DESC, sort_order ASC, id ASC
  `),
  getAllProducts: db.prepare<[], Product>(`
    SELECT id, name, category, description, unit_info, yield_info, price, image, active, is_anchor, sort_order, created_at, updated_at
    FROM products
    ORDER BY is_anchor DESC, sort_order ASC, id DESC
  `),
  getActiveProductById: db.prepare<[number], Product>(`
    SELECT id, name, category, description, unit_info, yield_info, price, image, active, is_anchor, sort_order
    FROM products
    WHERE id = ? AND active = 1
  `),
  getProductById: db.prepare<[number], Product>(`
    SELECT id, name, category, description, unit_info, yield_info, price, image, active, is_anchor, sort_order
    FROM products
    WHERE id = ?
  `),
  insertProduct: db.prepare(`
    INSERT INTO products (name, category, description, unit_info, yield_info, price, image, active, is_anchor, sort_order, updated_at)
    VALUES (@name, @category, @description, @unit_info, @yield_info, @price, @image, 1, @is_anchor, @sort_order, CURRENT_TIMESTAMP)
  `),
  updateProduct: db.prepare(`
    UPDATE products
    SET name = @name,
        category = @category,
        description = @description,
        unit_info = @unit_info,
        yield_info = @yield_info,
        price = @price,
        image = @image,
        active = @active,
        is_anchor = @is_anchor,
        sort_order = @sort_order,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = @id
  `),
  toggleProductActive: db.prepare(`
    UPDATE products
    SET active = @active, updated_at = CURRENT_TIMESTAMP
    WHERE id = @id
  `),
  deleteProduct: db.prepare<[number]>('DELETE FROM products WHERE id = ?'),
  getOrderByIdempotencyKey: db.prepare<[string], RawOrderRow>(`
    SELECT * FROM orders WHERE idempotency_key = ?
  `),
  getOrderById: db.prepare<[number], RawOrderRow>(`
    SELECT * FROM orders WHERE id = ?
  `),
  insertOrder: db.prepare(`
    INSERT INTO orders (
      customer_name, phone, address, delivery_method, delivery_fee,
      items, subtotal, total, status, payment_status, idempotency_key, updated_at
    )
    VALUES (
      @customer_name, @phone, @address, @delivery_method, @delivery_fee,
      @items, @subtotal, @total, @status, @payment_status, @idempotency_key, CURRENT_TIMESTAMP
    )
  `),
  updateOrderPreference: db.prepare<[string, number | bigint]>(`
    UPDATE orders SET preference_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `),
  updateOrderPaymentUrl: db.prepare<[string, number | bigint]>(`
    UPDATE orders SET payment_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `),
  updateOrderPaymentStatus: db.prepare<[PaymentStatus, number | bigint]>(`
    UPDATE orders SET payment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `),
  updateOrderFailure: db.prepare<[OrderStatus, PaymentStatus, number | bigint]>(`
    UPDATE orders SET status = ?, payment_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `),
  updateOrderPaymentWebhook: db.prepare<[PaymentStatus, string, OrderStatus, number | bigint]>(`
    UPDATE orders
    SET payment_status = ?,
        payment_id = ?,
        status = CASE
          WHEN status IN ('preparando', 'en_camino', 'entregado', 'cancelado') THEN status
          ELSE ?
        END,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `),
  updateOrderStatus: db.prepare<[OrderStatus, number]>(`
    UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
  `),
  getOrderStats: db.prepare<[], OrderStats>(`
    SELECT
      COUNT(*) AS total_orders,
      COALESCE(SUM(CASE WHEN payment_status = 'pagado' THEN 1 ELSE 0 END), 0) AS paid_orders,
      COALESCE(SUM(CASE WHEN status IN ('nuevo', 'pagado', 'preparando', 'en_camino') THEN 1 ELSE 0 END), 0) AS pending_orders,
      COALESCE(SUM(CASE WHEN payment_status = 'pagado' THEN total ELSE 0 END), 0) AS total_revenue
    FROM orders
  `),
  ping: db.prepare('SELECT 1 AS ok'),
};

interface RawOrderRow {
  id: number;
  customer_name: string;
  phone: string;
  address: string;
  delivery_method: 'pickup' | 'delivery';
  delivery_fee: number;
  items: string;
  subtotal: number;
  total: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_id: string | null;
  preference_id: string | null;
  payment_url: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at?: string;
}

function hydrateOrder(row: RawOrderRow): Order {
  let parsedItems: OrderItem[] = [];
  try {
    parsedItems = JSON.parse(row.items) as OrderItem[];
  } catch {
    parsedItems = [];
  }
  return {
    id: row.id,
    customer_name: row.customer_name,
    phone: row.phone,
    address: row.address,
    delivery_method: row.delivery_method,
    delivery_fee: row.delivery_fee,
    items: parsedItems,
    subtotal: row.subtotal,
    total: row.total,
    status: row.status,
    payment_status: row.payment_status,
    payment_id: row.payment_id,
    preference_id: row.preference_id,
    payment_url: row.payment_url,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function getActiveProducts(): Product[] {
  return stmts.getActiveProducts.all();
}

export function getAllProducts(): Product[] {
  return stmts.getAllProducts.all();
}

export function getProductById(id: number): Product | undefined {
  return stmts.getProductById.get(id);
}

export function createProduct(input: {
  name: string;
  category: ProductCategory;
  description: string;
  unit_info: string;
  yield_info: string;
  price: number;
  image: string;
  is_anchor: number;
  sort_order: number;
}): number {
  const result = stmts.insertProduct.run(input);
  return Number(result.lastInsertRowid);
}

export function updateProduct(input: {
  id: number;
  name: string;
  category: ProductCategory;
  description: string;
  unit_info: string;
  yield_info: string;
  price: number;
  image: string;
  active: number;
  is_anchor: number;
  sort_order: number;
}): boolean {
  const res = stmts.updateProduct.run(input);
  return res.changes > 0;
}

export function setProductActive(id: number, active: boolean): boolean {
  const res = stmts.toggleProductActive.run({ id, active: active ? 1 : 0 });
  return res.changes > 0;
}

export function deleteProduct(id: number): boolean {
  const res = stmts.deleteProduct.run(id);
  return res.changes > 0;
}

export const createOrderTransaction = db.transaction(
  (input: {
    customerName: string;
    phone: string;
    address: string;
    deliveryMethod: 'pickup' | 'delivery';
    deliveryFee: number;
    requestedItems: Array<{ id: number; qty: number }>;
    minOrder: number;
    paymentStatus: PaymentStatus;
    idempotencyKey: string | null;
  }): {
    existingOrder?: Order;
    orderId?: number;
    validatedItems?: OrderItem[];
    subtotal?: number;
    total?: number;
    error?: string;
    statusCode?: number;
  } => {
    if (input.idempotencyKey) {
      const existing = stmts.getOrderByIdempotencyKey.get(input.idempotencyKey);
      if (existing) {
        return { existingOrder: hydrateOrder(existing) };
      }
    }

    const consolidated = new Map<number, number>();
    for (const item of input.requestedItems) {
      const id = Number(item.id);
      const qty = Math.floor(Number(item.qty));
      if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(qty) || qty < 1 || qty > 99) {
        return { error: 'Cantidad o producto inválido en el carro', statusCode: 400 };
      }
      consolidated.set(id, Math.min(99, (consolidated.get(id) || 0) + qty));
    }

    const validatedItems: OrderItem[] = [];
    for (const [id, qty] of consolidated.entries()) {
      const product = stmts.getActiveProductById.get(id);
      if (!product) {
        return { error: `El producto #${id} ya no está disponible`, statusCode: 400 };
      }
      validatedItems.push({
        id: product.id,
        name: product.name,
        price: product.price,
        qty,
      });
    }

    const subtotal = validatedItems.reduce((sum, item) => sum + item.price * item.qty, 0);
    if (subtotal < input.minOrder) {
      return {
        error: `El pedido mínimo es $${input.minOrder.toLocaleString('es-CL')} CLP`,
        statusCode: 400,
      };
    }

    const total = subtotal + input.deliveryFee;
    const result = stmts.insertOrder.run({
      customer_name: input.customerName,
      phone: input.phone,
      address: input.deliveryMethod === 'delivery' ? input.address : '',
      delivery_method: input.deliveryMethod,
      delivery_fee: input.deliveryFee,
      items: JSON.stringify(validatedItems),
      subtotal,
      total,
      status: 'nuevo',
      payment_status: input.paymentStatus,
      idempotency_key: input.idempotencyKey,
    });

    return {
      orderId: Number(result.lastInsertRowid),
      validatedItems,
      subtotal,
      total,
    };
  }
);

export function setOrderPreferenceId(orderId: number, preferenceId: string) {
  stmts.updateOrderPreference.run(preferenceId, orderId);
}

export function setOrderPaymentUrl(orderId: number, paymentUrl: string) {
  const res = stmts.updateOrderPaymentUrl.run(paymentUrl, orderId);
  return res.changes > 0;
}

export function setOrderPaymentStatus(orderId: number, status: PaymentStatus) {
  const res = stmts.updateOrderPaymentStatus.run(status, orderId);
  return res.changes > 0;
}

export function markOrderPaymentError(orderId: number) {
  stmts.updateOrderFailure.run('cancelado', 'error', orderId);
}

export function applyWebhookPaymentUpdate(
  orderId: number,
  paymentStatus: PaymentStatus,
  paymentId: string,
  orderStatus: OrderStatus
) {
  stmts.updateOrderPaymentWebhook.run(paymentStatus, paymentId, orderStatus, orderId);
}

export function getOrderById(orderId: number): Order | null {
  const row = stmts.getOrderById.get(orderId);
  return row ? hydrateOrder(row) : null;
}

export function listOrdersPaginated(params: {
  status?: string;
  page: number;
  limit: number;
}): { orders: Order[]; total: number; stats: OrderStats } {
  const offset = (params.page - 1) * params.limit;
  const hasFilter = Boolean(params.status && params.status !== 'todos');

  const rows = hasFilter
    ? (db
        .prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC LIMIT ? OFFSET ?')
        .all(params.status, params.limit, offset) as RawOrderRow[])
    : (db
        .prepare('SELECT * FROM orders ORDER BY id DESC LIMIT ? OFFSET ?')
        .all(params.limit, offset) as RawOrderRow[]);

  const countRow = hasFilter
    ? (db.prepare('SELECT COUNT(*) AS count FROM orders WHERE status = ?').get(params.status) as {
        count: number;
      })
    : (db.prepare('SELECT COUNT(*) AS count FROM orders').get() as { count: number });

  return {
    orders: rows.map(hydrateOrder),
    total: countRow.count,
    stats: stmts.getOrderStats.get() ?? {
      total_orders: 0,
      paid_orders: 0,
      pending_orders: 0,
      total_revenue: 0,
    },
  };
}

export function updateOrderStatus(orderId: number, status: OrderStatus): boolean {
  const res = stmts.updateOrderStatus.run(status, orderId);
  return res.changes > 0;
}

export function checkDbHealth(): boolean {
  try {
    const res = stmts.ping.get() as { ok: number } | undefined;
    return res?.ok === 1;
  } catch {
    return false;
  }
}

export function closeDb() {
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();
  } catch (err) {
    console.error('[db] Error cerrando SQLite:', err);
  }
}
