/**
 * Borrador de Shopify para un protocolo que lleva péptidos.
 *
 * Por qué no sirve el camino de siempre: el link que recibe el paciente es un permalink
 * `/cart/<variante>:<cantidad>`, y eso solo acepta variantes que existan en Shopify. Los péptidos
 * no están en Shopify a propósito, así que un protocolo que los lleve se cobra con un pedido
 * borrador, igual que el cobro de consultorio (`cobroShopify.js`): los productos van como variante
 * real y cada péptido como una línea libre con su título, su precio y su SKU.
 *
 * Qué se mantiene: `specialist_ref` y `share_cart` viajan como atributos del borrador y Shopify los
 * convierte en `note_attributes` de la orden, que es de donde los lee el webhook. La atribución al
 * profesional y el protocolo quedan igual que en un carrito normal.
 *
 * Qué NO se mantiene, y hay que saberlo: el borrador no pasa por las funciones de descuento del
 * carrito, así que los descuentos de Kaching no corren; y el paciente no puede cambiar cantidades,
 * el borrador es fijo.
 *
 * El precio de cada péptido se lee de Supabase aquí dentro. El carrito del armador vive en el
 * localStorage del navegador: un precio que venga de ahí es un precio que el comprador puede editar.
 */
import { peptidosParaCobro } from "@/lib/peptidos";

const GQL = `https://${process.env.SHOPIFY_STORE}/admin/api/2025-01/graphql.json`;

// Etiqueta para reconocer estas órdenes en Shopify y en BaseLinker.
export const ETIQUETA_PEPTIDOS = "peptidos";

// La tienda es Vitahub (MXN, gramos). El precio de una línea libre lleva su moneda.
const MONEDA = "MXN";

async function gql(query, variables) {
  const res = await fetch(GQL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join(" | "));
  return json.data;
}

const recorte = (t, n = 120) => String(t || "").replace(/\s+/g, " ").trim().slice(0, n);

/**
 * @param {object} p
 * @param {Array}  p.productos  [{ variant_id, quantity }] variantes reales de Shopify
 * @param {Array}  p.peptidos   [{ slug, quantity, instruccion }]
 * @param {object} p.attributes { specialist_ref, share_cart } — los lee el webhook
 * @param {string} [p.email]    del paciente, si se tiene: ahí le llega el comprobante
 * @param {string} [p.nombre]   del paciente, para la nota
 * @returns {{ id, invoiceUrl, total, peptidos: Array }}
 */
export async function crearBorradorProtocolo({ productos = [], peptidos = [], attributes = {}, email, nombre }) {
  if (!peptidos.length) throw new Error("Este borrador es solo para protocolos con péptidos");

  // Precio, SKU y stock reales, del servidor
  const fichas = await peptidosParaCobro(peptidos.map((p) => p.slug));

  const faltan = peptidos.filter((p) => !fichas.has(p.slug));
  if (faltan.length) {
    throw new Error(`Ya no está disponible: ${faltan.map((f) => f.slug).join(", ")}. Quítalo del protocolo.`);
  }

  // Sin stock no se cobra: el péptido no se repone solo y el paciente pagaría algo que no hay.
  const sinStock = peptidos.filter((p) => fichas.get(p.slug).stock < (Number(p.quantity) || 1));
  if (sinStock.length) {
    const nombrar = (p) => `"${fichas.get(p.slug).nombre}" (quedan ${fichas.get(p.slug).stock})`;
    throw new Error(
      sinStock.length === 1
        ? `No hay existencias suficientes de ${nombrar(sinStock[0])}. Ajusta la cantidad o quítalo del protocolo.`
        : `No hay existencias suficientes de: ${sinStock.map(nombrar).join(", ")}.`
    );
  }

  const lineItems = [];

  // Productos de la tienda: variante real, a su precio vivo. Shopify descuenta inventario y
  // BaseLinker los importa con su SKU, como cualquier orden.
  for (const p of productos) {
    lineItems.push({
      variantId: `gid://shopify/ProductVariant/${p.variant_id}`,
      quantity: Math.max(1, Number(p.quantity) || 1),
    });
  }

  // Péptidos: línea libre. Lleva SKU y peso a propósito — se despacha como cualquier producto, así
  // que quien prepara el paquete tiene que poder identificarlo y el checkout tiene que poder
  // cotizar el envío. El inventario NO lo mueve Shopify: lo descontamos nosotros al pagarse.
  const detallePeptidos = [];
  for (const p of peptidos) {
    const f = fichas.get(p.slug);
    const cantidad = Math.max(1, Number(p.quantity) || 1);
    lineItems.push({
      title: f.subtitulo ? `${f.nombre} — ${recorte(f.subtitulo, 60)}` : f.nombre,
      // `originalUnitPrice` quedó deprecado en 2025-01 a favor de este, que lleva la moneda.
      originalUnitPriceWithCurrency: { amount: f.precio.toFixed(2), currencyCode: MONEDA },
      quantity: cantidad,
      taxable: false,
      requiresShipping: true,
      ...(f.sku ? { sku: f.sku } : {}),
      weight: { unit: "GRAMS", value: f.peso_g },
      customAttributes: [
        // Lo lee el webhook para acreditar la comisión y descontar el stock.
        { key: "_peptido", value: f.slug },
        ...(p.instruccion ? [{ key: "Indicación", value: recorte(p.instruccion, 240) }] : []),
      ],
    });
    detallePeptidos.push({ slug: f.slug, nombre: f.nombre, cantidad, precio: f.precio, comision_pct: f.comision_pct });
  }

  const nota = [
    "Protocolo con péptidos · Vitahub Pro",
    nombre ? `Paciente: ${recorte(nombre, 60)}` : null,
    `PÉPTIDOS (${detallePeptidos.reduce((a, d) => a + d.cantidad, 0)} u.):`,
    ...detallePeptidos.map((d) => `  ${d.cantidad}× ${fichas.get(d.slug).sku || ""} ${d.nombre}`.trimEnd()),
  ].filter(Boolean).join("\n");

  const input = {
    ...(email ? { email } : {}),
    tags: [ETIQUETA_PEPTIDOS],
    note: nota,
    // Shopify los pasa a note_attributes de la orden: de ahí los lee el webhook.
    customAttributes: Object.entries(attributes)
      .filter(([, v]) => v != null && v !== "")
      .map(([key, value]) => ({ key, value: String(value) })),
    lineItems,
  };

  const data = await gql(
    `mutation($input: DraftOrderInput!) {
       draftOrderCreate(input: $input) {
         draftOrder { id invoiceUrl totalPriceSet { shopMoney { amount } } }
         userErrors { field message }
       }
     }`,
    { input }
  );

  const { draftOrder, userErrors } = data.draftOrderCreate;
  if (userErrors?.length) throw new Error(userErrors.map((e) => e.message).join(" | "));
  if (!draftOrder?.invoiceUrl) throw new Error("Shopify no devolvió el enlace de pago");

  return {
    id: draftOrder.id,
    invoiceUrl: draftOrder.invoiceUrl,
    total: Number(draftOrder.totalPriceSet?.shopMoney?.amount ?? 0),
    peptidos: detallePeptidos,
  };
}
