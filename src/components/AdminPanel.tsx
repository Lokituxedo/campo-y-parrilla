import { useCallback, useEffect, useState } from 'react';
import { Loader2, LogOut, Pencil, Plus, Trash2, X } from 'lucide-react';
import type {
  Order,
  OrderStats,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductCategory,
} from '../types.ts';

const ORDER_STATUSES: Array<{ value: OrderStatus; label: string }> = [
  { value: 'nuevo', label: 'Nuevo' },
  { value: 'pagado', label: 'Pagado' },
  { value: 'preparando', label: 'Preparando' },
  { value: 'en_camino', label: 'En camino' },
  { value: 'entregado', label: 'Entregado' },
  { value: 'cancelado', label: 'Cancelado' },
];

const CATEGORIES: ProductCategory[] = ['Granja', 'Vacuno', 'Cerdo y Embutidos'];

export default function AdminPanel() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState('');

  // Formulario de ingreso
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Estado general del panel
  const [activeTab, setActiveTab] = useState<'orders' | 'products'>('orders');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Pedidos
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<OrderStats>({
    total_orders: 0,
    paid_orders: 0,
    pending_orders: 0,
    total_revenue: 0,
  });
  const [orderFilter, setOrderFilter] = useState<'todos' | OrderStatus>('todos');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingOrders, setLoadingOrders] = useState(false);

  // Productos
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Nuevo producto
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ProductCategory>('Granja');
  const [newPrice, setNewPrice] = useState('');
  const [newUnitInfo, setNewUnitInfo] = useState('');
  const [newYieldInfo, setNewYieldInfo] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newImage, setNewImage] = useState('');
  const [newIsAnchor, setNewIsAnchor] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast(current => (current?.text === text ? null : current));
    }, 3500);
  }, []);

  const loadOrders = useCallback(
    async (targetPage = page, targetFilter = orderFilter) => {
      setLoadingOrders(true);
      try {
        const res = await fetch(
          `/api/admin/orders?page=${targetPage}&limit=15&status=${encodeURIComponent(targetFilter)}`
        );
        if (res.status === 401) {
          setAuthenticated(false);
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error cargando pedidos');
        setOrders(data.orders || []);
        setTotalPages(data.totalPages || 1);
        if (data.stats) setStats(data.stats);
      } catch (err) {
        showToast('err', err instanceof Error ? err.message : 'Error cargando pedidos');
      } finally {
        setLoadingOrders(false);
      }
    },
    [page, orderFilter, showToast]
  );

  const loadProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const res = await fetch('/api/admin/products');
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error cargando productos');
      setProducts(data);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error cargando productos');
    } finally {
      setLoadingProducts(false);
    }
  }, [showToast]);

  useEffect(() => {
    let mounted = true;
    fetch('/api/admin/session')
      .then(async res => {
        if (!mounted) return;
        if (res.ok) {
          const data = await res.json();
          setAuthenticated(true);
          setAdminUser(data.user || 'admin');
        }
      })
      .finally(() => {
        if (mounted) setCheckingSession(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (authenticated) {
      loadOrders(page, orderFilter);
    }
  }, [authenticated, page, orderFilter, loadOrders]);

  useEffect(() => {
    if (authenticated) {
      loadProducts();
    }
  }, [authenticated, loadProducts]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Credenciales incorrectas');
      }
      setAuthenticated(true);
      setAdminUser(data.user || username.trim());
      setPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Error de autenticación');
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/logout', { method: 'POST' });
    setAuthenticated(false);
    setOrders([]);
    setProducts([]);
  }

  async function handleOrderStatusChange(orderId: number, status: OrderStatus) {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el estado');
      setOrders(prev => prev.map(o => (o.id === orderId ? { ...o, status } : o)));
      showToast('ok', `Pedido #${orderId} actualizado a "${status.replace('_', ' ')}"`);
      loadOrders(page, orderFilter);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error al actualizar pedido');
    }
  }

  async function handlePaymentStatusToggle(orderId: number, current: PaymentStatus) {
    const next: PaymentStatus = current === 'pagado' ? 'pendiente_coordinacion' : 'pagado';
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/payment-status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payment_status: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo actualizar el pago');
      setOrders(prev => prev.map(o => (o.id === orderId ? { ...o, payment_status: next } : o)));
      showToast('ok', `Pago de #${orderId}: ${next.replace('_', ' ')}`);
      loadOrders(page, orderFilter);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error al actualizar el pago');
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setSavingProduct(true);
    try {
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          category: newCategory,
          price: Number(newPrice),
          unit_info: newUnitInfo.trim(),
          yield_info: newYieldInfo.trim(),
          description: newDescription.trim(),
          image: newImage.trim(),
          is_anchor: newIsAnchor ? 1 : 0,
          sort_order: newIsAnchor ? 1 : 50,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo crear el producto');
      setNewName('');
      setNewPrice('');
      setNewUnitInfo('');
      setNewYieldInfo('');
      setNewDescription('');
      setNewImage('');
      setNewIsAnchor(false);
      showToast('ok', 'Producto creado correctamente');
      loadProducts();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error al crear producto');
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleToggleActive(product: Product) {
    const nextActive = product.active ? 0 : 1;
    try {
      const res = await fetch(`/api/admin/products/${product.id}/active`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: Boolean(nextActive) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al cambiar estado');
      setProducts(prev => prev.map(p => (p.id === product.id ? { ...p, active: nextActive } : p)));
      showToast('ok', `${product.name} ${nextActive ? 'activado' : 'desactivado'}`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error al actualizar producto');
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct) return;
    try {
      const res = await fetch(`/api/admin/products/${editingProduct.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editingProduct.name,
          category: editingProduct.category,
          price: Number(editingProduct.price),
          unit_info: editingProduct.unit_info,
          yield_info: editingProduct.yield_info,
          description: editingProduct.description,
          image: editingProduct.image,
          active: editingProduct.active,
          is_anchor: editingProduct.is_anchor,
          sort_order: editingProduct.sort_order,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al guardar cambios');
      setEditingProduct(null);
      showToast('ok', 'Producto actualizado');
      loadProducts();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error al editar producto');
    }
  }

  async function handleDeleteProduct(id: number) {
    try {
      const res = await fetch(`/api/admin/products/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al eliminar producto');
      setConfirmDeleteId(null);
      setProducts(prev => prev.filter(p => p.id !== id));
      showToast('ok', 'Producto eliminado');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error al eliminar producto');
    }
  }

  if (checkingSession) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 flex items-center justify-center text-[#6B655E] gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Verificando sesión...</span>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <main className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border border-[#E8E3DA] rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#2D4F3E]">
              Acceso privado
            </p>
            <h1 className="font-[var(--font-display)] text-2xl font-bold text-[#1F1D1B] mt-1">
              Panel de administración
            </h1>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="admin-user" className="block text-xs font-medium text-[#3F3B36] mb-1">
                Usuario
              </label>
              <input
                id="admin-user"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={e => setUsername(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg focus:outline-none focus:border-[#2D4F3E]"
              />
            </div>

            <div>
              <label htmlFor="admin-pass" className="block text-xs font-medium text-[#3F3B36] mb-1">
                Contraseña
              </label>
              <input
                id="admin-pass"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg focus:outline-none focus:border-[#2D4F3E]"
              />
            </div>

            {loginError && (
              <div
                role="alert"
                className="text-xs text-[#7D2020] bg-red-50 border border-red-200 rounded-lg px-3 py-2.5"
              >
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#9B2C2C] hover:bg-[#7D2020] rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              {loginLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>Ingresar al panel</span>
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E8E3DA] pb-6">
        <div>
          <p className="text-xs font-medium text-[#2D4F3E]">
            Sesión activa · {adminUser}
          </p>
          <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold text-[#1F1D1B] mt-0.5">
            Gestión de tienda
          </h1>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2 text-sm font-semibold text-[#3F3B36] bg-white border border-[#E8E3DA] hover:border-[#1F1D1B] rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Cerrar sesión</span>
        </button>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-sm font-medium shadow-lg ${
            toast.type === 'ok'
              ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]'
              : 'bg-red-50 text-[#7D2020] border-red-200'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Indicadores */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E8E3DA] rounded-xl p-5">
          <p className="text-xs text-[#6B655E]">Pedidos totales</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#1F1D1B] mt-1">
            {stats.total_orders}
          </p>
        </div>
        <div className="bg-white border border-[#E8E3DA] rounded-xl p-5">
          <p className="text-xs text-[#6B655E]">Pedidos pagados</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#2D4F3E] mt-1">
            {stats.paid_orders}
          </p>
        </div>
        <div className="bg-white border border-[#E8E3DA] rounded-xl p-5">
          <p className="text-xs text-[#6B655E]">En curso</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#1F1D1B] mt-1">
            {stats.pending_orders}
          </p>
        </div>
        <div className="bg-white border border-[#E8E3DA] rounded-xl p-5">
          <p className="text-xs text-[#6B655E]">Ingresos confirmados</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#1F1D1B] mt-1">
            ${stats.total_revenue.toLocaleString('es-CL')}
          </p>
        </div>
      </div>

      {/* Pestañas */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#ECE8E1] rounded-lg">
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
            activeTab === 'orders' ? 'bg-white text-[#1F1D1B] shadow-sm' : 'text-[#57524C]'
          }`}
        >
          Pedidos
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
            activeTab === 'products' ? 'bg-white text-[#1F1D1B] shadow-sm' : 'text-[#57524C]'
          }`}
        >
          Productos ({products.length})
        </button>
      </div>

      {activeTab === 'orders' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['todos', ...ORDER_STATUSES.map(s => s.value)] as const).map(statusKey => (
              <button
                key={statusKey}
                type="button"
                onClick={() => {
                  setOrderFilter(statusKey);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                  orderFilter === statusKey
                    ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]'
                    : 'bg-white text-[#57524C] border-[#E8E3DA] hover:border-[#1F1D1B]'
                }`}
              >
                {statusKey === 'todos' ? 'Todos' : statusKey.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div className="bg-white border border-[#E8E3DA] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E8E3DA] bg-[#FAF8F5] text-xs uppercase tracking-wide text-[#6B655E]">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Cliente</th>
                    <th className="py-3 px-4">Entrega</th>
                    <th className="py-3 px-4">Detalle</th>
                    <th className="py-3 px-4">Total</th>
                    <th className="py-3 px-4">Pago</th>
                    <th className="py-3 px-4">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0ECE4]">
                  {loadingOrders ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#6B655E]">
                        Cargando pedidos...
                      </td>
                    </tr>
                  ) : orders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#6B655E]">
                        No hay pedidos registrados en este filtro.
                      </td>
                    </tr>
                  ) : (
                    orders.map(order => (
                      <tr key={order.id} className="align-top hover:bg-[#FAF8F5]/70">
                        <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#1F1D1B]">
                          #{order.id}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#1F1D1B]">{order.customer_name || '—'}</p>
                          <p className="text-xs font-mono text-[#6B655E] mt-0.5">
                            {order.phone || '—'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#3F3B36]">
                          <p className="font-semibold">
                            {order.delivery_method === 'delivery' ? 'Delivery' : 'Retiro en local'}
                          </p>
                          {order.address && <p className="text-[#6B655E] mt-0.5">{order.address}</p>}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#3F3B36] max-w-xs">
                          <ul className="space-y-0.5">
                            {order.items.map((item, idx) => (
                              <li key={`${order.id}-${item.id}-${idx}`}>
                                <span className="font-mono tabular-nums font-semibold">
                                  {item.qty}×
                                </span>{' '}
                                {item.name}
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#1F1D1B] whitespace-nowrap">
                          ${order.total.toLocaleString('es-CL')}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-[#3F3B36]">
                          <p className="mb-1.5">{order.payment_status.replace('_', ' ')}</p>
                          <button
                            type="button"
                            onClick={() => handlePaymentStatusToggle(order.id, order.payment_status)}
                            className="px-2 py-1 text-[11px] font-semibold border border-[#E8E3DA] rounded-md hover:border-[#2D4F3E] hover:text-[#2D4F3E] cursor-pointer"
                          >
                            {order.payment_status === 'pagado'
                              ? 'Marcar pendiente'
                              : 'Marcar pagado'}
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            aria-label={`Estado pedido ${order.id}`}
                            value={order.status}
                            onChange={e =>
                              handleOrderStatusChange(order.id, e.target.value as OrderStatus)
                            }
                            className="px-2.5 py-1.5 text-xs font-semibold bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg text-[#1F1D1B] focus:outline-none focus:border-[#2D4F3E] cursor-pointer"
                          >
                            {ORDER_STATUSES.map(st => (
                              <option key={st.value} value={st.value}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-[#E8E3DA] flex items-center justify-between text-xs text-[#57524C]">
                <span>
                  Página <strong className="font-mono tabular-nums">{page}</strong> de{' '}
                  <strong className="font-mono tabular-nums">{totalPages}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    className="px-3 py-1.5 font-semibold border border-[#E8E3DA] rounded-md disabled:opacity-40 cursor-pointer"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 font-semibold border border-[#E8E3DA] rounded-md disabled:opacity-40 cursor-pointer"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="space-y-6">
          {/* Crear producto */}
          <form
            onSubmit={handleCreateProduct}
            className="bg-white border border-[#E8E3DA] rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-[#1F1D1B]">Nuevo producto</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                placeholder="Nombre (ej: Bandeja 30 Huevos)"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
              />
              <select
                value={newCategory}
                onChange={e => setNewCategory(e.target.value as ProductCategory)}
                className="min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
              >
                {CATEGORIES.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min={1}
                placeholder="Precio CLP"
                value={newPrice}
                onChange={e => setNewPrice(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg font-mono tabular-nums"
              />
              <input
                type="text"
                placeholder="URL imagen (opcional)"
                value={newImage}
                onChange={e => setNewImage(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Formato / peso (ej: 30 unidades · Libre pastoreo)"
                value={newUnitInfo}
                onChange={e => setNewUnitInfo(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
              />
              <input
                type="text"
                placeholder="Rendimiento (ej: Rendimiento hogar semanal)"
                value={newYieldInfo}
                onChange={e => setNewYieldInfo(e.target.value)}
                className="min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="text"
                placeholder="Descripción breve (opcional)"
                value={newDescription}
                onChange={e => setNewDescription(e.target.value)}
                className="flex-1 min-h-[42px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
              />
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3F3B36] whitespace-nowrap cursor-pointer">
                <input
                  type="checkbox"
                  checked={newIsAnchor}
                  onChange={e => setNewIsAnchor(e.target.checked)}
                  className="accent-[#2D4F3E]"
                />
                <span>Producto ancla</span>
              </label>
              <button
                type="submit"
                disabled={savingProduct}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-[#9B2C2C] hover:bg-[#7D2020] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Crear producto</span>
              </button>
            </div>
          </form>

          {/* Tabla de productos */}
          <div className="bg-white border border-[#E8E3DA] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E8E3DA] bg-[#FAF8F5] text-xs uppercase tracking-wide text-[#6B655E]">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Producto</th>
                    <th className="py-3 px-4">Categoría</th>
                    <th className="py-3 px-4">Precio</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0ECE4]">
                  {loadingProducts ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[#6B655E]">
                        Cargando productos...
                      </td>
                    </tr>
                  ) : (
                    products.map(product => (
                      <tr key={product.id} className="hover:bg-[#FAF8F5]/70">
                        <td className="py-3.5 px-4 font-mono tabular-nums text-[#6B655E]">
                          {product.id}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#1F1D1B]">
                            {product.name}
                            {product.is_anchor ? (
                              <span className="ml-2 text-xs font-medium text-[#2D4F3E]">
                                · Ancla
                              </span>
                            ) : null}
                          </p>
                          {product.unit_info && (
                            <p className="text-xs text-[#6B655E] mt-0.5">{product.unit_info}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-[#57524C]">{product.category}</td>
                        <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#1F1D1B]">
                          ${product.price.toLocaleString('es-CL')}
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(product)}
                            className={`text-xs font-semibold px-2.5 py-1 rounded-md border cursor-pointer ${
                              product.active
                                ? 'bg-[#2D4F3E]/10 text-[#2D4F3E] border-[#2D4F3E]/30'
                                : 'bg-[#FAF8F5] text-[#6B655E] border-[#E8E3DA]'
                            }`}
                          >
                            {product.active ? 'Activo' : 'Inactivo'}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {confirmDeleteId === product.id ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(product.id)}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-[#9B2C2C] rounded-md cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 text-xs font-semibold text-[#57524C] bg-[#FAF8F5] rounded-md cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingProduct(product)}
                                aria-label={`Editar ${product.name}`}
                                className="p-2 text-[#6B655E] hover:text-[#1F1D1B] cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(product.id)}
                                aria-label={`Eliminar ${product.name}`}
                                className="p-2 text-[#6B655E] hover:text-[#9B2C2C] cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {editingProduct && (
            <div
              className="fixed inset-0 z-50 bg-[#1F1D1B]/50 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <form
                onSubmit={handleSaveEdit}
                className="w-full max-w-md bg-white border border-[#E8E3DA] rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-[#1F1D1B]">Editar producto #{editingProduct.id}</h3>
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="p-1 text-[#6B655E] hover:text-[#1F1D1B] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3">
                  <input
                    type="text"
                    required
                    value={editingProduct.name}
                    onChange={e => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
                  />
                  <select
                    value={editingProduct.category}
                    onChange={e =>
                      setEditingProduct({
                        ...editingProduct,
                        category: e.target.value as ProductCategory,
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
                  >
                    {CATEGORIES.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    value={editingProduct.price}
                    onChange={e =>
                      setEditingProduct({ ...editingProduct, price: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg font-mono tabular-nums"
                  />
                  <input
                    type="text"
                    placeholder="Formato / peso"
                    value={editingProduct.unit_info}
                    onChange={e =>
                      setEditingProduct({ ...editingProduct, unit_info: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Rendimiento"
                    value={editingProduct.yield_info}
                    onChange={e =>
                      setEditingProduct({ ...editingProduct, yield_info: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Descripción"
                    value={editingProduct.description}
                    onChange={e =>
                      setEditingProduct({ ...editingProduct, description: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="URL de imagen"
                    value={editingProduct.image}
                    onChange={e => setEditingProduct({ ...editingProduct, image: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E8E3DA] rounded-lg"
                  />
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3F3B36] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingProduct.is_anchor)}
                      onChange={e =>
                        setEditingProduct({
                          ...editingProduct,
                          is_anchor: e.target.checked ? 1 : 0,
                        })
                      }
                      className="accent-[#2D4F3E]"
                    />
                    <span>Producto ancla (destacado al inicio)</span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="px-4 py-2 text-sm font-semibold text-[#57524C] bg-[#FAF8F5] rounded-lg cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#9B2C2C] hover:bg-[#7D2020] rounded-lg cursor-pointer"
                  >
                    Guardar cambios
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
