import { ShoppingBag } from 'lucide-react';

export const OFFICIAL_LOGO_URL =
  '/assets/aistudio/901112653_122139612411402048_2338713248987827405_n_805942ae.jpg';

interface NavbarProps {
  cartCount: number;
  isAdminRoute: boolean;
  onNavigate: (path: '/' | '/admin', hash?: string) => void;
  onOpenCart: () => void;
}

export function Navbar({ cartCount, isAdminRoute, onNavigate, onOpenCart }: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#141210]/95 backdrop-blur-md border-b border-white/10 text-[#F7F3EC]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-3 font-[var(--font-display)] text-2xl font-bold tracking-wide uppercase text-[#F5EFE6] whitespace-nowrap shrink-0 hover:text-[#F97316] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F97316]"
        >
          <img
            src={OFFICIAL_LOGO_URL}
            alt="Logo Campo & Parrilla"
            referrerPolicy="no-referrer"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover ring-1 ring-[#E8D5B5]/35 bg-[#0F0E0D] shrink-0"
          />
          <span>Campo &amp; Parrilla</span>
        </button>

        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#D6CEC2]"
        >
          <button
            type="button"
            onClick={() => onNavigate('/', '#catalogo')}
            className="hover:text-white underline-offset-8 hover:underline decoration-[#F97316] decoration-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F97316]"
          >
            Catálogo
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/', '#combos')}
            className="hover:text-white underline-offset-8 hover:underline decoration-[#F97316] decoration-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F97316]"
          >
            Packs
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/', '#asistente')}
            className="hover:text-white underline-offset-8 hover:underline decoration-[#F97316] decoration-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F97316]"
          >
            Asistente
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/', '#envios')}
            className="hover:text-white underline-offset-8 hover:underline decoration-[#F97316] decoration-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F97316]"
          >
            Envíos
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/admin')}
            className={`underline-offset-8 hover:underline decoration-[#F97316] decoration-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F97316] ${
              isAdminRoute ? 'text-[#F97316] font-semibold' : 'hover:text-white'
            }`}
          >
            Administración
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          {isAdminRoute ? (
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="px-4 py-2 text-sm font-semibold text-[#141210] bg-[#E8D5B5] hover:bg-[#F5EFE6] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8D5B5]"
            >
              Ver tienda
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Abrir carro con ${cartCount} productos`}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316]"
            >
              <ShoppingBag className="w-4 h-4" strokeWidth={2} />
              <span>Carro</span>
              <span className="font-mono tabular-nums text-xs bg-black/25 px-1.5 py-0.5 rounded">
                {cartCount}
              </span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
