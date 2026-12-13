// Productos del catálogo en el formato del buscador de "Agregar suplemento" de la app de
// clientes: producto con sus variantes, dosis del frasco y modo de uso del fabricante.
// Lo usan GET /api/customer-app/products y POST /api/customer-app/products/identify.
import { variantMeta, supabase } from "@/lib/customerSupplements";
import { leerModoDeUso, suggestedTimes } from "@/lib/modoDeUso";

const SHOPIFY_STORE = process.env.SHOPIFY_STORE;
const SHOPIFY_ACCESS_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN;

/**
 * @param query búsqueda de Shopify (texto libre, o "id:1 OR id:2"); siempre solo productos activos
 * @returns [{ id, title, handle, image, variants: [{ id, title, price, image, durationDays,
 *            unitsPerBottle, doseUnit, modoDeUso?, dailyDose?, suggestedTimes? }] }]
 */
export async function productosParaApp(query, primeros = 10) {
  const res = await fetch(`https://${SHOPIFY_STORE}/admin/api/2024-04/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": SHOPIFY_ACCESS_TOKEN },
    body: JSON.stringify({
      query: `query searchProducts($query: String!, $n: Int!) {
        products(first: $n, query: $query) {
          edges {
            node {
              id
              title
              handle
              variants(first: 5) {
                edges {
                  node {
                    id
                    title
                    price
                    image { url }
                    product { handle featuredImage { url } }
                    duracion:       metafield(namespace: "custom", key: "duraci_n_del_producto") { value }
                    tipo_dosis:     metafield(namespace: "custom", key: "tipo_dosis") { value }
                    dosis:          metafield(namespace: "custom", key: "dosis") { value }
                    total_unidades: metafield(namespace: "custom", key: "total_unidades") { value }
                    total_dosis:    metafield(namespace: "custom", key: "total_dosis") { value }
                  }
                }
              }
              images(first: 1) {
                edges { node { url } }
              }
            }
          }
        }
      }`,
      // Solo productos publicados (no borradores ni archivados)
      variables: { query: `(${query}) status:active`, n: primeros },
    }),
  });

  const data = await res.json();
  const raw = data?.data?.products?.edges ?? [];

  const products = raw.map(({ node }) => ({
    id: node.id.split("/").pop(),
    title: node.title,
    handle: node.handle,
    image: node.images?.edges?.[0]?.node?.url ?? null,
    variants: node.variants.edges.map(({ node: v }) => {
      const meta = variantMeta(v);
      return {
        id: v.id.split("/").pop(),
        title: v.title,
        price: v.price,
        image: meta.image,
        durationDays: meta.metafieldDuration,
        unitsPerBottle: meta.unitsPerBottle,
        doseUnit: meta.tipoDosis?.toLowerCase() || null,
      };
    }),
  }));

  // Modo de uso del fabricante (product_catalog), igual que en los suplementos que vienen de
  // un pedido: el texto para mostrarlo y, si se entiende, la dosis diaria y las horas sugeridas
  const ids = products.flatMap((p) => p.variants.map((v) => Number(v.id))).filter((v) => v > 0);
  if (ids.length) {
    const { data: usos } = await supabase
      .from("product_catalog")
      .select("variant_id, modo_de_uso")
      .in("variant_id", ids)
      .not("modo_de_uso", "is", null);
    const usoDe = Object.fromEntries((usos ?? []).map((u) => [String(u.variant_id), u.modo_de_uso.trim()]));
    for (const p of products) {
      for (const v of p.variants) {
        const texto = usoDe[v.id];
        if (!texto) continue;
        const leido = leerModoDeUso(texto);
        v.modoDeUso = texto;
        v.dailyDose = leido?.porDia ?? null;
        v.suggestedTimes = leido ? suggestedTimes(leido.momentos, leido.tomas) : null;
      }
    }
  }

  return products;
}
