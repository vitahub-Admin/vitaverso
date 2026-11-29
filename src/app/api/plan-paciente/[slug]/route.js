// PATCH /api/plan-paciente/<slug>   { items: [{ variant_id, quantity, quitado? }] }
//
// El paciente cambió algo en su página (quitó un producto, cambió frascos): se guarda en el plan.
// No hay sesión: el slug de 16 caracteres al azar es la llave, igual que la página.

import { NextResponse } from "next/server";
import { guardarItemsDePlan } from "@/lib/protocoloPaciente";

export const runtime = "nodejs";

export async function PATCH(req, { params }) {
  const { slug } = await params;
  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.items)) {
    return NextResponse.json({ ok: false, error: "Faltan los productos" }, { status: 400 });
  }
  try {
    const r = await guardarItemsDePlan(slug, body.items);
    return NextResponse.json(r.ok ? { ok: true } : { ok: false, error: r.error }, { status: r.status });
  } catch (err) {
    console.error("[api plan-paciente PATCH]", slug, err?.message);
    return NextResponse.json({ ok: false, error: "No se pudo guardar" }, { status: 500 });
  }
}
