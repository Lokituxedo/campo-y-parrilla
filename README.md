# Campo & Parrilla — Arica

Tienda de carnes premium del sur y huevos de granja con retiro en local, delivery
propio, pago vía Mercado Pago (o coordinación por WhatsApp cuando MP no está
configurado), asistente de pedidos con Gemini y panel de administración.

## Desarrollo local

Requisitos: **Node.js >= 22** (ver `engines` en `package.json`). `better-sqlite3`
es un módulo nativo: si cambias de versión de Node, ejecuta
`npm rebuild better-sqlite3` después de `npm install`.

```bash
npm install
cp .env.example .env.local   # edita los valores
npm run dev
```

La app queda en `http://localhost:3000`. `npm run dev` usa `tsx` y monta Vite
como middleware, con HMR activo salvo que `DISABLE_HMR=true`.

## Producción (AI Studio / servidor Node)

1. `npm install` (instala también `tsx`, necesario para `npm run start`).
2. `npm run build` genera `dist/` con el frontend.
3. Definir variables de entorno (ver `.env.example`) y arrancar:

```bash
NODE_ENV=production npm run start
```

Con `NODE_ENV=production` el servidor deja de montar Vite y sirve `dist/`
directamente. Si la variable no está definida, se levanta el modo desarrollo.

### Variables obligatorias en producción

| Variable | Uso |
|---|---|
| `JWT_SECRET` | Clausura de sesiones admin y tokens de comprobante; **debe ser estable entre reinicios** (≥ 32 caracteres). |
| `ADMIN_USER` / `ADMIN_PASS_HASH` | Usuario y hash bcrypt del administrador. Si no hay hash, se usa `ADMIN_PASS` (evitar `admin123`). |
| `PUBLIC_URL` o `APP_URL` | Canónico: `https://campoyparrilla.cl`. Lo usan las `back_urls` y el webhook de Mercado Pago. **No dejar `localhost` en producción.** |
| `PORT` | Puerto de escucha (default 3000). |
| `DB_PATH` | Ruta a `campo.db`; usar una ruta persistente. |

### Opcionales

| Variable | Uso |
|---|---|
| `GEMINI_API_KEY` | Habilita `POST /api/ai/recommend` y el asistente del storefront. Sin ella, el asistente queda oculto. |
| `MERCADOPAGO_ACCESS_TOKEN` | Lo ingresa el cliente en el despliegue. Sin él, los pedidos se coordinan por WhatsApp. |
| `MERCADOPAGO_WEBHOOK_SECRET` | Lo ingresa el cliente junto al token. **Obligatorio si se activa MP**; sin él la firma del webhook no se verifica. |
| `WHATSAPP_NUMBER` | Número destino de los pedidos coordinados (solo dígitos). |
| `MIN_ORDER` / `DELIVERY_FEE` | Mínimo del carrito y costo de delivery, en CLP. |

En AI Studio, `GEMINI_API_KEY` y `APP_URL` se inyectan automáticamente; el resto
se configura como secretos/variables del despliegue.

### Dominios

Canónico: `https://campoyparrilla.cl`. `https://www.campoyparrilla.cl` debe
redirigir al canónico mediante una **regla de redirección en Cloudflare**
(DNS/proxy), no dentro de la app: así se evita que el entorno de prueba de AI
Studio (`*.ai.studio/apps/...`) sea redirigido al dominio de producción.

### Entrega de Mercado Pago al cliente

El código ya está listo; el cliente solo debe cargar dos secretos y reiniciar:

1. `MERCADOPAGO_ACCESS_TOKEN` (token de su cuenta).
2. `MERCADOPAGO_WEBHOOK_SECRET` (secreto para verificar la firma HMAC).

Con eso, el storefront cambia el botón a «Pagar con Mercado Pago», se crea la
preferencia y el webhook queda expuesto en
`https://campoyparrilla.cl/api/mercadopago/webhook`. Las `back_urls` apuntan a
`https://campoyparrilla.cl/?pago=...&pedido=...&token=...`. Verificar con
`GET /api/health`: `mercadopago` debe pasar de `false` a `true`.

Mientras esos valores estén vacíos, la tienda opera en modo WhatsApp y el panel
permite marcar manualmente el pago de cada pedido.

## Rutas de la API

- Públicas: `GET /api/health`, `/api/config`, `/api/products`,
  `POST /api/ai/recommend`, `POST /api/orders`,
  `GET /api/orders/:id/summary?token=...`, `POST /api/mercadopago/webhook`.
- Admin (cookie JWT): `POST /api/login`, `/api/logout`,
  `GET /api/admin/session`, `/api/admin/products`, `/api/admin/orders`,
  CRUD de productos, `PUT /api/admin/orders/:id/status` y
  `PUT /api/admin/orders/:id/payment-status`.

## Verificación rápida

```bash
curl -s localhost:3000/api/health
# {"ok":true,"db":true,"mercadopago":false,"ai":false}
# Con GEMINI_API_KEY y el token de MP cargados: "ai":true, "mercadopago":true

curl -s localhost:3000/api/products | head -c 200
curl -s -X POST localhost:3000/api/login \
  -H 'Content-Type: application/json' \
  -d '{"user":"admin","password":"TU_PASSWORD"}' -c /tmp/cookies.txt
curl -s -b /tmp/cookies.txt localhost:3000/api/admin/session
curl -s -b /tmp/cookies.txt 'localhost:3000/api/admin/orders?page=1&limit=10&status=todos'
```

Prueba de checkout sin MP: agregar productos por el storefront, confirmar el
pedido y revisar que el link de WhatsApp incluya el número de pedido y el total.

Prueba con MP: configurar token + `PUBLIC_URL` HTTPS + webhook secret, crear un
pedido, pagar con tarjeta de prueba y confirmar que `/api/admin/orders` muestre
`payment_status: pagado` y `status: pagado`.

## Notas de operación

- `campo.db` se crea automáticamente con WAL y se siembra una vez con 7 productos.
  Las ediciones del panel se conservan entre reinicios (la siembra usa un marcador
  en la tabla `meta`).
- Los reintentos de `POST /api/orders` con el mismo `idempotency_key` devuelven la
  misma orden y el mismo enlace de pago de Mercado Pago.
- El panel permite marcar manualmente el pago de pedidos coordinados por
  WhatsApp; las métricas de ingresos se calculan sobre `payment_status = pagado`.
- El caché del catálogo y los rate limiters son por instancia de Node.

## Migración futura

El objetivo es mover la API a Cloudflare Workers + D1 + Workers AI. Ese cambio
requiere reescribir el servidor (Express/`better-sqlite3`/`fs` no son
compatibles con Workers); esta versión Node/SQLite es la estable para desplegar
en AI Studio.
