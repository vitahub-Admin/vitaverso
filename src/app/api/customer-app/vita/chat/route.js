// POST /api/customer-app/vita/chat — chat con Vita, la guía de la app (ver src/lib/vitaChat.js)
//   body: { pregunta, historial?: [{ rol: "cliente"|"vita", texto, foto? }], foto?: { tipo, base64 } }
//   → { ok, respuesta, acciones: [{ tipo, variantId? }], productos: [tarjetas del catálogo] }
import { NextResponse } from "next/server";
import { verifyAppCustomerToken, unauthorized } from "@/lib/customerAppAuth";
import { getAppUser } from "@/lib/customerSupplements";
import { responderVita, permitirMensaje, permitirFoto, tipoDeFoto, MAX_PREGUNTA, MAX_FOTO_BYTES, TIPOS_FOTO, PREGUNTA_FOTO } from "@/lib/vitaChat";

export async function POST(req) {
  const payload = verifyAppCustomerToken(req);
  if (!payload) return unauthorized();

  if (process.env.VITA_CHAT_APAGADO === "1") {
    return NextResponse.json({ ok: false, error: "Vita está descansando un rato. Vuelve a intentarlo más tarde." }, { status: 503 });
  }

  try {
    const body = await req.json().catch(() => ({}));

    // Foto opcional (base64, sin el prefijo data:)
    let foto = null;
    if (body.foto) {
      const base64 = String(body.foto.base64 ?? "").replace(/^data:[^,]*,/, "");
      const tipo = tipoDeFoto(base64, String(body.foto.tipo ?? "image/jpeg"));
      if (!TIPOS_FOTO.includes(tipo) || !base64 || !/^[A-Za-z0-9+/=\s]+$/.test(base64.slice(0, 200))) {
        return NextResponse.json({ ok: false, error: "No pude leer la foto, intenta con otra" }, { status: 400 });
      }
      if (base64.length * 0.75 > MAX_FOTO_BYTES) {
        return NextResponse.json({ ok: false, error: "La foto es muy pesada, intenta con otra" }, { status: 413 });
      }
      foto = { tipo, base64 };
    }

    const pregunta = String(body.pregunta ?? "").trim() || (foto ? PREGUNTA_FOTO : "");
    if (!pregunta) {
      return NextResponse.json({ ok: false, error: "Escribe tu pregunta" }, { status: 400 });
    }
    if (pregunta.length > MAX_PREGUNTA) {
      return NextResponse.json({ ok: false, error: `Tu mensaje es muy largo (máximo ${MAX_PREGUNTA} caracteres)` }, { status: 400 });
    }

    const user = await getAppUser(payload.userId);
    if (!user) return unauthorized();

    if (foto && !permitirFoto(user.id)) {
      return NextResponse.json({
        ok: false,
        limite: true,
        error: "Por hoy ya revisé muchas fotos. Mañana vemos más; mientras, puedes escribirme el nombre del producto.",
      }, { status: 429 });
    }

    if (!permitirMensaje(user.id)) {
      return NextResponse.json({
        ok: false,
        limite: true,
        error: "Por hoy ya platicamos mucho. Mañana seguimos; si necesitas algo urgente, escríbele a soporte.",
      }, { status: 429 });
    }

    const historial = Array.isArray(body.historial) ? body.historial : [];
    const { respuesta, acciones, productos } = await responderVita({ user, pregunta, historial, foto });
    return NextResponse.json({ ok: true, respuesta, acciones, productos });
  } catch (err) {
    console.error("customer-app/vita/chat error:", err);
    return NextResponse.json({ ok: false, error: "Vita no pudo responder, inténtalo de nuevo" }, { status: 500 });
  }
}
