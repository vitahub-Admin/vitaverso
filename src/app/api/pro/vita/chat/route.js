// POST /api/pro/vita/chat — Vita para profesionales (ver src/lib/vitaPro.js).
// Body: { pregunta, historial?, pagina?, nombre?, saludar?, etiqueta? }  (saludar: primera respuesta del día, lo decide el cliente)
// Responde: { ok, respuesta, acciones: string[], items: [producto del catálogo] }
import { NextResponse } from "next/server";
import { resolveCustomerId } from "@/lib/customerAppAuth";
import { responderVitaPro, permitirMensaje, MAX_PREGUNTA } from "@/lib/vitaPro";
import { limpiarEtiqueta } from "@/lib/usoIA";

export const maxDuration = 60;

export async function POST(req) {
  if (process.env.VITA_PRO_APAGADO === "1") {
    return NextResponse.json({ ok: false, error: "Vita no está disponible por ahora." }, { status: 503 });
  }
  const customerId = await resolveCustomerId(req);
  if (!customerId) return NextResponse.json({ ok: false, error: "Sesión requerida" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const pregunta = String(body?.pregunta ?? "").trim().slice(0, MAX_PREGUNTA);
  if (!pregunta) return NextResponse.json({ ok: false, error: "Escribe algo para Vita" }, { status: 400 });

  if (!permitirMensaje(customerId)) {
    return NextResponse.json(
      { ok: false, error: "Hoy ya hablamos bastante. Mañana seguimos; si es urgente, escríbele a soporte." },
      { status: 429 }
    );
  }

  const r = await responderVitaPro({
    customerId,
    nombre: body?.nombre,
    pagina: body?.pagina,
    pregunta,
    saludar: body?.saludar === true,
    etiqueta: limpiarEtiqueta(body?.etiqueta),
    historial: Array.isArray(body?.historial) ? body.historial : [],
  });
  return NextResponse.json({ ok: true, ...r });
}
