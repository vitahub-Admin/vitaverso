// POST /api/customer-app/vita/chat — chat con Vita, la guía de la app (ver src/lib/vitaChat.js)
//   body: { pregunta, historial?: [{ rol: "cliente"|"vita", texto }] }
//   → { ok, respuesta, acciones: [{ tipo, variantId? }], productos: [tarjetas del catálogo] }
import { NextResponse } from "next/server";
import { verifyAppCustomerToken, unauthorized } from "@/lib/customerAppAuth";
import { getAppUser } from "@/lib/customerSupplements";
import { responderVita, permitirMensaje, MAX_PREGUNTA } from "@/lib/vitaChat";

export async function POST(req) {
  const payload = verifyAppCustomerToken(req);
  if (!payload) return unauthorized();

  if (process.env.VITA_CHAT_APAGADO === "1") {
    return NextResponse.json({ ok: false, error: "Vita está descansando un rato. Vuelve a intentarlo más tarde." }, { status: 503 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const pregunta = String(body.pregunta ?? "").trim();
    if (!pregunta) {
      return NextResponse.json({ ok: false, error: "Escribe tu pregunta" }, { status: 400 });
    }
    if (pregunta.length > MAX_PREGUNTA) {
      return NextResponse.json({ ok: false, error: `Tu mensaje es muy largo (máximo ${MAX_PREGUNTA} caracteres)` }, { status: 400 });
    }

    const user = await getAppUser(payload.userId);
    if (!user) return unauthorized();

    if (!permitirMensaje(user.id)) {
      return NextResponse.json({
        ok: false,
        limite: true,
        error: "Por hoy ya platicamos mucho. Mañana seguimos; si necesitas algo urgente, escríbele a soporte.",
      }, { status: 429 });
    }

    const historial = Array.isArray(body.historial) ? body.historial : [];
    const { respuesta, acciones, productos } = await responderVita({ user, pregunta, historial });
    return NextResponse.json({ ok: true, respuesta, acciones, productos });
  } catch (err) {
    console.error("customer-app/vita/chat error:", err);
    return NextResponse.json({ ok: false, error: "Vita no pudo responder, inténtalo de nuevo" }, { status: 500 });
  }
}
