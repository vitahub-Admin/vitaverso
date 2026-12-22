// GET /api/crons/registros-pendientes
//
// La red de seguridad del alta de profesionales. Levanta los intentos que quedaron a medias:
// los datos ya están guardados en `registro_afiliados`, Shopify ya creó la cuenta, pero nadie
// terminó el alta (no hay webhook dado de alta, el aviso se perdió, o el webhook falló).
//
// Busca el cliente en Shopify por correo y, si existe con la etiqueta `especialista`, completa:
// metafield `referido`, colección con `especId` y fila en `affiliates`. Es seguro repetirlo:
// cada paso se saltea si ya está hecho.
//
// Los que todavía no tienen cuenta en Shopify quedan esperando: puede ser alguien que abandonó
// el formulario, o un correo que Shopify rechazó por ya ser cliente de la tienda (de 76 altas
// perdidas históricas, 39 fueron por eso). A las 24 h se deja de reintentar, se marca el intento
// como `abandonado` y se avisa una sola vez por correo con la lista.
//
// Vercel Cron cada 5 min. Protegido con Authorization: Bearer CRON_SECRET.
// ?simular=1 → solo informa, no completa nada.
// ?minutos=N → cuánto tiene que haber esperado un intento para mirarlo (por defecto 2, para no
//              pisarse con el webhook ni con quien todavía está llenando el formulario).
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { registrosPendientes, completarBuscandoEnShopify, abandonarRegistro } from "@/lib/registroAfiliado";

export const runtime = "nodejs";
export const maxDuration = 300;

const resend = new Resend(process.env.RESEND_API_KEY);

/** A las 24 h sin cuenta se deja de reintentar y se avisa una vez, con la lista. */
const HORAS_PARA_RENDIRSE = 24;
const MOTIVO = "Pasaron 24 h sin que Shopify tuviera la cuenta. Lo más probable: ese correo ya era cliente de la tienda y create_customer lo rechazó.";

async function avisarAbandonados(abandonados) {
  const para = (process.env.REGISTRO_ALERTA_EMAIL || process.env.BASELINKER_ALERTA_EMAIL || "").trim();
  if (!para) {
    console.error("registros-pendientes: hay abandonados pero no hay a quién avisarle (falta REGISTRO_ALERTA_EMAIL)");
    return;
  }
  try {
    await resend.emails.send({
      from: "Vitahub Pro <noreply@pro.vitahub.mx>",
      to: para.split(",").map((s) => s.trim()).filter(Boolean),
      subject: `${abandonados.length} profesional${abandonados.length === 1 ? "" : "es"} llenó el registro y se quedó sin cuenta`,
      html: `<p>Llenaron el formulario de <a href="https://vitahub.mx/pages/registro-afiliados">registro de profesionales</a> y pasaron 24 h sin que Shopify creara la cuenta. Casi siempre es porque ese correo <strong>ya era cliente de la tienda</strong>, así que Shopify rechazó el alta y la persona no se enteró de por qué.</p>
<p>Sus datos quedaron guardados: se los puede dar de alta a mano o escribirles.</p>
<ul>${abandonados.map((a) => `<li><strong>${a.email}</strong> — desde ${a.desde}</li>`).join("")}</ul>`,
      tags: [{ name: "flujo", value: "alerta_registro" }],
    });
  } catch (e) {
    console.error("registros-pendientes: no se pudo mandar el aviso:", e.message);
  }
}

export async function GET(req) {
  if (req.headers.get("Authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const params = new URL(req.url).searchParams;
    const simular = params.get("simular") === "1";
    const pedidos = Number.parseInt(params.get("minutos") ?? "", 10);
    const minutos = Number.isFinite(pedidos) && pedidos >= 0 ? pedidos : 2;
    const pendientes = await registrosPendientes({ minutos });

    const completados = [];
    const esperando = [];
    const errores = [];
    const abandonados = [];
    const vencio = (reg) => Date.now() - new Date(reg.created_at).getTime() > HORAS_PARA_RENDIRSE * 3600 * 1000;

    for (const reg of pendientes) {
      if (simular) {
        (vencio(reg) ? abandonados : esperando).push({ email: reg.email, paso: reg.paso, desde: reg.created_at });
        continue;
      }
      try {
        const r = await completarBuscandoEnShopify(reg.email);
        if (r.ok) completados.push(reg.email);
        else if (r.esperando) {
          // Sigue sin cuenta en Shopify. Si ya pasó un día, no tiene sentido seguir buscándolo cada
          // 5 minutos para siempre: se deja de reintentar y se avisa.
          if (vencio(reg)) {
            await abandonarRegistro(reg.id, MOTIVO);
            abandonados.push({ email: reg.email, desde: reg.created_at });
          } else {
            esperando.push({ email: reg.email, desde: reg.created_at, sinEtiqueta: !!r.sinEtiqueta });
          }
        } else errores.push({ email: reg.email, error: r.error });
      } catch (e) {
        errores.push({ email: reg.email, error: e.message });
      }
    }

    if (abandonados.length && !simular) await avisarAbandonados(abandonados);

    console.log(
      `registros-pendientes: ${pendientes.length} a revisar, ${completados.length} completados, ` +
      `${esperando.length} esperando a Shopify, ${abandonados.length} abandonados, ${errores.length} con error`
    );
    if (errores.length) console.error("registros-pendientes, errores:", JSON.stringify(errores));

    return NextResponse.json({ ok: true, simular, revisados: pendientes.length, completados, esperando, abandonados, errores });
  } catch (err) {
    console.error("❌ registros-pendientes:", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
