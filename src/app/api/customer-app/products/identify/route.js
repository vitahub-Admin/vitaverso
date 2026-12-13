// POST /api/customer-app/products/identify — reconoce el suplemento de una foto y lo busca en
// el catálogo, para agregarlo a "Mis suplementos" (ver src/lib/identificarProducto.js)
//   body: { foto: { tipo, base64 } }
//   → { ok, esSuplemento, lectura, products: [formato de GET products, con exacto: true en el que coincide] }
// Comparte con el chat de Vita el tope diario de fotos por cliente.
import { NextResponse } from "next/server";
import { verifyAppCustomerToken, unauthorized } from "@/lib/customerAppAuth";
import { getAppUser } from "@/lib/customerSupplements";
import { permitirFoto, tipoDeFoto, MAX_FOTO_BYTES, TIPOS_FOTO } from "@/lib/vitaChat";
import { identificarProducto } from "@/lib/identificarProducto";

export async function POST(req) {
  const payload = verifyAppCustomerToken(req);
  if (!payload) return unauthorized();

  if (!process.env.ANTHROPIC_API_KEY || process.env.VITA_CHAT_APAGADO === "1") {
    return NextResponse.json({ ok: false, error: "Por ahora no puedo revisar fotos. Busca el producto por su nombre." }, { status: 503 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const base64 = String(body.foto?.base64 ?? "").replace(/^data:[^,]*,/, "");
    const tipo = tipoDeFoto(base64, String(body.foto?.tipo ?? "image/jpeg"));
    if (!TIPOS_FOTO.includes(tipo) || !base64 || !/^[A-Za-z0-9+/=\s]+$/.test(base64.slice(0, 200))) {
      return NextResponse.json({ ok: false, error: "No pude leer la foto, intenta con otra" }, { status: 400 });
    }
    if (base64.length * 0.75 > MAX_FOTO_BYTES) {
      return NextResponse.json({ ok: false, error: "La foto es muy pesada, intenta con otra" }, { status: 413 });
    }

    const user = await getAppUser(payload.userId);
    if (!user) return unauthorized();

    if (!permitirFoto(user.id)) {
      return NextResponse.json({
        ok: false,
        limite: true,
        error: "Por hoy ya revisé muchas fotos. Busca el producto por su nombre y mañana seguimos.",
      }, { status: 429 });
    }

    const r = await identificarProducto({ tipo, base64 });
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    console.error("customer-app/products/identify error:", err?.status ?? "", err?.message);
    return NextResponse.json({ ok: false, error: "No pude reconocer la foto, intenta de nuevo o búscalo por nombre" }, { status: 500 });
  }
}
