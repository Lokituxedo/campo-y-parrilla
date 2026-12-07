export type DeliveryMethod = 'pickup' | 'delivery';

export type OrderStatus =
  | 'nuevo'
  | 'pagado'
  | 'preparando'
  | 'en_camino'
  | 'entregado'
  | 'cancelado';

export type PaymentStatus =
  | 'pendiente'
  | 'pendiente_coordinacion'
  | 'pagado'
  | 'rechazado'
  | 'error';

export type ProductCategory = 'Granja' | 'Vacuno' | 'Cerdo y Embutidos';

export interface Product {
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
  created_at?: string;
  updated_at?: string;
}

export interface OrderItem {
  id: number;
  name: string;
  price: number;
  qty: number;
}

export interface Order {
  id: number;
  customer_name: string;
  phone: string;
  address: string;
  delivery_method: DeliveryMethod;
  delivery_fee: number;
  items: OrderItem[];
  subtotal: number;
  total: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_id: string | null;
  preference_id: string | null;
  payment_url: string | null;
  created_at: string;
  updated_at?: string;
}

export interface StoreConfig {
  min_order: number;
  delivery_fee: number;
  mercadopago_enabled: boolean;
  ai_enabled: boolean;
  whatsapp_number: string;
}

export interface OrderStats {
  total_orders: number;
  paid_orders: number;
  pending_orders: number;
  total_revenue: number;
}

export interface AiRecommendationItem {
  productId: number;
  name: string;
  price: number;
  qty: number;
  reason: string;
}

export interface AiRecommendationResponse {
  reply: string;
  suggestedItems: AiRecommendationItem[];
  estimatedTotal: number;
}
