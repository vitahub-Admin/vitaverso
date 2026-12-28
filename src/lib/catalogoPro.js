/**
 * Búsqueda de productos del catálogo por ingredientes (la comparten el buscador con IA
 * del armador y Vita).
 *
 *  1. Busca en Supabase product_catalog por componente / título
 *  2. Ordena en tiers (pro + ingrediente principal / pro / resto); dentro de cada tier,
 *     favoritos del profesional primero y luego el orden de relevancia de los ingredientes
 *  3. Enriquece con imagen, variantes, stock y comisión desde Shopify / Supabase
 *
 * ingredientes: [{ nombre, en?, razon? }] ordenados de más a menos relevante.
 * Devuelve los items con la misma forma que usa el armador (product_id, title, brand,
 * image_url, variants[], min_price, commission_percent, ai_match, ...).
 */
import { createClient } from "@supabase/supabase-js";
import { normalizarTag } from "@/lib/tagsCatalogo";

const GQL_URL   = `https://${process.env.SHOPIFY_STORE}/admin/api/2025-01/graphql.json`;
const GQL_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;

async function shopifyGql(query, variables = {}) {
  const res = await fetch(GQL_URL, {
    method:  "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": GQL_TOKEN },
    body:    JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(json.errors.map(e => e.message).join(" | "));
  return json.data;
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

/** Ids de producto que el profesional marcó como favoritos (Set vacío sin sesión). */
export async function favoritosDe(customerId) {
  try {
    if (!customerId) return new Set();
    const { data } = await supabase
      .from("vh_pro_favoritos")
      .select("product_id")
      .eq("customer_id", customerId);
    return new Set((data || []).map(r => String(r.product_id)));
  } catch {
    return new Set();
  }
}

export async function buscarItemsPorIngredientes(ingredientes, favoriteIds = new Set(), temas = []) {
  ingredientes = ingredientes ?? [];
  // Temas ("menopausia", "salud femenina"): se buscan en los tags de Shopify guardados en product_catalog.tags
  const temasNorm = [...new Set((temas ?? []).map(normalizarTag).filter((t) => t.length > 2))];
  if (!ingredientes.length && !temasNorm.length) return [];

  // 2. Buscar en Supabase por cada ingrediente (componente o título)
  //    Construimos condiciones OR para cada ingrediente (es + en)
  // Sanitizar términos: extraer palabras simples (sin paréntesis, comas, etc.)
  // "Probióticos (Lactobacillus, Bifidobacterium)" → ["Probióticos", "Lactobacillus", "Bifidobacterium"]
  const sanitizeTerms = (str) =>
    str.replace(/[()[\]{}]/g, " ")   // quitar paréntesis
       .split(/[,/|]/)               // separar por coma, slash, pipe
       .map(s => s.trim())
       .filter(s => s.length > 2);  // descartar muy cortos

  const terminos = [...new Set(
    ingredientes.flatMap(i => [i.nombre, i.en].filter(Boolean).flatMap(sanitizeTerms))
  )];

  // Construir OR para Supabase — cada término como condición separada
  let usarTags = temasNorm.length > 0;
  const condicionTags = () => usarTags ? `tags.ov.{${temasNorm.map((t) => `"${t.replace(/"/g, "")}"`).join(",")}}` : null;
  const orConditions = () => [
    ...terminos.map(t => `componente.ilike.%${t}%,title.ilike.%${t}%`),
    ...(usarTags ? [condicionTags()] : []),
  ].join(",");

  // Más rows porque hay una por variante y deduplicamos por product_id.
  //
  // Solo productos que se venden: el catálogo guarda también los archivados,
  // borradores y sin listar (35% de las filas), y como el límite de 200 corta
  // antes de deduplicar, esos le quitaban lugar a los activos.
  // `status is null` se deja pasar: son filas que el sync todavía no llenó, y
  // esconderlas haría desaparecer productos buenos mientras tanto.
  const consultar = (soloVendibles) => {
    let q = supabase
      .from("product_catalog")
      .select(`product_id, title, brand, componente, primary_ingredient, is_professional, price, level_1, level_2, level_3${usarTags ? ", tags" : ""}`)
      .or(orConditions());
    if (soloVendibles) q = q.or("status.eq.ACTIVE,status.is.null");
    return q.order("is_professional", { ascending: false }).limit(200);
  };

  let { data: rows, error: dbError } = await consultar(true);
  // Si la columna `status` aún no existe (SQL sin correr) se busca sin filtrar,
  // en vez de dejar al buscador roto.
  if (dbError && /status/i.test(dbError.message)) ({ data: rows, error: dbError } = await consultar(false));

  // Si la columna `tags` aún no existe (SQL sin correr), se busca solo por ingrediente
  if (dbError && /tags/i.test(dbError.message) && terminos.length) {
    usarTags = false;
    ({ data: rows, error: dbError } = await consultar(true));
  }
  if (dbError) throw new Error(dbError.message);

  // 3. Deduplicar por product_id (hay una fila por variante)
  //    Ranking:
  //      tier1 → pro + primary_ingredient match
  //      tier2 → pro + componente/title match
  //      tier3 → no pro
  //    Dentro de cada tier se ordena por el índice (rank) del ingrediente
  //    en la lista de Claude (posición 0 = máxima relevancia clínica).
  const seen  = new Set();
  const tier0 = []; // coincidencia por tag (tema): primero, sea o no línea profesional
  const tier1 = [];
  const tier2 = [];
  const tier3 = [];

  for (const row of rows ?? []) {
    const id = String(row.product_id);
    if (seen.has(id)) continue;
    seen.add(id);

    // Encontrar el ingrediente de Claude que mejor coincide,
    // guardando su posición en la lista (rank)
    let matchRank = Infinity;
    let match     = null;
    ingredientes.forEach((i, idx) => {
      if (match) return; // ya encontramos el primero (más relevante)
      const terms = [i.nombre, i.en].filter(Boolean).map(t => t.toLowerCase());
      const fields = [
        row.primary_ingredient ?? "",
        row.componente         ?? "",
        row.title              ?? "",
      ].map(f => f.toLowerCase());
      if (terms.some(t => fields.some(f => f.includes(t)))) {
        match     = i;
        matchRank = idx;
      }
    });

    const item = {
      product_id:         id,
      title:              row.title,
      brand:              row.brand,
      is_professional:    !!row.is_professional,
      is_favorite:        favoriteIds.has(id),
      level_1:            row.level_1 || null,
      level_2:            row.level_2 || null,
      level_3:            row.level_3 || null,
      image_url:          null,
      min_price:          row.price ?? null,
      commission_percent: 0,
      all_out_of_stock:   false,
      variants:           [],
      ai_match:           match ? { nombre: match.nombre, razon: match.razon, rank: matchRank } : null,
    };

    const isPro = row.is_professional;
    const inPrimary = match && [match.nombre, match.en].filter(Boolean).some(t =>
      row.primary_ingredient?.toLowerCase().includes(t.toLowerCase())
    );

    // Coincidencia por tag: es lo que la tienda clasificó con ese tema, así que va antes que
    // cualquier coincidencia por ingrediente (los favoritos siguen subiendo dentro del grupo)
    const porTag = temasNorm.find((t) => (row.tags ?? []).includes(t));
    if (porTag) item.ai_match = { nombre: porTag, razon: "etiqueta", rank: -1 };

    if (porTag)                 tier0.push(item);
    else if (isPro && inPrimary) tier1.push(item);
    else if (isPro)         tier2.push(item);
    else                    tier3.push(item);
  }

  // Ordenar dentro de cada tier: primero los favoritos del profesional,
  // después por el rank del ingrediente de Claude. Los favoritos suben dentro
  // de su tier pero nunca saltan a uno superior — los requisitos clínicos de
  // cada nivel se mantienen intactos.
  const byFavThenRank = (a, b) => {
    if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
    return (a.ai_match?.rank ?? 99) - (b.ai_match?.rank ?? 99);
  };
  const ranked = [
    ...tier0.sort(byFavThenRank),
    ...tier1.sort(byFavThenRank),
    ...tier2.sort(byFavThenRank),
    ...tier3.sort(byFavThenRank),
  ];

  // 4. Enriquecer con imagen + variantes desde Shopify (batch por IDs)
  //    Shopify nodes() acepta hasta 250 GIDs en una query
  const gids = ranked.map(i => `gid://shopify/Product/${i.product_id}`);
  let shopifyMap = {}; // product_id → { image_url, variants, min_price }

  try {
    const chunks = [];
    for (let i = 0; i < gids.length; i += 100) chunks.push(gids.slice(i, i + 100));

    for (const chunk of chunks) {
      const data = await shopifyGql(`
        query($ids: [ID!]!) {
          nodes(ids: $ids) {
            ... on Product {
              id
              featuredImage { url }
              variants(first: 15) {
                edges { node {
                  id title price sku
                  inventoryQuantity inventoryPolicy
                }}
              }
            }
          }
        }
      `, { ids: chunk });

      for (const node of data?.nodes ?? []) {
        if (!node?.id) continue;
        const pid = node.id.replace("gid://shopify/Product/", "");
        const variantEdges = node.variants?.edges ?? [];
        const variants = variantEdges.map(({ node: v }) => ({
          variant_id:    Number(v.id.replace("gid://shopify/ProductVariant/", "")),
          variant_title: v.title === "Default Title" ? null : v.title,
          price:         parseFloat(v.price || 0),
          sku:           v.sku || null,
          stock:         v.inventoryPolicy === "CONTINUE" ? null : v.inventoryQuantity,
        }));
        const prices = variants.map(v => v.price).filter(Boolean);
        shopifyMap[pid] = {
          image_url: node.featuredImage?.url ?? null,
          variants,
          min_price: prices.length ? Math.min(...prices) : null,
        };
      }
    }
  } catch (e) {
    console.warn("[ai-search] Shopify enrich error:", e.message);
  }

  // Fusionar datos de Shopify con los items rankeados
  const enriched = ranked.map(item => {
    const sh = shopifyMap[item.product_id];
    return {
      ...item,
      image_url:        sh?.image_url  ?? null,
      // La marca es la de nuestro catálogo. El vendor de Shopify es el distribuidor
      // (ej. "OLSEGO GROUP" para NOW Foods), así que no se usa de respaldo.
      brand:            item.brand ?? null,
      min_price:        sh?.min_price  ?? item.min_price,
      variants:         sh?.variants   ?? [],
      all_out_of_stock: sh?.variants?.length
        ? sh.variants.every(v => v.stock !== null && v.stock <= 0)
        : false,
    };
  });

  // Comisiones desde product_variant_commissions (igual que la ruta normal)
  const allVariantIds = enriched.flatMap(p => p.variants.map(v => v.variant_id));
  let commissionMap = {};
  if (allVariantIds.length) {
    try {
      const { data: commData } = await supabase
        .from("product_variant_commissions")
        .select("variant_id, commission_percent")
        .in("variant_id", allVariantIds)
        .eq("active", true);
      for (const c of commData || []) commissionMap[c.variant_id] = Number(c.commission_percent);
    } catch {}
  }

  const items = enriched.map(item => {
    const maxComm = item.variants.length
      ? Math.max(0, ...item.variants.map(v => commissionMap[v.variant_id] ?? 0))
      : 0;
    return { ...item, commission_percent: maxComm };
  });

  return items;
}
