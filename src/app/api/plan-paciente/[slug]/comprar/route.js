// POST /api/plan-paciente/<slug>/comprar   { items?: [{ variant_id, quantity, quitado? }] }
//
// "Comprar mi protocolo": guarda lo que hay en la página, genera el sharecart de este momento
// (o reusa el último sin pagar si nada cambió) y devuelve el link de pago de Shopify.
//   → { ok, checkoutUrl }

import { NextResponse } from "next/server";
import { comprarPlan } from "@/lib/protocoloPaciente";

export const runtime = "nodejs";

export async function POST(req, { params }) {
  const { slug } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    const r = await comprarPlan(slug, Array.isArray(body?.items) ? body.items : undefined);
    return NextResponse.json(
      r.ok ? { ok: true, checkoutUrl: r.checkoutUrl } : { ok: false, error: r.error },
      { status: r.status }
    );
  } catch (err) {
    console.error("[api plan-paciente comprar]", slug, err?.message);
    return NextResponse.json({ ok: false, error: "No se pudo preparar tu pedido" }, { status: 500 });
  }
}
