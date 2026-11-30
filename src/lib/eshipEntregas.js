// Entregas de eShip → Shopify.
//
// eShip no le avisa a Shopify cuando entrega un paquete: el envío queda "Enviado" (FULFILLED)
// para siempre, y la app de clientes lo muestra "en camino" aunque ya llegó. BaseLinker
// tampoco sigue estas guías (tracking_status 0).
//
// Mientras no tengamos la API de eShip, se lee su página PÚBLICA de seguimiento
// (track.myeship.co/en/track/track?no=<guía>) y, si dice "Delivered", se crea en Shopify el
// evento DELIVERED con la fecha y hora de la entrega. Shopify pasa el envío a "Entregado" y la
// app lo muestra así (customer-app/orders lee displayStatus/deliveredAt del fulfillment).
//
// Si eShip cambia su página, la lectura deja de encontrar "Delivered" y no se marca nada:
// los pedidos quedan como antes, nunca mal marcados. Ver crons/eship-entregas.
import { shopifyAdmin } from "@/lib/customerSupplements";

// Envíos con más de esta antigüedad ya no se revisan (casi seguro entregados o perdidos)
const DIAS_ATRAS = 60;
// Pausa entre consultas a eShip (con muchas seguidas responde 429)
const PAUSA_MS = 1200;
// Estados de Shopify que todavía pueden pasar a entregado
const PENDIENTES = new Set(["FULFILLED", "CONFIRMED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "ATTEMPTED_DELIVERY", "LABEL_PRINTED", "LABEL_PURCHASED", "READY_FOR_PICKUP"]);
const MESES = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

const esEship = (t) => /myeship/i.test(t?.url ?? "") || /^JMX/i.test(t?.number ?? "");

/** Envíos de eShip sin entregar en Shopify: [{ fulfillmentId, pedido, guia, creado }] */
export async function enviosPendientes() {
  const desde = new Date(Date.now() - DIAS_ATRAS * 86400000).toISOString().slice(0, 10);
  const out = [];
  let after = null;
  do {
    const d = await shopifyAdmin(
      `query envios($q: String!, $a: String) {
        orders(first: 100, after: $a, query: $q, sortKey: CREATED_AT, reverse: true) {
          pageInfo { hasNextPage endCursor }
          nodes { name cancelledAt fulfillments(first: 5) { id displayStatus createdAt trackingInfo(first: 3) { number url } } }
        }
      }`,
      { q: `created_at:>=${desde} fulfillment_status:shipped`, a: after }
    );
    for (const o of d.orders.nodes) {
      if (o.cancelledAt) continue;
      for (const f of o.fulfillments ?? []) {
        if (!PENDIENTES.has(f.displayStatus)) continue;
        const t = (f.trackingInfo ?? []).find(esEship);
        if (!t?.number) continue;
        out.push({ fulfillmentId: f.id, pedido: o.name, guia: t.number.trim(), creado: f.createdAt });
      }
    }
    after = d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null;
  } while (after);
  return out;
}

/**
 * Lee la página pública de eShip. { entregado: boolean, fecha: ISO|null }, null si no se pudo
 * leer, o "limite" si eShip respondió 429 (demasiadas consultas).
 * La fecha sale del evento "Delivered" (ej. "Nov 17" + "06:13 pm", hora de México, sin año).
 */
export async function estadoEnEship(guia, creado) {
  const res = await fetch(`https://track.myeship.co/en/track/track?no=${encodeURIComponent(guia)}`, {
    headers: { "User-Agent": "Mozilla/5.0 (Vitahub seguimiento de envios)" },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 429) return "limite"; // nos frenaron: se corta la corrida y sigue en la próxima
  if (!res.ok) return null;
  const html = await res.text();
  if (!/In Transit|Delivered|Entregad|class="event/i.test(html)) return null; // no es la página esperada

  const entregado = />\s*Delivered on\s*</i.test(html) || /<b>\s*Delivered\s*<\/b>/i.test(html);
  if (!entregado) return { entregado: false, fecha: null };

  // Primer evento (el más reciente): <b>Nov 17</b><br> <font size="2">06:13 pm</font>
  const m = html.match(/class="event[^"]*"[\s\S]{0,300}?<b>\s*([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})\s*<\/b>[\s\S]{0,120}?(\d{1,2}):(\d{2})\s*(am|pm)/i);
  return { entregado: true, fecha: m ? fechaDeEvento(m, creado) : null };
}

function fechaDeEvento([, mes, dia, hh, mm, ampm], creado) {
  const mo = MESES[mes.toLowerCase()];
  if (mo == null) return null;
  let h = Number(hh) % 12;
  if (ampm.toLowerCase() === "pm") h += 12;
  // Sin año en la página: el del envío, o el siguiente si la fecha quedaría antes del envío
  const base = new Date(creado);
  for (const y of [base.getUTCFullYear(), base.getUTCFullYear() + 1]) {
    // Hora de México (UTC-6, sin horario de verano)
    const t = new Date(Date.UTC(y, mo, Number(dia), h + 6, Number(mm)));
    if (t.getTime() >= base.getTime() - 86400000 && t.getTime() <= Date.now() + 86400000) return t.toISOString();
  }
  return null;
}

/** Marca el envío como entregado en Shopify. */
async function marcarEntregado(fulfillmentId, fecha) {
  const d = await shopifyAdmin(
    `mutation entregado($e: FulfillmentEventInput!) {
      fulfillmentEventCreate(fulfillmentEvent: $e) { fulfillmentEvent { id status } userErrors { field message } }
    }`,
    { e: { fulfillmentId, status: "DELIVERED", happenedAt: fecha ?? new Date().toISOString(), message: "Entregado según el seguimiento de eShip" } }
  );
  const errs = d.fulfillmentEventCreate.userErrors;
  if (errs.length) throw new Error(errs.map((e) => e.message).join("; "));
}

/**
 * Revisa todos los envíos de eShip pendientes y marca los entregados.
 * @param {{ aplicar?: boolean, limite?: number }} opts aplicar=false solo informa
 */
export async function actualizarEntregasEship({ aplicar = true, limite = 120 } = {}) {
  // Los más nuevos primero (son los que el cliente está mirando). Si quedan más que el límite,
  // los entregados salen de la lista y la próxima corrida sigue con los que faltan.
  const pendientes = await enviosPendientes();
  const envios = pendientes.slice(0, limite);
  const r = { pendientes: pendientes.length, revisados: 0, entregados: [], enCamino: 0, sinLeer: 0, errores: [], frenado: false };
  // De a uno y con pausa: eShip responde 429 si se le piden muchas seguidas
  for (const e of envios) {
    r.revisados++;
    try {
      const est = await estadoEnEship(e.guia, e.creado);
      if (est === "limite") { r.frenado = true; r.revisados--; break; }
      if (!est) r.sinLeer++;
      else if (!est.entregado) r.enCamino++;
      else {
        if (aplicar) await marcarEntregado(e.fulfillmentId, est.fecha);
        r.entregados.push({ pedido: e.pedido, guia: e.guia, fecha: est.fecha });
      }
    } catch (err) {
      r.errores.push({ pedido: e.pedido, error: err.message });
    }
    await new Promise((s) => setTimeout(s, PAUSA_MS));
  }
  return r;
}
