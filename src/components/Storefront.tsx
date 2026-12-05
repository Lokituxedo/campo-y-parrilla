import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import type { Order, Product, ProductCategory, StoreConfig } from '../types.ts';
import type { CartEntry } from './CartDrawer.tsx';
import { GrillAssistant } from './GrillAssistant.tsx';
import { OFFICIAL_LOGO_URL } from './Navbar.tsx';
import { ProductImage } from './ProductImage.tsx';
import { ProductModal } from './ProductModal.tsx';

interface StorefrontProps {
  products: Product[];
  loadingProducts: boolean;
  productsError: string | null;
  config: StoreConfig;
  cart: CartEntry[];
  paymentBanner: {
    status: 'exitoso' | 'fallido' | 'pendiente' | 'whatsapp';
    orderId?: number;
    total?: number;
    whatsappUrl?: string;
    orderSummary?: Order | null;
  } | null;
  onDismissBanner: () => void;
  onRetryProducts: () => void;
  onUpdateQty: (product: Product, delta: number) => void;
  onAddBatch: (items: Array<{ productId: number; qty: number }>) => void;
  onOpenCart: () => void;
}

type SortOption = 'featured' | 'price_asc' | 'price_desc';

const CATEGORIES: Array<'Todos' | ProductCategory> = [
  'Todos',
  'Granja',
  'Vacuno',
  'Cerdo y Embutidos',
];

