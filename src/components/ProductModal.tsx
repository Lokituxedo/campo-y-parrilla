import { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { Product } from '../types.ts';
import { ProductImage } from './ProductImage.tsx';

interface ProductModalProps {
  product: Product | null;
  pairingProduct: Product | null;
  qtyInCart: number;
  onClose: () => void;
  onAddQuantity: (product: Product, qty: number) => void;
}

function getPreparationNote(product: Product): { origin: string; tip: string } {
  if (product.category === 'Granja') {
    return {
      origin: 'Gallinas de libre pastoreo · Recolección seleccionada',
      tip: 'Conservar en lugar fresco o refrigerado. Ideales para desayunos diarios, repostería o acompañar un asado de campo.',
    };
  }
  if (product.category === 'Vacuno') {
    return {
      origin: 'Ganado del Sur de Chile · Sellado al vacío',
      tip: 'Retirar del refrigerador 25 minutos antes de llevar a la brasa para lograr un sellado parejo y mantener sus jugos.',
    };
  }
  return {
    origin: 'Selección artesanal nacional · Cadena de frío controlada',
    tip: 'Cocinar a fuego medio-suave para dorar sin arrebatarse. Excelente entrada mientras toma temperatura el carbón.',
  };
}

export function ProductModal({
  product,
  pairingProduct,
  qtyInCart,
  onClose,
  onAddQuantity,
}: ProductModalProps) {
  const [selectedQty, setSelectedQty] = useState(1);

  useEffect(() => {
    setSelectedQty(1);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const { origin, tip } = getPreparationNote(product);
  const subtotal = product.price * selectedQty;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#141210]/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white border border-[#E6DFD3] rounded-xl overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-12">
        <div className="md:col-span-6 bg-[#EFE9DF] aspect-[4/3] md:aspect-auto md:min-h-[340px]">
          <ProductImage
            src={product.image}
            alt={product.name}
            eager
            className="w-full h-full object-cover"
          />
        </div>

        <div className="md:col-span-6 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="text-xs font-medium text-[#264635]">
                <span>{product.is_anchor === 1 ? `Más vendido · ${product.category}` : product.category}</span>
                {qtyInCart > 0 && (
                  <>
                    <span aria-hidden="true" className="mx-1.5 text-[#C7C0B5]">·</span>
                    <span className="font-mono tabular-nums text-[#C2410C]">
                      {qtyInCart} en carro
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar detalle de producto"
                className="p-1.5 -mr-1.5 -mt-1.5 text-[#6B655E] hover:text-[#141210] rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <h3
              id="product-modal-title"
              className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold uppercase tracking-tight text-[#141210] leading-none"
            >
              {product.name}
            </h3>

            <p className="font-mono tabular-nums text-xl font-bold text-[#141210]">
              ${product.price.toLocaleString('es-CL')} CLP
            </p>

            {product.description && (
              <p className="text-sm text-[#4F4A44] leading-relaxed">{product.description}</p>
            )}

            <div className="pt-2 border-t border-[#EFE9DF] space-y-1.5 text-xs text-[#57524C]">
              <p className="font-semibold text-[#141210]">{origin}</p>
              {(product.unit_info || product.yield_info) && (
                <p>{[product.unit_info, product.yield_info].filter(Boolean).join(' · ')}</p>
              )}
              <p className="leading-relaxed">{tip}</p>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#EFE9DF]">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-[#D9D3C7] rounded-lg bg-[#F7F3EC]">
                <button
                  type="button"
                  onClick={() => setSelectedQty(q => Math.max(1, q - 1))}
                  aria-label="Disminuir cantidad"
                  className="w-10 h-10 flex items-center justify-center text-[#3F3B36] hover:text-[#141210] cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-9 text-center text-sm font-mono tabular-nums font-bold text-[#141210]">
                  {selectedQty}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedQty(q => Math.min(20, q + 1))}
                  aria-label="Aumentar cantidad"
                  className="w-10 h-10 flex items-center justify-center text-[#3F3B36] hover:text-[#141210] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onAddQuantity(product, selectedQty);
                  onClose();
                }}
                className="flex-1 min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Agregar · ${subtotal.toLocaleString('es-CL')}
              </button>
            </div>

            {pairingProduct && pairingProduct.id !== product.id && (
              <div className="flex items-center justify-between gap-2 pt-1 text-xs text-[#57524C]">
                <span className="truncate">
                  Combínalo con <strong className="text-[#141210]">{pairingProduct.name}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onAddQuantity(pairingProduct, 1);
                  }}
                  className="font-semibold text-[#264635] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  + Sumar (${pairingProduct.price.toLocaleString('es-CL')})
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
