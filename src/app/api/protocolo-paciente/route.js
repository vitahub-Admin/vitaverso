// POST /api/protocolo-paciente   { token }
// Crea (o devuelve) el link de la página del paciente para un carrito compartido:
//   → { ok, slug, url: "https://cart.vitahub.mx/<slug>" }
//
// Lo puede pedir el profesional dueño del carrito (por su sesión) o un admin.
// Idempotente: pedirlo dos veces devuelve el mismo link.

import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { idDeSesion } from "@/lib/sesionWeb";
import { crearPlanDesdeSharecart, urlDeProtocolo } from "@/lib/protocoloPaciente";

export const runtime = "nodejs";

export async function POST(req) {
  const customerId = idDeSesion(req.cookies);
  if (!customerId) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const token = String(body?.token || "").trim();
  if (!token) return NextResponse.json({ ok: false, error: "Falta el token del carrito" }, { status: 400 });

  const { data: carrito } = await supabase.from("sharecarts").select("owner_id").eq("token", token).maybeSingle();
  if (!carrito) return NextResponse.json({ ok: false, error: "No existe ese carrito" }, { status: 404 });

  const admins = (process.env.ADMIN_IDS?.split(",") || []).map((s) => s.trim());
  const esDueno = String(carrito.owner_id) === String(customerId);
  if (!esDueno && !admins.includes(String(customerId).trim())) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 403 });
  }

  try {
    const slug = await crearPlanDesdeSharecart(token);
    return NextResponse.json({ ok: true, slug, url: urlDeProtocolo(slug) });
  } catch (err) {
    console.error("[api protocolo-paciente]", err?.message);
    return NextResponse.json({ ok: false, error: "No se pudo crear el link" }, { status: 500 });
  }
}
