/**
 * Péptidos: catálogo propio (tabla `peptidos`) visible solo para una whitelist
 * (tabla `peptidos_acceso`). Ver supabase/migrations/peptidos.sql.
 *
 * REGLA: todo lo que entregue datos de péptidos pasa por `puedeVerPeptidos`. Quien no esté
 * en la lista no debe poder distinguir "no existe" de "no tengo acceso": las rutas responden 404.
 * Si las tablas aún no existen, nadie tiene acceso (no rompe nada).
 */
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

const COLUMNAS_LISTA = "slug, nombre, subtitulo, marca, familia, precio, mg_por_vial, imagen_url, stock, orden";
// `datos` trae la ficha técnica completa del fabricante y pesa: se pide solo en la ficha, nunca en la lista.
const COLUMNAS_FICHA = `${COLUMNAS_LISTA}, sku, para_que_sirve, modo_uso, componentes, video_url, documentos, datos`;

// La clave con que viaja un péptido en el armador y la comisión viven en su propio módulo (sin
// Supabase), porque las necesitan también las páginas del navegador. Se re-exportan para no tener
// dos rutas hacia lo mismo.
export { CLAVE_PEPTIDO, esClavePeptido, slugDeClave, COMISION_PEPTIDOS_PCT, comisionPct } from "@/lib/peptidosClave";
import { COMISION_PEPTIDOS_PCT, comisionPct } from "@/lib/peptidosClave";

// Acceso: se recuerda 60 s por profesional para no consultar en cada mensaje de Vita
const cacheAcceso = new Map(); // customerId → { at, ok }
const VIGENCIA = 60 * 1000;

export async function puedeVerPeptidos(customerId) {
  if (!customerId) return false;
  const id = String(customerId);
  const c = cacheAcceso.get(id);
  if (c && Date.now() - c.at < VIGENCIA) return c.ok;
  let ok = false;
  try {
    const { data, error } = await supabase
      .from("peptidos_acceso").select("customer_id").eq("customer_id", id).maybeSingle();
    if (error && !/relation|schema cache|does not exist/i.test(error.message)) {
      console.warn("[peptidos] acceso:", error.message);
    }
    ok = Boolean(data);
  } catch (err) {
    console.warn("[peptidos] acceso:", err?.message);
  }
  if (cacheAcceso.size > 2000) cacheAcceso.clear();
  cacheAcceso.set(id, { at: Date.now(), ok });
  return ok;
}

export async function listarPeptidos() {
  // La comisión se pide como campo suelto del jsonb: la card del catálogo la muestra igual que la
  // de un producto, y traer `datos` entero para un número serían las 17 fichas completas.
  const { data, error } = await supabase
    .from("peptidos").select(`${COLUMNAS_LISTA}, comision_pct:datos->>comision_pct`)
    .eq("activo", true).order("orden").order("nombre");
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({ ...p, comision_pct: Number(p.comision_pct ?? COMISION_PEPTIDOS_PCT) }));
}

export async function obtenerPeptido(slug) {
  const { data, error } = await supabase
    .from("peptidos").select(COLUMNAS_FICHA).eq("slug", String(slug)).eq("activo", true).maybeSingle();
  if (error) throw new Error(error.message);
  return data ?? null;
}

// Peso del vial para que el checkout de Shopify cotice el envío. Es un liofilizado en su caja:
// poco peso y poco volumen. Se puede afinar por péptido con `datos.peso_g`.
const PESO_VIAL_G = 60;

/**
 * Datos de cobro de los péptidos de un carrito, leídos del servidor.
 *
 * El precio NUNCA sale del carrito del cliente: el armador guarda su carrito en el localStorage
 * del navegador, así que un precio que venga de ahí es un precio que el comprador puede editar.
 *
 * @param {string[]} slugs
 * @returns {Promise<Map<string, object>>} slug → { slug, nombre, sku, precio, stock, comision_pct, peso_g, mg_por_vial }
 */
export async function peptidosParaCobro(slugs) {
  const unicos = [...new Set((slugs || []).filter(Boolean).map(String))];
  if (!unicos.length) return new Map();
  const { data, error } = await supabase
    .from("peptidos")
    .select("slug, nombre, subtitulo, sku, precio, stock, mg_por_vial, datos")
    .in("slug", unicos)
    .eq("activo", true);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((p) => [p.slug, {
    slug: p.slug,
    nombre: p.nombre,
    subtitulo: p.subtitulo,
    sku: p.sku || null,
    precio: Number(p.precio ?? 0),
    stock: Number(p.stock ?? 0),
    mg_por_vial: p.mg_por_vial == null ? null : Number(p.mg_por_vial),
    comision_pct: comisionPct(p),
    peso_g: Number(p.datos?.peso_g ?? PESO_VIAL_G),
  }]));
}

/**
 * Descuenta stock al venderse. Los péptidos no están en Shopify ni en BaseLinker, así que el
 * inventario lo llevamos nosotros. Nunca baja de 0 y cada péptido va por separado: si uno falla,
 * los demás igual se descuentan (perder el descuento de un vial es peor que descontarlo dos veces,
 * y el stock es manual de todos modos).
 * @param {Array<{slug: string, cantidad: number}>} ventas
 */
export async function descontarStock(ventas) {
  const resultados = [];
  for (const { slug, cantidad } of ventas || []) {
    const n = Number(cantidad) || 0;
    if (!slug || n <= 0) continue;
    try {
      const { data, error } = await supabase.from("peptidos").select("stock").eq("slug", slug).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) { resultados.push({ slug, ok: false, error: "no existe" }); continue; }
      const nuevo = Math.max(0, Number(data.stock ?? 0) - n);
      const { error: errUpd } = await supabase
        .from("peptidos").update({ stock: nuevo, updated_at: new Date().toISOString() }).eq("slug", slug);
      if (errUpd) throw new Error(errUpd.message);
      resultados.push({ slug, ok: true, antes: Number(data.stock ?? 0), ahora: nuevo });
    } catch (err) {
      console.error("[peptidos] descontarStock", slug, err?.message);
      resultados.push({ slug, ok: false, error: err?.message });
    }
  }
  return resultados;
}

// ── Para la capa de contexto de Vita ──────────────────────────────────────────
let resumenCache = { at: 0, texto: "" };
export async function resumenParaVita() {
  if (Date.now() - resumenCache.at < 5 * 60 * 1000) return resumenCache.texto;
  let texto = "";
  try {
    const lista = await listarPeptidos();
    texto = lista
      .map((p) => `- ${p.nombre}${p.mg_por_vial ? ` (${Number(p.mg_por_vial)} mg por frasco)` : ""}${p.stock > 0 ? "" : " — agotado"}`)
      .join("\n");
  } catch (err) {
    console.warn("[peptidos] resumen:", err?.message);
  }
  resumenCache = { at: Date.now(), texto };
  return texto;
}
