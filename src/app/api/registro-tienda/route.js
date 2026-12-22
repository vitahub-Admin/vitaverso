// POST /api/registro-tienda  { ...formulario }
//
// El primer paso del alta de profesionales desde la tienda (vitahub.mx/pages/registro-afiliados).
// El formulario manda acá los datos y ESPERA la respuesta: solo si sale 200 se envía a Shopify,
// que es quien crea la cuenta con contraseña. Si acá falla, la persona ve el error y reintenta;
// antes se creaba igual una cuenta con la etiqueta `especialista` y sin datos.
//
// Lo que sigue (metafield, colección y fila en `affiliates`) lo hace el webhook
// /api/webhooks/shopify-cliente cuando Shopify avisa que creó la cuenta.
//
// Pública a propósito: la usa quien todavía no tiene cuenta. Se protege con la validación del
// formulario, el límite por IP, el chequeo de duplicados y el campo trampa para bots.
// Todo el trabajo vive en src/lib/registroAfiliado.js.
import { NextResponse } from "next/server";
import { registroAbierto, anotarIntentoDeTienda } from "@/lib/registroAfiliado";

export const runtime = "nodejs";
export const maxDuration = 30; // validar + Supabase + la hoja de Google

const CORS = {
  "Access-Control-Allow-Origin": "https://vitahub.mx",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req) {
  if (!registroAbierto()) {
    return NextResponse.json(
      { ok: false, error: "El registro está en pausa por unos minutos. Intenta más tarde." },
      { status: 503, headers: CORS }
    );
  }

  try {
    const body = await req.json();
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
    const r = await anotarIntentoDeTienda(body, ip);
    return NextResponse.json(r.json, { status: r.status, headers: CORS });
  } catch (err) {
    console.error("[registro tienda] error:", err);
    return NextResponse.json(
      { ok: false, error: "No pudimos guardar tus datos. Intenta de nuevo en un momento." },
      { status: 500, headers: CORS }
    );
  }
}
