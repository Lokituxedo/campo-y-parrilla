import { useState } from 'react';
import { ArrowRight, Leaf, Loader2, Plus } from 'lucide-react';
import type { AiRecommendationItem, AiRecommendationResponse } from '../types.ts';

interface GrillAssistantProps {
  aiEnabled: boolean;
  onAddItemsToCart: (items: Array<{ productId: number; qty: number }>) => void;
}

const PRESET_PROMPTS = [
  'Bandeja de 30 huevos + cortes para la semana con $25.000',
  'Somos 6 personas, presupuesto $40.000, vacuno y huevos',
  'Asado mixto económico para 4 personas',
];

export function GrillAssistant({ aiEnabled, onAddItemsToCart }: GrillAssistantProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiRecommendationResponse | null>(null);
  const [addedFeedback, setAddedFeedback] = useState(false);

  async function handleAsk(customPrompt?: string) {
    const query = (customPrompt ?? prompt).trim();
    if (!query || loading) return;

    if (customPrompt) {
      setPrompt(customPrompt);
    }

    setLoading(true);
    setError(null);
    setAddedFeedback(false);

    try {
      const response = await fetch('/api/ai/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: query }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'No se pudo consultar al asesor de pedidos.');
      }

      setResult(data as AiRecommendationResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error inesperado al consultar.');
    } finally {
      setLoading(false);
    }
  }

  function handleApplyRecommendation(items: AiRecommendationItem[]) {
    onAddItemsToCart(items.map(i => ({ productId: i.productId, qty: i.qty })));
    setAddedFeedback(true);
  }

  return (
    <section
      id="asistente"
      className="bg-[#EFE9DF]/70 border-y border-[#E6DFD3]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-4">
          <p className="text-xs font-semibold tracking-wider uppercase text-[#264635]">
            Asesor de pedidos
          </p>
          <h2 className="font-[var(--font-display)] text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#141210] leading-[1.02] [text-wrap:balance]">
            Arma tu compra semanal o parrilla según presupuesto
          </h2>
          <p className="text-sm sm:text-base text-[#4F4A44] leading-relaxed">
            Cuéntanos si necesitas huevos de granja para tu hogar, cortes para un asado en Arica o
            ambos, y calculamos la combinación exacta con precios vigentes.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            {PRESET_PROMPTS.map(preset => (
              <button
                key={preset}
                type="button"
                onClick={() => handleAsk(preset)}
                disabled={loading || !aiEnabled}
                className="text-left text-xs font-medium px-3.5 py-2 rounded-lg border border-[#DCD4C6] bg-white text-[#2F2B27] hover:border-[#C2410C] hover:text-[#141210] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E6DFD3] rounded-xl p-6 space-y-5 shadow-sm">
          <form
            onSubmit={e => {
              e.preventDefault();
              handleAsk();
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <label htmlFor="grill-prompt" className="sr-only">
              Describe tu pedido ideal
            </label>
            <input
              id="grill-prompt"
              type="text"
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              placeholder="Ej: Una bandeja de 30 huevos y cortes para 4 personas con $30.000..."
              maxLength={400}
              disabled={!aiEnabled || loading}
              className="flex-1 min-h-[44px] px-4 py-2.5 text-sm bg-[#F7F3EC] border border-[#E6DFD3] rounded-lg text-[#141210] placeholder:text-[#8A837A] focus:outline-none focus:border-[#C2410C] focus:ring-2 focus:ring-[#C2410C]/15 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!aiEnabled || loading || prompt.trim().length < 3}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#141210] hover:bg-[#2A2622] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Calculando</span>
                </>
              ) : (
                <>
                  <span>Sugerir pedido</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {!aiEnabled && (
            <p className="text-sm text-[#57524C] bg-[#F7F3EC] border border-[#E6DFD3] rounded-lg px-4 py-3">
              El asistente inteligente requiere configurar la clave de Gemini en el servidor.
              Mientras tanto puedes agregar productos directamente desde el catálogo o packs.
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="text-sm text-[#9A3412] bg-orange-50 border border-orange-200 rounded-lg px-4 py-3"
            >
              {error}
            </div>
          )}

          {result && (
            <div className="space-y-4 pt-2 border-t border-[#EFE9DF]">
              <div className="flex items-start gap-3">
                <Leaf className="w-5 h-5 text-[#264635] shrink-0 mt-0.5" strokeWidth={1.75} />
                <p className="text-sm text-[#141210] leading-relaxed">{result.reply}</p>
              </div>

              {result.suggestedItems.length > 0 && (
                <div className="space-y-2">
                  <div className="divide-y divide-[#EFE9DF] border border-[#E6DFD3] rounded-lg">
                    {result.suggestedItems.map(item => (
                      <div
                        key={item.productId}
                        className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#141210] truncate">
                            {item.qty} × {item.name}
                          </p>
                          {item.reason && (
                            <p className="text-xs text-[#6B655E] mt-0.5">{item.reason}</p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums font-medium text-[#141210] shrink-0">
                          ${(item.price * item.qty).toLocaleString('es-CL')}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                    <div className="text-sm text-[#57524C]">
                      Total sugerido:{' '}
                      <span className="font-mono tabular-nums font-bold text-[#141210]">
                        ${result.estimatedTotal.toLocaleString('es-CL')} CLP
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyRecommendation(result.suggestedItems)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>
                        {addedFeedback ? 'Agregado al carro' : 'Agregar selección al carro'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