export function Storefront({
  products,
  loadingProducts,
  productsError,
  config,
  cart,
  paymentBanner,
  onDismissBanner,
  onRetryProducts,
  onUpdateQty,
  onAddBatch,
  onOpenCart,
}: StorefrontProps) {
  const [selectedCategory, setSelectedCategory] = useState<'Todos' | ProductCategory>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [activeModalProduct, setActiveModalProduct] = useState<Product | null>(null);

  const cartQtyMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const entry of cart) {
      map.set(entry.product.id, entry.qty);
    }
    return map;
  }, [cart]);

  const anchorProduct = useMemo(
    () => products.find(p => p.is_anchor === 1) || products.find(p => p.category === 'Granja') || null,
    [products]
  );

  // Packs dinámicos calculados desde los productos vivos del servidor (sin precios fijos ni mock)
  const curatedPacks = useMemo(() => {
    if (products.length < 2) return [];
    const granjaItems = products.filter(p => p.category === 'Granja');
    const vacunoItems = products.filter(p => p.category === 'Vacuno');
    const cerdoItems = products.filter(p => p.category === 'Cerdo y Embutidos');

    const packs: Array<{
      id: string;
      title: string;
      kicker: string;
      subtitle: string;
      items: Product[];
      total: number;
    }> = [];

    const mainEgg = granjaItems[0];
    const mainBeef = vacunoItems[0];
    if (mainEgg && mainBeef) {
      const items = [mainEgg, mainBeef];
      packs.push({
        id: 'pack-despensa-brasas',
        kicker: 'Compra semanal · Cumple mínimo',
        title: 'Pack Despensa & Brasas',
        subtitle: 'Huevos de granja para toda la semana más corte estrella sellado al vacío.',
        items,
        total: items.reduce((s, p) => s + p.price, 0),
      });
    }

    const secondEgg = granjaItems[1] || granjaItems[0];
    const secondBeef = vacunoItems[1] || vacunoItems[0];
    const sausage = cerdoItems.find(p => p.name.toLowerCase().includes('chorizo')) || cerdoItems[0];
    const grillItems = [secondEgg, secondBeef, sausage].filter(
      (p): p is Product => Boolean(p)
    );
    // Evitar duplicados exactos en el segundo pack
    const uniqueGrill = grillItems.filter(
      (item, idx, arr) => arr.findIndex(x => x.id === item.id) === idx
    );
    if (uniqueGrill.length >= 2) {
      packs.push({
        id: 'pack-parrilla-nortina',
        kicker: 'Listo para encender el carbón',
        title: 'Pack Parrilla Nortina',
        subtitle: 'Combinación equilibrada de granja, vacuno y embutido artesanal para 4 a 5 personas.',
        items: uniqueGrill,
        total: uniqueGrill.reduce((s, p) => s + p.price, 0),
      });
    }

    return packs;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter(p => {
      const matchesCat = selectedCategory === 'Todos' || p.category === selectedCategory;
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.unit_info.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return list;
  }, [products, selectedCategory, searchQuery, sortBy]);

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.product.price * entry.qty, 0),
    [cart]
  );

  const cartItemCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.qty, 0),
    [cart]
  );

  const pairingForModal = useMemo(() => {
    if (!activeModalProduct) return null;
    if (activeModalProduct.category === 'Granja') {
      return products.find(p => p.category === 'Vacuno') || null;
    }
    return anchorProduct;
  }, [activeModalProduct, products, anchorProduct]);

  return (
    <main className={cartSubtotal > 0 ? 'pb-20' : ''}>
      {/* Banner post-checkout o retorno de Mercado Pago */}
      {paymentBanner && (
        <div className="bg-[#141210] border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div
              role="status"
              className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                paymentBanner.status === 'exitoso' || paymentBanner.status === 'whatsapp'
                  ? 'bg-[#264635] border-[#38664D] text-white'
                  : paymentBanner.status === 'pendiente'
                    ? 'bg-amber-950/90 border-amber-700 text-amber-50'
                    : 'bg-[#7F1D1D] border-red-700 text-red-50'
              }`}
            >
              <div className="flex items-start gap-3">
                {paymentBanner.status === 'exitoso' || paymentBanner.status === 'whatsapp' ? (
                  <CheckCircle2 className="w-5 h-5 text-[#E8D5B5] shrink-0 mt-0.5" />
                ) : paymentBanner.status === 'pendiente' ? (
                  <Clock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-red-200 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 text-sm">
                  <p className="font-semibold">
                    {paymentBanner.status === 'exitoso' &&
                      `Pedido #${paymentBanner.orderId ?? ''} confirmado`}
                    {paymentBanner.status === 'whatsapp' &&
                      `Pedido #${paymentBanner.orderId ?? ''} registrado para coordinar por WhatsApp`}
                    {paymentBanner.status === 'pendiente' &&
                      `Pago pendiente para el pedido #${paymentBanner.orderId ?? ''}`}
                    {paymentBanner.status === 'fallido' &&
                      `El pago del pedido #${paymentBanner.orderId ?? ''} no se completó`}
                  </p>
                  {paymentBanner.orderSummary && (
                    <p className="text-xs opacity-90">
                      {paymentBanner.orderSummary.items
                        .map(i => `${i.qty} × ${i.name}`)
                        .join(' · ')}{' '}
                      — Total{' '}
                      <span className="font-mono tabular-nums font-semibold">
                        ${paymentBanner.orderSummary.total.toLocaleString('es-CL')} CLP
                      </span>
                    </p>
                  )}
                  {!paymentBanner.orderSummary && paymentBanner.total !== undefined && (
                    <p className="text-xs opacity-90">
                      Total:{' '}
                      <span className="font-mono tabular-nums font-semibold">
                        ${paymentBanner.total.toLocaleString('es-CL')} CLP
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {paymentBanner.whatsappUrl && (
                  <a
                    href={paymentBanner.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 text-xs font-semibold text-[#141210] bg-[#E8D5B5] hover:bg-white rounded-lg transition-colors whitespace-nowrap"
                  >
                    Enviar comprobante por WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  onClick={onDismissBanner}
                  aria-label="Cerrar aviso"
                  className="p-1.5 opacity-80 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hero Editorial Oscuro alineado al Emblema Oficial */}
      <section className="relative bg-[#141210] text-[#F7F3EC] overflow-hidden border-b border-white/10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(194,65,12,0.16),transparent_55%)]"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-7">
              <div className="space-y-5">
                <div className="flex items-center gap-4">
                  <img
                    src={OFFICIAL_LOGO_URL}
                    alt="Emblema oficial de Campo & Parrilla: El sabor del Sur en la parrilla Nortina"
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover ring-1 ring-[#E8D5B5]/40 bg-[#0F0E0D] shrink-0"
                  />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#F97316]">
                      Arica · Emprendimiento local
                    </p>
                    <p className="font-[var(--font-display)] text-xl sm:text-2xl font-semibold tracking-wide text-[#E8D5B5]">
                      El sabor del Sur en la parrilla Nortina
                    </p>
                  </div>
                </div>

                <h1 className="font-[var(--font-display)] text-4xl sm:text-5xl lg:text-6xl font-bold uppercase tracking-tight text-[#F7F3EC] leading-[0.98] [text-wrap:balance]">
                  Huevos de granja frescos y cortes del Sur, directo a tu mesa
                </h1>

                <p className="text-base sm:text-lg text-[#D6CEC2] leading-relaxed max-w-xl">
                  Nuestro producto ancla en Arica son los{' '}
                  <strong className="font-semibold text-white">
                    huevos de gallinas de libre pastoreo
                  </strong>{' '}
                  en bandeja de 30 o docena, junto a cortes seleccionados sellados al vacío con
                  despacho refrigerado el mismo día.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {anchorProduct ? (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateQty(anchorProduct, 1);
                        onOpenCart();
                      }}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>
                        Pedir {anchorProduct.name} (${anchorProduct.price.toLocaleString('es-CL')})
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <a
                      href="#catalogo"
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Ver huevos y cortes</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                  )}
                  <a
                    href="#combos"
                    className="inline-flex items-center justify-center min-h-[48px] px-5 py-3 text-sm font-semibold text-[#F5EFE6] bg-white/5 border border-white/20 hover:border-[#F97316] hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Ver packs listos
                  </a>
                </div>
              </div>

              <div className="pt-5 border-t border-white/15 grid grid-cols-3 gap-4 text-xs sm:text-sm">
                <div>
                  <p className="text-[#A89F91]">Pedido mínimo</p>
                  <p className="font-mono tabular-nums font-semibold text-white mt-0.5">
                    ${config.min_order.toLocaleString('es-CL')} CLP
                  </p>
                </div>
                <div>
                  <p className="text-[#A89F91]">Retiro / Delivery</p>
                  <p className="font-mono tabular-nums font-semibold text-white mt-0.5">
                    $0 / ${config.delivery_fee.toLocaleString('es-CL')}
                  </p>
                </div>
                <div>
                  <p className="text-[#A89F91]">Despacho hoy</p>
                  <p className="font-semibold text-[#E8D5B5] mt-0.5">Hasta 16:00 hrs</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="group relative h-72 sm:h-96 lg:h-full min-h-[360px] rounded-xl overflow-hidden border border-white/15 bg-[#0F0E0D]">
                <ProductImage
                  src="/src/assets/images/hero_campo_huevos_parrilla_1794959900696.jpg"
                  alt="Huevos frescos de granja de libre pastoreo en bandeja natural junto a cortes de carne seleccionados"
                  eager
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0F0E0D] via-[#0F0E0D]/35 to-transparent"
                />
                {anchorProduct && (
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex items-end justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#F97316]">
                        Producto más elegido
                      </p>
                      <p className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold uppercase text-white leading-none truncate">
                        {anchorProduct.name}
                      </p>
                      <p className="text-xs text-[#D6CEC2]">
                        {anchorProduct.unit_info || 'Libre pastoreo'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(anchorProduct, 1)}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-[#141210] bg-[#E8D5B5] hover:bg-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span className="font-mono tabular-nums">
                        ${anchorProduct.price.toLocaleString('es-CL')}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Packs listos en 1 clic + Catálogo completo */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
        {curatedPacks.length > 0 && (
          <div id="combos" className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#C2410C]">
                  Atajos de compra
                </p>
                <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold uppercase tracking-tight text-[#141210] mt-0.5">
                  Packs listos para el carro en 1 clic
                </h2>
              </div>
              <p className="text-xs text-[#57524C]">
                Precios calculados en tiempo real según catálogo vigente.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {curatedPacks.map(pack => {
                const meetsMin = pack.total >= config.min_order;
                return (
                  <div
                    key={pack.id}
                    className="bg-white border border-[#E6DFD3] rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5 transition-transform duration-150 hover:-translate-y-0.5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-semibold text-[#264635]">{pack.kicker}</span>
                        <span className="font-mono tabular-nums text-[#57524C]">
                          {meetsMin ? 'Supera mínimo de compra' : `${pack.items.length} productos`}
                        </span>
                      </div>
                      <div>
                        <h3 className="font-[var(--font-display)] text-2xl font-bold uppercase tracking-tight text-[#141210]">
                          {pack.title}
                        </h3>
                        <p className="text-sm text-[#57524C] mt-1">{pack.subtitle}</p>
                      </div>
                      <ul className="pt-2 border-t border-[#EFE9DF] space-y-1.5 text-sm">
                        {pack.items.map(item => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-4 text-[#2F2B27]"
                          >
                            <span className="truncate">1 × {item.name}</span>
                            <span className="font-mono tabular-nums text-xs text-[#6B655E] shrink-0">
                              ${item.price.toLocaleString('es-CL')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex items-center justify-between gap-4 pt-4 border-t border-[#EFE9DF]">
                      <div>
                        <p className="text-xs text-[#6B655E]">Total del pack</p>
                        <p className="font-mono tabular-nums text-lg font-bold text-[#141210]">
                          ${pack.total.toLocaleString('es-CL')} CLP
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAddBatch(pack.items.map(item => ({ productId: item.id, qty: 1 })))
                        }
                        className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#141210] hover:bg-[#C2410C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Agregar pack</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div id="catalogo" className="pt-8 border-t border-[#E6DFD3]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#264635]">
                Selección fresca del día
              </p>
              <h2 className="font-[var(--font-display)] text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#141210] mt-0.5">
                Huevos de granja y cortes parrilleros
              </h2>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div
                role="group"
                aria-label="Filtrar por categoría"
                className="inline-flex items-center gap-1 p-1 bg-[#EFE9DF] rounded-lg overflow-x-auto"
              >
                {CATEGORIES.map(category => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === category
                        ? 'bg-[#141210] text-white shadow-sm'
                        : 'text-[#4F4A44] hover:text-[#141210]'
                    }`}
                  >
                    {category}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:flex-initial">
                  <Search className="w-4 h-4 text-[#8A837A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Buscar huevos o corte..."
                    aria-label="Buscar producto"
                    className="w-full sm:w-48 min-h-[38px] pl-9 pr-3 py-1.5 text-sm bg-white border border-[#E6DFD3] rounded-lg text-[#141210] placeholder:text-[#8A837A] focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={e => setSortBy(e.target.value as SortOption)}
                  aria-label="Ordenar productos"
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-white border border-[#E6DFD3] rounded-lg text-[#141210] focus:outline-none focus:border-[#C2410C] cursor-pointer"
                >
                  <option value="featured">Destacados</option>
                  <option value="price_asc">Menor precio</option>
                  <option value="price_desc">Mayor precio</option>
                </select>
              </div>
            </div>
          </div>

          {loadingProducts ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-[#E6DFD3] rounded-xl overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] bg-[#EFE9DF]" />
                  <div className="p-5 space-y-3">
                    <div className="h-3 w-24 bg-[#EFE9DF] rounded" />
                    <div className="h-5 w-2/3 bg-[#EFE9DF] rounded" />
                    <div className="h-4 w-1/3 bg-[#EFE9DF] rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : productsError ? (
            <div className="bg-white border border-[#E6DFD3] rounded-xl p-8 text-center space-y-3">
              <p className="text-sm font-medium text-[#141210]">{productsError}</p>
              <button
                type="button"
                onClick={onRetryProducts}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#141210] hover:bg-[#2A2622] rounded-lg cursor-pointer"
              >
                Reintentar carga
              </button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white border border-[#E6DFD3] rounded-xl p-8 text-center space-y-2">
              <p className="text-base font-semibold text-[#141210]">
                No encontramos productos con ese filtro
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('Todos');
                  setSearchQuery('');
                  setSortBy('featured');
                }}
                className="text-sm font-semibold text-[#C2410C] hover:underline cursor-pointer"
              >
                Mostrar todo el catálogo
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProducts.map(product => {
                const qtyInCart = cartQtyMap.get(product.id) || 0;
                const isAnchor = product.is_anchor === 1;
                return (
                  <article
                    key={product.id}
                    className={`group bg-white border rounded-xl overflow-hidden flex flex-col transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md ${
                      isAnchor ? 'border-[#C2410C]/45' : 'border-[#E6DFD3]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveModalProduct(product)}
                      className="relative aspect-[4/3] bg-[#EFE9DF] overflow-hidden text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#C2410C]"
                    >
                      <ProductImage
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={
                              isAnchor
                                ? 'font-semibold text-[#C2410C]'
                                : 'font-medium text-[#264635]'
                            }
                          >
                            {isAnchor ? `Más vendido · ${product.category}` : product.category}
                          </span>
                          <span aria-hidden="true" className="text-[#C7C0B5]">
                            ·
                          </span>
                          <span className="text-[#6B655E]">Disponible</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveModalProduct(product)}
                          className="text-left block w-full cursor-pointer"
                        >
                          <h3 className="text-base font-bold text-[#141210] group-hover:text-[#C2410C] transition-colors leading-snug">
                            {product.name}
                          </h3>
                        </button>

                        {product.description && (
                          <p className="text-sm text-[#57524C] line-clamp-2 leading-relaxed">
                            {product.description}
                          </p>
                        )}

                        {(product.unit_info || product.yield_info) && (
                          <p className="text-xs text-[#6B655E] pt-1">
                            {[product.unit_info, product.yield_info].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#EFE9DF]">
                        <span className="font-mono tabular-nums text-base font-bold text-[#141210]">
                          ${product.price.toLocaleString('es-CL')}
                        </span>

                        {qtyInCart > 0 ? (
                          <div className="inline-flex items-center border border-[#D9D3C7] rounded-lg bg-[#F7F3EC]">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product, -1)}
                              aria-label={`Quitar una unidad de ${product.name}`}
                              className="w-9 h-9 flex items-center justify-center text-[#3F3B36] hover:text-[#141210] cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-8 text-center text-xs font-mono tabular-nums font-bold text-[#141210]">
                              {qtyInCart}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product, 1)}
                              aria-label={`Agregar otra unidad de ${product.name}`}
                              className="w-9 h-9 flex items-center justify-center text-[#3F3B36] hover:text-[#141210] cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product, 1)}
                            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Agregar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Asesor de pedidos */}
      <GrillAssistant aiEnabled={config.ai_enabled} onAddItemsToCart={onAddBatch} />

      {/* Origen, emprendimiento y métodos de entrega */}
      <section
        id="envios"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-[#E6DFD3] rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-[#141210] font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#264635]" />
              <h3>Emprendimiento femenino en Arica</h3>
            </div>
            <p className="text-sm text-[#57524C] leading-relaxed">
              Gestión directa sin comisiones de aplicaciones externas: seleccionamos huevos de libre
              pastoreo y cortes del sur cuidando higiene, peso exacto y cadena de frío.
            </p>
          </div>

          <div className="bg-white border border-[#E6DFD3] rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-[#141210] font-semibold">
              <Truck className="w-4 h-4 text-[#264635]" />
              <h3>Delivery propio refrigerado</h3>
            </div>
            <p className="text-sm text-[#57524C] leading-relaxed">
              Pedidos confirmados antes de las 16:00 hrs se despachan el mismo día en Arica por{' '}
              <span className="font-mono tabular-nums font-semibold text-[#141210]">
                ${config.delivery_fee.toLocaleString('es-CL')} CLP
              </span>
              .
            </p>
          </div>

          <div className="bg-white border border-[#E6DFD3] rounded-xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-[#141210] font-semibold">
              <CheckCircle2 className="w-4 h-4 text-[#264635]" />
              <h3>Retiro en local sin costo</h3>
            </div>
            <p className="text-sm text-[#57524C] leading-relaxed">
              Preparamos tu pedido y te avisamos por WhatsApp apenas esté listo para retirar, con
              costo{' '}
              <span className="font-mono tabular-nums font-semibold text-[#141210]">$0 CLP</span>.
            </p>
          </div>
        </div>
      </section>

      {/* Barra inferior compacta cuando hay productos en el carro (<= 56px en móvil) */}
      {cartSubtotal > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 bg-[#141210]/95 backdrop-blur-md border-t border-white/15 text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-4">
            <div className="min-w-0 text-xs sm:text-sm truncate">
              <span className="font-mono tabular-nums font-bold text-[#E8D5B5]">
                {cartItemCount} {cartItemCount === 1 ? 'producto' : 'productos'}
              </span>
              <span aria-hidden="true" className="mx-2 text-white/30">
                ·
              </span>
              <span className="font-mono tabular-nums font-bold">
                ${cartSubtotal.toLocaleString('es-CL')}
              </span>
              {cartSubtotal < config.min_order && (
                <span className="hidden sm:inline text-[#D6CEC2] ml-2">
                  (faltan ${(config.min_order - cartSubtotal).toLocaleString('es-CL')} para mínimo)
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenCart}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ir al carro
            </button>
          </div>
        </div>
      )}

      <ProductModal
        product={activeModalProduct}
        pairingProduct={pairingForModal}
        qtyInCart={activeModalProduct ? cartQtyMap.get(activeModalProduct.id) || 0 : 0}
        onClose={() => setActiveModalProduct(null)}
        onAddQuantity={(product, qty) => onUpdateQty(product, qty)}
      />
    </main>
  );
}
