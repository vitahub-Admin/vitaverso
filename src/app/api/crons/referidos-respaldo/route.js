// GET /api/crons/referidos-respaldo
//
// Red de seguridad de la perpetuidad de referidos (reemplaza el flujo "PERPETUIDAD DE REFERIDOS"
// de n8n). La atribución normal la hace el webhook de Shopify; este cron repasa las órdenes
// pagadas que cambiaron en las últimas horas por si un aviso se perdió:
//   · orden con specialist_ref válido → la paciente queda con ese referido (metafield
//     custom.referido) si no tenía, o si la orden lo trae explícito (traspaso);
//   · orden sin ref ("0000" o vacío) y paciente con referido → se escribe ese referido en la
//     orden (specialist_ref + corregido "vitahubpro cron") y en la fila de `orders`.
// Es idempotente. No toca órdenes canceladas, de consultorio ni de citas.
//
// Vercel Cron cada 6 h. Authorization: Bearer CRON_SECRET.
// ?simular=1 → solo informa. ?horas=N → ventana hacia atrás (por defecto 8).
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { interpretarOrdenShopify } from "@/lib/cobroShopify";

export const runtime = "nodejs";
export const maxDuration = 300;

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const BASE = () => `https://${process.env.SHOPIFY_STORE}/admin/api/2024-01`;
const H = () => ({ "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN, "Content-Type": "application/json" });

const attr = (o, n) => o.note_attributes?.find((a) => a.name === n)?.value || "";
const valido = (v) => !!v && String(v).trim() !== "" && String(v).trim() !== "0000";

async function ordenesRecientes(desdeISO) {
  const out = [];
  let url = `${BASE()}/orders.json?status=any&financial_status=paid&limit=250&updated_at_min=${encodeURIComponent(desdeISO)}`;
  for (let i = 0; i < 10 && url; i++) {
    const r = await fetch(url, { headers: H() });
    if (!r.ok) throw new Error(`Shopify orders ${r.status}`);
    out.push(...((await r.json()).orders || []));
    const link = r.headers.get("link") || "";
    url = (link.match(/<([^>]+)>;\s*rel="next"/) || [])[1] || null;
  }
  return out;
}

async function referidoDe(customerId) {
  const r = await fetch(`${BASE()}/customers/${customerId}/metafields.json`, { headers: H() });
  const meta = ((await r.json()).metafields || []).find((m) => m.namespace === "custom" && m.key === "referido");
  return { id: meta?.id || null, valor: meta?.value || "" };
}

async function escribirReferido(customerId, meta, valor) {
  const body = meta.id
    ? { metafield: { id: meta.id, value: String(valor), type: "single_line_text_field" } }
    : { metafield: { namespace: "custom", key: "referido", value: String(valor), type: "single_line_text_field" } };
  const url = meta.id ? `${BASE()}/metafields/${meta.id}.json` : `${BASE()}/customers/${customerId}/metafields.json`;
  const r = await fetch(url, { method: meta.id ? "PUT" : "POST", headers: H(), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`metafield ${r.status}`);
}

export async function GET(req) {
  if (req.headers.get("Authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const params = new URL(req.url).searchParams;
  const simular = params.get("simular") === "1";
  const horas = Math.min(72, Math.max(1, Number(params.get("horas")) || 8));
  const desde = new Date(Date.now() - horas * 3600 * 1000).toISOString();

  const res = { ok: true, simular, revisadas: 0, referidosFijados: [], ordenesCorregidas: [], sinReferido: 0, errores: [] };
  try {
    const ordenes = await ordenesRecientes(desde);
    const cache = new Map();
    for (const o of ordenes) {
      try {
        if (o.cancelled_at || !o.customer?.id) continue;
        if (interpretarOrdenShopify(o).esCobro) continue;
        res.revisadas++;
        const cid = o.customer.id;
        if (!cache.has(cid)) cache.set(cid, await referidoDe(cid));
        const meta = cache.get(cid);
        const ref = attr(o, "specialist_ref");
        // Una orden vieja que se actualizó (envío, etc.) no debe pisar un referido más nuevo.
        const propio = !!attr(o, "corregido") || !!attr(o, "actualizado_por_cron") || new Date(o.created_at).toISOString() < desde;

        if (valido(ref)) {
          // Traspaso solo si la orden lo trae explícito; una corrección nuestra solo completa.
          if (!meta.valor || (!propio && meta.valor !== String(ref))) {
            res.referidosFijados.push({ orden: o.name, cliente: cid, referido: String(ref) });
            if (!simular) { await escribirReferido(cid, meta, ref); meta.valor = String(ref); }
          }
        } else if (valido(meta.valor)) {
          res.ordenesCorregidas.push({ orden: o.name, cliente: cid, referido: meta.valor });
          if (!simular) {
            const atributos = [
              ...(o.note_attributes || []).filter((a) => a.name !== "specialist_ref" && a.name !== "corregido"),
              { name: "specialist_ref", value: meta.valor },
              { name: "corregido", value: "vitahubpro cron" },
            ];
            const r = await fetch(`${BASE()}/orders/${o.id}.json`, { method: "PUT", headers: H(), body: JSON.stringify({ order: { id: o.id, note_attributes: atributos } }) });
            if (!r.ok) throw new Error(`order ${r.status}`);
            await supabase.from("orders").update({ specialist_ref: meta.valor, corrected_ref: meta.valor, status: "corrected" }).eq("order_id", o.id);
          }
        } else {
          res.sinReferido++;
        }
      } catch (e) {
        res.errores.push({ orden: o.name, error: e.message });
      }
    }
    console.log(`referidos-respaldo: ${res.revisadas} revisadas, ${res.referidosFijados.length} referidos fijados, ${res.ordenesCorregidas.length} órdenes corregidas, ${res.errores.length} errores`);
    return NextResponse.json(res);
  } catch (e) {
    console.error("❌ referidos-respaldo:", e);
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
