# Campo & Parrilla — tienda solidaria con Mercado Pago

Sistema pensado para una pyme de Arica: tienda propia, pedidos guardados, pago con Mercado Pago, retiro en local y delivery propio.

## Decisión de producto

Para comenzar, la mejor opción es **no depender de Uber Eats, Rappi ni PedidosYa**.

Esas plataformas son útiles para conseguir clientes, pero implican comisiones, reglas propias y una operación adicional. Este sistema mantiene el control del negocio en manos de las emprendedoras:

- El cliente compra en la web propia.
- El pago se realiza con Mercado Pago.
- El pedido queda guardado en la base de datos.
- Ellas deciden si entregan con su propio reparto o coordinan el retiro.
- Uber Eats, Rappi o PedidosYa pueden sumarse después como canales externos.

## Instalación

```bash
npm install
npm start
```

- Tienda: http://localhost:3000
- Administración: http://localhost:3000/admin
- Usuario inicial: `admin`
- Contraseña inicial: `admin123`

## Configuración

Copia `.env.example` como `.env` y completa:

```env
JWT_SECRET=una-clave-larga-y-aleatoria
ADMIN_USER=tu-usuario
ADMIN_PASS=tu-contrasena-segura
WHATSAPP_NUMBER=56912345678
MIN_ORDER=15000
DELIVERY_FEE=3500
MERCADOPAGO_ACCESS_TOKEN=APP_USR-tu-access-token
PUBLIC_URL=https://tu-dominio.cl
PORT=3000
```

El número de WhatsApp debe usar formato internacional, sin `+`, espacios ni guiones.

## Métodos de entrega

| Método | Costo | Requiere dirección |
|---|---:|---|
| Retiro en local | $0 | No |
| Delivery propio | Configurable, por defecto $3.500 | Sí |

El costo de delivery se muestra antes de pagar y se incluye en el pago de Mercado Pago.

## Mercado Pago

La integración usa **Checkout Pro**:

1. El cliente arma el carrito.
2. Elige retiro o delivery propio.
3. El backend valida productos, cantidades y mínimo de compra.
4. Crea una preferencia de pago en Mercado Pago.
5. El cliente paga en la pasarela de Mercado Pago.
6. El webhook actualiza el pedido cuando el pago cambia de estado.

Configura el webhook HTTPS en Mercado Pago:

```text
https://tu-dominio.cl/api/mercadopago/webhook
```

Selecciona el evento **payment**. Para pruebas, usa credenciales de test y una URL HTTPS pública; `localhost` no puede recibir webhooks externos.

## Estados del pedido

| Estado de pago | Estado del pedido |
|---|---|
| `pendiente` | `nuevo` |
| `pagado` | `pagado` |
| `rechazado` | `cancelado` |
| `error` | `cancelado` |

Desde el panel se puede cambiar el estado operativo a:

- `preparando`
- `en camino`
- `entregado`
- `cancelado`

## Seguridad

- No publiques `MERCADOPAGO_ACCESS_TOKEN` ni `JWT_SECRET` en el código o repositorio.
- Usa HTTPS en producción.
- Cambia usuario y contraseña de administrador.
- Respalda `campo.db` periódicamente.
- Para un negocio en crecimiento, migra a PostgreSQL y usa un proveedor administrado.
