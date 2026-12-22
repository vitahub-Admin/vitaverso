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
// el formulario, o un correo que Shopify rechazó por repetido. Después de 24 h se avisa una vez.
//
// Vercel Cron cada 5 min. Protegido con Authorization: Bearer CRON_SECRET.
// ?simular=1 → solo informa, no completa nada.
// ?minutos=N → cuánto tiene que haber esperado un intento para mirarlo (por defecto 2, para no
//              pisarse con el webhook ni con quien todavía está llenando el formulario).
import { NextResponse } from "next/server";
import { registrosPendientes, completarBuscandoEnShopify } from "@/lib/registroAfiliado";

export const runtime = "nodejs";
export const maxDuration = 300;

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

    for (const reg of pendientes) {
      if (simular) {
        esperando.push({ email: reg.email, paso: reg.paso, desde: reg.created_at });
        continue;
      }
      try {
        const r = await completarBuscandoEnShopify(reg.email);
        if (r.ok) completados.push(reg.email);
        else if (r.esperando) esperando.push({ email: reg.email, desde: reg.created_at, sinEtiqueta: !!r.sinEtiqueta });
        else errores.push({ email: reg.email, error: r.error });
      } catch (e) {
        errores.push({ email: reg.email, error: e.message });
      }
    }

    console.log(
      `registros-pendientes: ${pendientes.length} a revisar, ${completados.length} completados, ` +
      `${esperando.length} esperando a Shopify, ${errores.length} con error`
    );
    if (errores.length) console.error("registros-pendientes, errores:", JSON.stringify(errores));

    return NextResponse.json({ ok: true, simular, revisados: pendientes.length, completados, esperando, errores });
  } catch (err) {
    console.error("❌ registros-pendientes:", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
