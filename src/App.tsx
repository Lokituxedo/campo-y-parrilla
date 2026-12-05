import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { CartDrawer, type CartEntry } from './components/CartDrawer.tsx';
import { Navbar, OFFICIAL_LOGO_URL } from './components/Navbar.tsx';
import { Storefront } from './components/Storefront.tsx';
import type { Order, Product, StoreConfig } from './types.ts';

const AdminPanel = lazy(() => import('./components/AdminPanel.tsx'));

const CART_STORAGE_KEY = 'campo_parrilla_cart_v1';

const DEFAULT_CONFIG: StoreConfig = {
  min_order: 15000,
  delivery_fee: 3500,
  mercadopago_enabled: false,
  ai_enabled: true,
  whatsapp_number: '56912345678',
};

export default function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [config, setConfig] = useState<StoreConfig>(DEFAULT_CONFIG);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const [cart, setCart] = useState<CartEntry[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved) as CartEntry[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [paymentBanner, setPaymentBanner] = useState<{
    status: 'exitoso' | 'fallido' | 'pendiente' | 'whatsapp';
    orderId?: number;
    total?: number;
    whatsappUrl?: string;
    orderSummary?: Order | null;
  } | null>(null);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignora error si almacenamiento local está bloqueado
    }
  }, [cart]);

  const fetchCatalog = useCallback(async () => {
    setLoadingProducts(true);
    setProductsError(null);
    try {
      const [cfgRes, prodRes] = await Promise.all([
        fetch('/api/config'),
        fetch('/api/products'),
      ]);
      if (cfgRes.ok) {
        setConfig(await cfgRes.json());
      }
      if (!prodRes.ok) {
        throw new Error('No pudimos cargar los productos disponibles.');
      }
      const prodData = (await prodRes.json()) as Product[];
      setProducts(prodData);

      const prodMap = new Map(prodData.map(p => [p.id, p]));
      setCart(prev =>
        prev
          .filter(entry => prodMap.has(entry.product.id))
          .map(entry => ({
            product: prodMap.get(entry.product.id)!,
            qty: entry.qty,
          }))
      );
    } catch (err) {
      setProductsError(err instanceof Error ? err.message : 'Error cargando catálogo.');
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pago = params.get('pago');
    const pedido = Number(params.get('pedido'));
    const token = params.get('token')?.trim() || '';
    if (pago === 'exitoso' || pago === 'fallido' || pago === 'pendiente') {
      if (pago === 'exitoso') {
        setCart([]);
      }
      if (Number.isInteger(pedido) && pedido > 0 && token) {
        fetch(`/api/orders/${pedido}/summary?token=${encodeURIComponent(token)}`)
          .then(r => (r.ok ? r.json() : null))
          .then((summary: Order | null) => {
            setPaymentBanner({
              status: pago,
              orderId: pedido,
              orderSummary: summary,
            });
          })
          .catch(() => {
            setPaymentBanner({ status: pago, orderId: pedido });
          });
      } else {
        setPaymentBanner({
          status: pago,
          orderId: Number.isInteger(pedido) && pedido > 0 ? pedido : undefined,
        });
      }
    }
  }, []);

  const handleNavigate = useCallback((targetPath: '/' | '/admin', hash?: string) => {
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath + (hash || ''));
      setPathname(targetPath);
    }
    if (hash) {
      setTimeout(() => {
        const el = document.querySelector(hash);
        el?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleUpdateQty = useCallback((product: Product, delta: number) => {
    setCart(prev => {
      const existing = prev.find(e => e.product.id === product.id);
      if (!existing && delta > 0) {
        return [...prev, { product, qty: Math.min(99, delta) }];
      }
      if (!existing) return prev;
      const nextQty = existing.qty + delta;
      if (nextQty <= 0) {
        return prev.filter(e => e.product.id !== product.id);
      }
      return prev.map(e =>
        e.product.id === product.id ? { ...e, qty: Math.min(99, nextQty) } : e
      );
    });
  }, []);

  const handleDrawerUpdateQty = useCallback((productId: number, delta: number) => {
    setCart(prev =>
      prev
        .map(e =>
          e.product.id === productId
            ? { ...e, qty: Math.min(99, e.qty + delta) }
            : e
        )
        .filter(e => e.qty > 0)
    );
  }, []);

  const handleRemoveItem = useCallback((productId: number) => {
    setCart(prev => prev.filter(e => e.product.id !== productId));
  }, []);

  const handleAddBatch = useCallback(
    (items: Array<{ productId: number; qty: number }>) => {
      const prodMap = new Map(products.map(p => [p.id, p]));
      setCart(prev => {
        const next = [...prev];
        for (const item of items) {
          const product = prodMap.get(item.productId);
          if (!product) continue;
          const idx = next.findIndex(e => e.product.id === product.id);
          if (idx >= 0) {
            next[idx] = { ...next[idx], qty: Math.min(99, next[idx].qty + item.qty) };
          } else {
            next.push({ product, qty: Math.min(99, item.qty) });
          }
        }
        return next;
      });
      setCartOpen(true);
    },
    [products]
  );

  const isAdminRoute = pathname.startsWith('/admin');
  const totalCartUnits = cart.reduce((sum, entry) => sum + entry.qty, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F3EC] text-[#141210]">
      <Navbar
        cartCount={totalCartUnits}
        isAdminRoute={isAdminRoute}
        onNavigate={handleNavigate}
        onOpenCart={() => setCartOpen(true)}
      />

      <div className="flex-1">
        {isAdminRoute ? (
          <Suspense
            fallback={
              <div className="py-20 flex items-center justify-center gap-2 text-[#6B655E]">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm">Cargando panel...</span>
              </div>
            }
          >
            <AdminPanel />
          </Suspense>
        ) : (
          <Storefront
            products={products}
            loadingProducts={loadingProducts}
            productsError={productsError}
            config={config}
            cart={cart}
            paymentBanner={paymentBanner}
            onDismissBanner={() => {
              setPaymentBanner(null);
              if (window.location.search) {
                window.history.replaceState({}, '', '/');
              }
            }}
            onRetryProducts={fetchCatalog}
            onUpdateQty={handleUpdateQty}
            onAddBatch={handleAddBatch}
            onOpenCart={() => setCartOpen(true)}
          />
        )}
      </div>

      <footer className="bg-[#141210] border-t border-white/10 text-[#D6CEC2]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-6 text-xs">
          <div className="flex items-center gap-3.5">
            <img
              src={OFFICIAL_LOGO_URL}
              alt="Campo & Parrilla"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover ring-1 ring-[#E8D5B5]/30 bg-[#0F0E0D] shrink-0"
            />
            <div>
              <p className="font-[var(--font-display)] text-base font-bold uppercase tracking-wide text-[#F5EFE6]">
                Campo &amp; Parrilla · Arica
              </p>
              <p className="text-[#A89F91]">El sabor del Sur en la parrilla Nortina</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavigate('/', '#catalogo')}
              className="hover:text-white cursor-pointer whitespace-nowrap"
            >
              Catálogo
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('/', '#combos')}
              className="hover:text-white cursor-pointer whitespace-nowrap"
            >
              Packs
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('/', '#asistente')}
              className="hover:text-white cursor-pointer whitespace-nowrap"
            >
              Asistente
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('/admin')}
              className="hover:text-white cursor-pointer whitespace-nowrap"
            >
              Administración
            </button>
          </div>
        </div>
      </footer>

      <CartDrawer
        open={cartOpen}
        cart={cart}
        products={products}
        config={config}
        onClose={() => setCartOpen(false)}
        onAddProduct={product => handleUpdateQty(product, 1)}
        onUpdateQty={handleDrawerUpdateQty}
        onRemoveItem={handleRemoveItem}
        onOrderSuccess={res => {
          setCart([]);
          setCartOpen(false);
          if (res.paymentMode === 'whatsapp') {
            setPaymentBanner({
              status: 'whatsapp',
              orderId: res.orderId,
              total: res.total,
              whatsappUrl: res.whatsappUrl,
            });
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />
    </div>
  );
}
