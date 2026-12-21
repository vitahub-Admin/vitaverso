/**
 * POST /api/product-catalog/ai-search
 * Búsqueda semántica propulsada por Claude Haiku.
 *
 * Body: { query: string }
 *
 * Flujo:
 *  1. Claude interpreta la query (síntoma, objetivo, descripción libre)
 *     y devuelve lista de ingredientes/componentes relevantes
 *  2. Se busca en Supabase product_catalog por esos ingredientes
 *  3. Se ordena en tiers (pro + primary_ingredient / pro / resto) y dentro de
 *     cada tier los favoritos del profesional van primero
 *  4. Se enriquece con stock/precio desde la colección del afiliado (si hay cookie)
 */

import { NextResponse } from "next/server";
import Anthropic        from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { resolveCustomerId } from "@/lib/customerAppAuth";
import { buscarItemsPorIngredientes } from "@/lib/catalogoPro";
import { registrarUsoIA } from "@/lib/usoIA";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const supabase  = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

// ── Prompt del agente ─────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `Eres un asistente de soporte clínico para nutricionistas profesionales.
Tu rol es interpretar descripciones de objetivos de salud, síntomas o perfiles de pacientes
y traducirlos a ingredientes/nutraceuticos específicos disponibles en suplementación.

Reglas:
- Solo suplementos y nutraceuticos. Nunca medicamentos con receta.
- Devuelve ÚNICAMENTE JSON válido, sin texto adicional.
- Máximo 8 ingredientes, ordenados de mayor a menor relevancia clínica.
- Incluye el nombre del ingrediente en español y en inglés (para búsqueda).
- Justificación brevísima (≤10 palabras) por ingrediente.

Formato de respuesta:
{
  "ingredientes": [
    { "nombre": "Selenio", "en": "Selenium", "razon": "Conversión T4→T3, función tiroidea" },
    { "nombre": "Zinc", "en": "Zinc", "razon": "Caída de cabello, inmunidad" }
  ],
  "resumen": "Una oración describiendo el enfoque nutricional sugerido."
}`;

export async function POST(req) {
  try {
    const { query } = await req.json();
    if (!query?.trim()) {
      return NextResponse.json({ ok: false, error: "Query vacía" }, { status: 400 });
    }

    // Favoritos del profesional — se piden en paralelo con Claude porque solo
    // afectan el orden final. Sin sesión el Set queda vacío y el ranking se
    // comporta igual que antes.
    const favoritesPromise = (async () => {
      try {
        const customerId = await resolveCustomerId(req);
        if (!customerId) return new Set();
        const { data } = await supabase
          .from("vh_pro_favoritos")
          .select("product_id")
          .eq("customer_id", customerId);
        return new Set((data || []).map(r => String(r.product_id)));
      } catch {
        return new Set();
      }
    })();

    // 1. Claude interpreta la query
    const msg = await anthropic.messages.create({
      model:      "claude-haiku-4-5-20251001",
      max_tokens: 512,
      system:     SYSTEM_PROMPT,
      messages:   [{ role: "user", content: query.trim() }],
    });

    registrarUsoIA("ai_search", msg);
    let parsed;
    try {
      const text = msg.content[0]?.text ?? "";
      // Extraer JSON aunque Claude agregue algún texto extra
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(jsonMatch?.[0] ?? text);
    } catch {
      return NextResponse.json({ ok: false, error: "Claude no devolvió JSON válido" }, { status: 500 });
    }

    const ingredientes = parsed.ingredientes ?? [];
    if (!ingredientes.length) {
      return NextResponse.json({ ok: true, items: [], resumen: parsed.resumen, ingredientes: [] });
    }

    // 2–4. Búsqueda, ranking y enriquecimiento (compartido con Vita: src/lib/catalogoPro.js)
    const items = await buscarItemsPorIngredientes(ingredientes, await favoritesPromise);

    return NextResponse.json({
      ok:          true,
      items,
      resumen:     parsed.resumen ?? "",
      ingredientes,
      total:       items.length,
    });

  } catch (err) {
    console.error("[ai-search]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
