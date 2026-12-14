// /api/customer-app/logros — logros (insignias) del paciente
//   GET                       → { tomas, racha, mejorRacha, logros: [...] }
//   POST { slug, festejado }  → marca que ya vio la pantalla de festejo de ese logro
//
// La lista vive en Supabase (customer_app_logros), así que se amplía sin actualizar la app.
// Quién tiene cuál está en customer_app_logros_ganados y se otorga solo en cada toma
// (ver src/lib/customerLogros.js y /api/customer-app/intake).
import { NextResponse } from "next/server";
import { verifyAppCustomerToken, unauthorized } from "@/lib/customerAppAuth";
import { mxDate } from "@/lib/customerSupplements";
import { computeStreak } from "@/lib/tomasCliente";
import { logrosDe, marcarFestejado } from "@/lib/customerLogros";

export async function GET(req) {
  const payload = verifyAppCustomerToken(req);
  if (!payload) return unauthorized();

  try {
    const hoy = mxDate();
    const racha = await computeStreak(payload.userId, hoy);
    // logrosDe otorga de paso: si entró acá antes de marcar su primera toma con esta versión,
    // lo que ya tenía ganado por historial aparece en el momento.
    return NextResponse.json({ ok: true, ...(await logrosDe(payload.userId, { hoy, racha })) });
  } catch (err) {
    console.error("customer-app/logros GET error:", err);
    return NextResponse.json({ ok: false, error: "No se pudieron cargar tus logros" }, { status: 500 });
  }
}

export async function POST(req) {
  const payload = verifyAppCustomerToken(req);
  if (!payload) return unauthorized();

  try {
    const body = await req.json();
    const slug = typeof body.slug === "string" ? body.slug.trim() : "";
    if (!slug) return NextResponse.json({ ok: false, error: "Falta el logro" }, { status: 400 });
    if (body.festejado !== true) {
      return NextResponse.json({ ok: false, error: "Nada que guardar" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, festejado: await marcarFestejado(payload.userId, slug) });
  } catch (err) {
    console.error("customer-app/logros POST error:", err);
    return NextResponse.json({ ok: false, error: "No se pudo guardar" }, { status: 500 });
  }
}
