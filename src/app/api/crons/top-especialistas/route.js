// GET /api/crons/top-especialistas
//
// Reemplaza el flujo "My workflow 9" de n8n. Cada noche calcula, por producto, los 3
// profesionales que más lo venden y lo escribe en el metafield de producto
// `custom.arr_top_especialistas` (json: {"topRefs":["handle-coleccion", ...]}), que la ficha
// de la tienda lee para "Profesionales que lo recomiendan" (sections/main-product.liquid).
//
// Fuente: tabla `orders` (órdenes pagadas, con specialist_ref válido) de los últimos 12 meses;
// el handle sale de la colección personal de cada profesional (affiliates.shopify_collection_id).
// Solo se escribe lo que cambió. Nunca borra el metafield de un producto que ya no tiene ventas.
//
// Vercel Cron diario. Authorization: Bearer CRON_SECRET.
// ?simular=1 → muestra cuántos productos cambiarían (y unos ejemplos) sin escribir.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const maxDuration = 300;

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const MESES = 12;
const TOP = 3;

async function gql(query, variables) {
  const r = await fetch(`https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/graphql.json`, {
    method: "POST",
    headers: { "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 300));
  return j.data;
}

async function ordenes() {
  const desde = new Date(Date.now() - MESES * 30.5 * 86400000).toISOString();
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("orders")
      .select("specialist_ref, line_items")
      .eq("financial_status", "paid")
      .gte("shopify_created_at", desde)
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

export async function GET(req) {
  if (req.headers.get("Authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const simular = new URL(req.url).searchParams.get("simular") === "1";
  try {
    // 1. Conteo producto × profesional (suma las unidades vendidas)
    const conteo = new Map(); // productId -> Map(ref -> n)
    for (const o of await ordenes()) {
      const ref = String(o.specialist_ref || "").trim();
      if (!ref || ref === "0000") continue;
      for (const li of o.line_items || []) {
        const pid = li.product_id ? String(li.product_id) : null;
        if (!pid) continue;
        if (!conteo.has(pid)) conteo.set(pid, new Map());
        const m = conteo.get(pid);
        m.set(ref, (m.get(ref) || 0) + (Number(li.quantity) || 1));
      }
    }

    // 2. Profesional -> handle de su colección
    const { data: afs, error } = await supabase
      .from("affiliates")
      .select("shopify_customer_id, shopify_collection_id")
      .not("shopify_collection_id", "is", null)
      .eq("status", "active").is("deleted_at", null);
    if (error) throw new Error(error.message);
    const colPorRef = new Map(afs.map((a) => [String(a.shopify_customer_id), String(a.shopify_collection_id)]));
    const colIds = [...new Set(colPorRef.values())];
    const handlePorCol = new Map();
    for (let i = 0; i < colIds.length; i += 100) {
      const d = await gql(`query($ids:[ID!]!){ nodes(ids:$ids){ ... on Collection { id handle } } }`,
        { ids: colIds.slice(i, i + 100).map((id) => `gid://shopify/Collection/${id}`) });
      for (const n of d.nodes) if (n?.handle) handlePorCol.set(n.id.split("/").pop(), n.handle);
    }
    const handlePorRef = new Map();
    for (const [ref, col] of colPorRef) if (handlePorCol.has(col)) handlePorRef.set(ref, handlePorCol.get(col));

    // 3. Top 3 por producto
    const deseado = new Map(); // productId -> [handles]
    for (const [pid, m] of conteo) {
      const top = [...m.entries()]
        .filter(([ref]) => handlePorRef.has(ref))
        .sort((a, b) => b[1] - a[1])
        .slice(0, TOP)
        .map(([ref]) => handlePorRef.get(ref));
      if (top.length) deseado.set(pid, top);
    }

    // 4. Comparar con lo que hay y escribir solo las diferencias
    const pids = [...deseado.keys()];
    const cambios = [];
    for (let i = 0; i < pids.length; i += 100) {
      const d = await gql(`query($ids:[ID!]!){ nodes(ids:$ids){ ... on Product { id metafield(namespace:"custom", key:"arr_top_especialistas"){ value } } } }`,
        { ids: pids.slice(i, i + 100).map((id) => `gid://shopify/Product/${id}`) });
      for (const n of d.nodes) {
        if (!n?.id) continue; // producto que ya no existe
        const pid = n.id.split("/").pop();
        const nuevo = JSON.stringify({ topRefs: deseado.get(pid) });
        let igual = false;
        try { igual = JSON.stringify(JSON.parse(n.metafield?.value || "null")) === nuevo; } catch { /* distinto */ }
        if (!igual) cambios.push({ ownerId: n.id, namespace: "custom", key: "arr_top_especialistas", type: "json", value: nuevo });
      }
    }

    const errores = [];
    if (!simular) {
      for (let i = 0; i < cambios.length; i += 25) {
        const d = await gql(`mutation($m:[MetafieldsSetInput!]!){ metafieldsSet(metafields:$m){ userErrors{ message } } }`, { m: cambios.slice(i, i + 25) });
        const ue = d.metafieldsSet?.userErrors || [];
        if (ue.length) errores.push(...ue.map((u) => u.message));
      }
    }
    console.log(`top-especialistas: ${pids.length} productos con ventas, ${cambios.length} cambios, ${errores.length} errores`);
    return NextResponse.json({
      ok: true, simular, productosConVentas: pids.length, cambios: cambios.length, errores,
      ejemplos: cambios.slice(0, 5).map((c) => ({ producto: c.ownerId, value: c.value })),
    });
  } catch (e) {
    console.error("❌ top-especialistas:", e);
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
