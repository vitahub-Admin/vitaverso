// POST /api/webhooks/shopify-cliente  — webhook `customers/create` de Shopify
//
// Cierra el alta de profesionales. Cuando el formulario de la tienda crea la cuenta, Shopify avisa
// acá y el servidor hace el resto: el metafield `referido`, la colección con `especId` y la fila en
// `affiliates`. Antes esto dependía de que el navegador de la persona llegara a n8n; si no llegaba,
// quedaba una cuenta con la etiqueta y nada más.
//
// Es seguro que Shopify lo reintente: cada paso se saltea si ya está hecho y queda anotado en
// `registro_afiliados`. Por eso se contesta 500 cuando algo falla — Shopify reintenta dos días.
//
// Se ignora todo cliente sin la etiqueta `especialista`: los compradores normales no pasan por acá.
//
// Alta en Shopify: Configuración → Notificaciones → Webhooks → "Creación de cliente",
// formato JSON, URL https://pro.vitahub.mx/api/webhooks/shopify-cliente.
// Firma con la misma SHOPIFY_WEBHOOK_SECRET que el webhook de órdenes.
import crypto from "crypto";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { completarAltaDeTienda } from "@/lib/registroAfiliado";

export const runtime = "nodejs";
export const maxDuration = 60; // colección + metafields en Shopify tardan unos segundos

const resend = new Resend(process.env.RESEND_API_KEY);

const tieneEtiqueta = (tags) =>
  String(tags || "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .includes("especialista");

/** Alguien quedó con la etiqueta sin haber pasado por el formulario: hay que mirarlo a mano. */
async function avisarSinRegistro(cliente) {
  const para = (process.env.REGISTRO_ALERTA_EMAIL || process.env.BASELINKER_ALERTA_EMAIL || "").trim();
  if (!para) return;
  try {
    await resend.emails.send({
      from: "Vitahub Pro <noreply@pro.vitahub.mx>",
      to: para.split(",").map((s) => s.trim()).filter(Boolean),
      subject: "Una cuenta quedó marcada como especialista sin pasar por el alta",
      html: `<p>Shopify creó una cuenta con la etiqueta <strong>especialista</strong>, pero no hay ningún intento anotado en <code>registro_afiliados</code> para ese correo.</p>
<ul><li><strong>Correo:</strong> ${cliente.email || "(sin correo)"}</li><li><strong>Cliente:</strong> ${cliente.id}</li></ul>
<p>Puede ser una cuenta etiquetada a mano desde el admin. No tiene colección ni fila en <code>affiliates</code>: hay que completarla o quitarle la etiqueta.</p>`,
      tags: [{ name: "flujo", value: "alerta_registro" }],
    });
  } catch (e) {
    console.error("[webhook cliente] no se pudo mandar el aviso:", e.message);
  }
}

export async function POST(req) {
  const rawBody = await req.text();
  const hmac = req.headers.get("x-shopify-hmac-sha256");
  if (!hmac) return NextResponse.json({ error: "No HMAC header" }, { status: 401 });

  const digest = crypto
    .createHmac("sha256", process.env.SHOPIFY_WEBHOOK_SECRET)
    .update(rawBody, "utf8")
    .digest("base64");

  const esperado = Buffer.from(digest);
  const recibido = Buffer.from(hmac);
  if (esperado.length !== recibido.length || !crypto.timingSafeEqual(esperado, recibido)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  try {
    const cliente = JSON.parse(rawBody);

    if (!tieneEtiqueta(cliente.tags)) {
      return NextResponse.json({ success: true, ignorado: "sin la etiqueta especialista" }, { status: 200 });
    }

    const hecho = await completarAltaDeTienda(cliente.email, cliente.id);

    // Sin intento anotado no hay datos que completar: se avisa y se cierra en 200, porque
    // reintentar no va a cambiar nada (lo más probable es que la etiqueta se puso a mano).
    if (hecho.sinRegistro) {
      await avisarSinRegistro(cliente);
      return NextResponse.json({ success: true, ignorado: "sin intento anotado" }, { status: 200 });
    }

    if (!hecho.ok) {
      console.error("[webhook cliente] no se pudo completar el alta:", cliente.email, hecho.error);
      // 500 para que Shopify reintente: completar el alta es seguro de repetir.
      return NextResponse.json({ error: hecho.error }, { status: 500 });
    }

    return NextResponse.json(
      { success: true, clienteId: hecho.clienteId, yaEstaba: !!hecho.yaEstaba, hoja: hecho.hoja },
      { status: 200 }
    );
  } catch (err) {
    console.error("[webhook cliente] error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
