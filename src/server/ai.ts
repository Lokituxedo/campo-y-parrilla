import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { AiRecommendationItem, AiRecommendationResponse, Product } from '../types.ts';
import { config } from './config.ts';

let cachedAiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || config.geminiApiKey;
  if (!apiKey) return null;
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

export async function generateGrillRecommendation(
  prompt: string,
  activeProducts: Product[]
): Promise<AiRecommendationResponse> {
  const ai = getAiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
  }

  const catalogContext = activeProducts
    .map(
      p =>
        `- ID ${p.id}: ${p.name} (${p.category}${p.is_anchor ? ' · PRODUCTO ANCLA' : ''}) — $${p.price.toLocaleString('es-CL')} CLP. ${p.unit_info}. ${p.description}`
    )
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Consulta del cliente: "${prompt}"\n\nCatálogo activo en tienda:\n${catalogContext}`,
    config: {
      systemInstruction:
        'Eres el asesor de pedidos de Campo & Parrilla en Arica, Chile, una pyme de mujeres emprendedoras enfocada en huevos de granja de libre pastoreo (producto principal ancla) y cortes de carne del sur. Recomienda pedidos prácticos usando EXCLUSIVAMENTE productos del catálogo activo proporcionado. Si el cliente busca reposición semanal o desayuno familiar, prioriza Bandeja Huevos Granja 30 un. o Docena junto a cortes si desea. Si organiza un asado, calcula ~350g-450g de carne por adulto y sugiere sumar huevos de granja para acompañar o completar el pedido mínimo de $15.000 CLP. Responde siempre en español chileno claro y conciso (máximo 3 oraciones en reply), respetando el presupuesto indicado.',
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Explicación breve en español de por qué esta combinación funciona.',
          },
          suggestedItems: {
            type: Type.ARRAY,
            description: 'Lista de productos del catálogo recomendados con cantidades enteras.',
            items: {
              type: Type.OBJECT,
              properties: {
                productId: { type: Type.INTEGER },
                qty: { type: Type.INTEGER },
                reason: { type: Type.STRING },
              },
              required: ['productId', 'qty', 'reason'],
            },
          },
        },
        required: ['reply', 'suggestedItems'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    reply?: string;
    suggestedItems?: Array<{ productId: number; qty: number; reason: string }>;
  };

  const productMap = new Map(activeProducts.map(p => [p.id, p]));
  const validItems: AiRecommendationItem[] = [];

  for (const item of parsed.suggestedItems || []) {
    const product = productMap.get(Number(item.productId));
    const qty = Math.max(1, Math.min(20, Math.floor(Number(item.qty) || 1)));
    if (product) {
      validItems.push({
        productId: product.id,
        name: product.name,
        price: product.price,
        qty,
        reason: String(item.reason || '').slice(0, 120),
      });
    }
  }

  const estimatedTotal = validItems.reduce((sum, item) => sum + item.price * item.qty, 0);

  return {
    reply: parsed.reply || 'Aquí tienes una selección pensada para tu mesa y parrilla.',
    suggestedItems: validItems,
    estimatedTotal,
  };
}
