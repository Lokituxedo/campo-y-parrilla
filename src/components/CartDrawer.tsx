import { useEffect, useState } from 'react';
import { Loader2, Minus, Plus, Trash2, X } from 'lucide-react';
import type { DeliveryMethod, Product, StoreConfig } from '../types.ts';

export interface CartEntry {
  product: Product;
  qty: number;
}

interface CartDrawerProps {
  open: boolean;
  cart: CartEntry[];
  products: Product[];
  config: StoreConfig;
  onClose: () => void;
  onAddProduct: (product: Product) => void;
  onUpdateQty: (productId: number, delta: number) => void;
  onRemoveItem: (productId: number) => void;
  onOrderSuccess: (orderResult: {
    orderId: number;
    total: number;
    whatsappUrl: string;
    paymentMode: 'mercadopago' | 'whatsapp';
  }) => void;
}

export function CartDrawer({
  open,
  cart,
  products,
  config,
  onClose,
  onAddProduct,
  onUpdateQty,
  onRemoveItem,
  onOrderSuccess,
}: CartDrawerProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('pickup');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const subtotal = cart.reduce((sum, entry) => sum + entry.product.price * entry.qty, 0);
  const deliveryFee = deliveryMethod === 'delivery' ? config.delivery_fee : 0;
  const total = subtotal + deliveryFee;
  const remainingForMinimum = Math.max(0, config.min_order - subtotal);
  const progressPct =
    config.min_order > 0 ? Math.min(100, Math.round((subtotal / config.min_order) * 100)) : 100;
  const canSubmit = cart.length > 0 && remainingForMinimum === 0 && !submitting;

  // Sugerencia inteligente con producto ancla (Huevos de granja) cuando falta mínimo o no hay huevos en el carro
  const hasAnyEgg = cart.some(e => e.product.category === 'Granja');
  const eggCandidates = products.filter(p => p.category === 'Granja');
  const suggestedComplement =
    !hasAnyEgg && eggCandidates.length > 0
      ? eggCandidates[0]
      : remainingForMinimum > 0
        ? eggCandidates.find(p => p.price >= remainingForMinimum) || eggCandidates[0]
        : null;

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;

    if (customerName.trim().length < 2) {
      setError('Ingresa tu nombre completo.');
      return;
    }
    if (phone.trim().length < 7) {
      setError('Ingresa un teléfono de contacto válido.');
      return;
    }
    if (deliveryMethod === 'delivery' && address.trim().length < 5) {
      setError('Ingresa tu dirección de entrega en Arica.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: customerName.trim(),
          phone: phone.trim(),
          address: deliveryMethod === 'delivery' ? address.trim() : '',
          delivery_method: deliveryMethod,
          items: cart.map(entry => ({ id: entry.product.id, qty: entry.qty })),
          idempotency_key: idempotencyKey,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo procesar el pedido.');
      }

      setIdempotencyKey(crypto.randomUUID());

      if (data.payment_mode === 'mercadopago' && data.payment_url) {
        onOrderSuccess({
          orderId: data.order_id,
          total: data.total,
          whatsappUrl: data.whatsapp_url,
          paymentMode: 'mercadopago',
        });
        window.location.href = data.payment_url;
        return;
      }

      onOrderSuccess({
        orderId: data.order_id,
        total: data.total,
        whatsappUrl: data.whatsapp_url,
        paymentMode: 'whatsapp',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al enviar el pedido.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1F1D1B]/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white h-full flex flex-col border-l border-[#E8E3DA] shadow-2xl">
        <div className="px-6 py-4 border-b border-[#E8E3DA] flex items-center justify-between">
          <h2 id="cart-drawer-title" className="font-[var(--font-display)] text-lg font-bold text-[#1F1D1B]">
            Tu pedido
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar carro"
            className="p-2 text-[#6B655E] hover:text-[#1F1D1B] rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {cart.length === 0 ? (
            <div className="py-12 text-center space-y-4">
              <p className="text-base font-semibold text-[#1F1D1B]">Tu carro está vacío</p>
              <p className="text-sm text-[#6B655E]">
                Comienza agregando huevos de granja o cortes seleccionados del catálogo.
              </p>
              {eggCandidates.length > 0 && (
                <button
                  type="button"
                  onClick={() => onAddProduct(eggCandidates[0])}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2D4F3E] hover:bg-[#223C2F] rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    Agregar {eggCandidates[0].name} (${eggCandidates[0].price.toLocaleString('es-CL')})
                  </span>
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-[#F0ECE4]">
                {cart.map(({ product, qty }) => (
                  <li key={product.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#1F1D1B] truncate">{product.name}</p>
                      <p className="text-xs font-mono tabular-nums text-[#6B655E] mt-0.5">
                        ${product.price.toLocaleString('es-CL')} c/u
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center border border-[#E8E3DA] rounded-lg bg-[#FAF8F5]">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(product.id, -1)}
                          aria-label={`Disminuir ${product.name}`}
                          className="w-8 h-8 flex items-center justify-center text-[#3F3B36] hover:text-[#1F1D1B] cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-mono tabular-nums font-semibold text-[#1F1D1B]">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(product.id, 1)}
                          aria-label={`Aumentar ${product.name}`}
                          className="w-8 h-8 flex items-center justify-center text-[#3F3B36] hover:text-[#1F1D1B] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(product.id)}
                        aria-label={`Eliminar ${product.name}`}
                        className="p-2 text-[#8A837A] hover:text-[#9B2C2C] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Barra de progreso hacia pedido mínimo */}
              <div className="bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#3F3B36]">
                    {remainingForMinimum > 0 ? (
                      <>
                        Te faltan{' '}
                        <strong className="font-mono tabular-nums text-[#1F1D1B]">
                          ${remainingForMinimum.toLocaleString('es-CL')}
                        </strong>{' '}
                        para el mínimo (${config.min_order.toLocaleString('es-CL')})
                      </>
                    ) : (
                      <span className="font-semibold text-[#2D4F3E]">
                        Mínimo de compra alcanzado
                      </span>
                    )}
                  </span>
                  <span className="font-mono tabular-nums text-[#6B655E]">{progressPct}%</span>
                </div>
                <div className="h-1.5 w-full bg-[#E8E3DA] rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      remainingForMinimum === 0 ? 'bg-[#264635]' : 'bg-[#C2410C]'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {suggestedComplement && (
                  <div className="pt-1 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#57524C] truncate">
                      Sugerencia: <strong>{suggestedComplement.name}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddProduct(suggestedComplement)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-[#2D4F3E] bg-white border border-[#2D4F3E]/30 hover:border-[#2D4F3E] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>${suggestedComplement.price.toLocaleString('es-CL')}</span>
                    </button>
                  </div>
                )}
              </div>

              <form id="checkout-form" onSubmit={handleCheckout} className="space-y-4 pt-2 border-t border-[#E8E3DA]">
                <div>
                  <span className="block text-xs font-semibold uppercase tracking-wide text-[#57524C] mb-2">
                    Método de entrega
                  </span>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-[#ECE8E1] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('pickup')}
                      className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        deliveryMethod === 'pickup'
                          ? 'bg-white text-[#1F1D1B] shadow-sm'
                          : 'text-[#57524C] hover:text-[#1F1D1B]'
                      }`}
                    >
                      Retiro en local ($0)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('delivery')}
                      className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        deliveryMethod === 'delivery'
                          ? 'bg-white text-[#1F1D1B] shadow-sm'
                          : 'text-[#57524C] hover:text-[#1F1D1B]'
                      }`}
                    >
                      Delivery (${config.delivery_fee.toLocaleString('es-CL')})
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label htmlFor="checkout-name" className="block text-xs font-medium text-[#3F3B36] mb-1">
                      Nombre completo
                    </label>
                    <input
                      id="checkout-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={e => setCustomerName(e.target.value)}
                      placeholder="Camila Rojas"
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg text-[#1F1D1B] focus:outline-none focus:border-[#2D4F3E]"
                    />
                  </div>

                  <div>
                    <label htmlFor="checkout-phone" className="block text-xs font-medium text-[#3F3B36] mb-1">
                      Teléfono / WhatsApp
                    </label>
                    <input
                      id="checkout-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      placeholder="+56 9 1234 5678"
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg text-[#1F1D1B] focus:outline-none focus:border-[#2D4F3E]"
                    />
                  </div>

                  {deliveryMethod === 'delivery' && (
                    <div>
                      <label htmlFor="checkout-address" className="block text-xs font-medium text-[#3F3B36] mb-1">
                        Dirección de entrega en Arica
                      </label>
                      <input
                        id="checkout-address"
                        type="text"
                        required
                        value={address}
                        onChange={e => setAddress(e.target.value)}
                        placeholder="Av. Santa María 2450, depto 302"
                        className="w-full min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg text-[#1F1D1B] focus:outline-none focus:border-[#2D4F3E]"
                      />
                    </div>
                  )}
                </div>

                {error && (
                  <div
                    role="alert"
                    className="text-xs text-[#7D2020] bg-red-50 border border-red-200 rounded-lg px-3 py-2.5"
                  >
                    {error}
                  </div>
                )}
              </form>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="px-6 py-4 border-t border-[#E8E3DA] bg-[#FAF8F5] space-y-3">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-[#57524C]">
                <span>Subtotal productos</span>
                <span className="font-mono tabular-nums">${subtotal.toLocaleString('es-CL')}</span>
              </div>
              <div className="flex justify-between text-[#57524C]">
                <span>{deliveryMethod === 'delivery' ? 'Delivery Arica' : 'Retiro en local'}</span>
                <span className="font-mono tabular-nums">${deliveryFee.toLocaleString('es-CL')}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#1F1D1B] pt-1.5 border-t border-[#E8E3DA]">
                <span>Total</span>
                <span className="font-mono tabular-nums">${total.toLocaleString('es-CL')} CLP</span>
              </div>
            </div>

            <button
              type="submit"
              form="checkout-form"
              disabled={!canSubmit}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Procesando pedido...</span>
                </>
              ) : config.mercadopago_enabled ? (
                <span>Pagar con Mercado Pago</span>
              ) : (
                <span>Confirmar pedido por WhatsApp</span>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
