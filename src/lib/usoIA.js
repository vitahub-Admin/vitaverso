/**
 * Contabilidad del uso de la API de Anthropic (tabla `ia_uso`, ver supabase/migrations/ia_uso.sql).
 *
 * Una fila por consulta: quién, qué función, cuántos tokens. NUNCA guarda el texto de la pregunta
 * ni de la respuesta (puede traer datos de pacientes). Nunca rompe la consulta: si falla, avisa
 * en consola; si la tabla aún no existe, se apaga sola hasta reiniciar el servidor.
 */
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
let apagado = false;

/**
 * @param funcion   "vita_pro" | "vita_app" | "tienda_ia" | "identificar_producto" | "ai_search"
 * @param respuestas  respuestas del SDK de esa consulta (una o varias si hubo búsquedas)
 * @param extra  { cliente, pagina, productos, acciones, saludo, error, etiqueta, datos }
 *
 * ETIQUETA (para medir un evento, producto o descuento): sale de, en este orden,
 *   1. extra.etiqueta (la pone el código o la manda el cliente, p. ej. ?etiqueta=buen-fin en la URL),
 *   2. la variable de entorno IA_ETIQUETA (una campaña "activa" que marca todo mientras dure),
 *   3. nada (null).
 * DATOS: objeto libre (jsonb) para guardar lo que haga falta de esa campaña.
 */
export const limpiarEtiqueta = (t) => {
  const v = String(t ?? "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return v || null;
};

export function registrarUsoIA(funcion, respuestas, extra = {}) {
  if (apagado) return;
  try {
    const lista = (Array.isArray(respuestas) ? respuestas : [respuestas]).filter(Boolean);
    const suma = (k) => lista.reduce((t, r) => t + (r.usage?.[k] ?? 0), 0);
    const fila = {
      funcion,
      modelo: lista.at(-1)?.model ?? null,
      cliente: extra.cliente != null ? String(extra.cliente) : null,
      pagina: extra.pagina ? String(extra.pagina).slice(0, 80) : null,
      llamadas_api: lista.length,
      tokens_entrada: suma("input_tokens"),
      tokens_salida: suma("output_tokens"),
      tokens_cache_lectura: suma("cache_read_input_tokens"),
      tokens_cache_escritura: suma("cache_creation_input_tokens"),
      productos_mostrados: extra.productos ?? null,
      acciones: extra.acciones?.length ? extra.acciones.join(",") : null,
      saludo: extra.saludo ?? null,
      error: !!extra.error,
      etiqueta: limpiarEtiqueta(extra.etiqueta) ?? limpiarEtiqueta(process.env.IA_ETIQUETA),
      datos: extra.datos && typeof extra.datos === "object" ? extra.datos : null,
    };
    console.log(`[ia] ${funcion} in=${fila.tokens_entrada} out=${fila.tokens_salida} cache_r=${fila.tokens_cache_lectura} llamadas=${fila.llamadas_api}`);
    supabase.from("ia_uso").insert(fila).then(({ error }) => {
      if (!error) return;
      if (error.code === "PGRST205" || error.code === "42P01") {
        apagado = true;
        console.warn("[usoIA] la tabla ia_uso no existe todavía: corre supabase/migrations/ia_uso.sql");
      } else console.warn("[usoIA]", error.message);
    });
  } catch (err) {
    console.warn("[usoIA]", err?.message);
  }
}
