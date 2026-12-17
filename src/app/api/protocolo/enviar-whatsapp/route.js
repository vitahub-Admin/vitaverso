// POST /api/protocolo/enviar-whatsapp   { token }
//
// Manda por Vambe el protocolo de un sharecart del armador al WhatsApp del paciente, con una
// plantilla aprobada. El profesional solo dice qué carrito: el teléfono, el nombre y el link salen
// del servidor, así que esto no sirve para mandar mensajes ni links arbitrarios con nuestro número.
//
// Apagado por defecto: solo con VAMBE_ENVIO_PROTOCOLO=1 y VAMBE_TEMPLATE_PROTOCOLO=<nombre de la
// plantilla>. La plantilla lleva cuatro valores en `variables`, en este orden:
//   imagen del encabezado (foto del profesional) · {{1}} paciente · {{2}} profesional · slug del plan
// (el botón de la plantilla es https://cart.vitahub.mx/{{1}}). Requiere el plan del paciente.
//
//   → { ok, enviado: true, messageId? }          mensaje en cola en Vambe
//   → { ok: false, error, usarLinkManual: true }  el armador cae al link de wa.me de siempre

import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { idDeSesion } from "@/lib/sesionWeb";
import { crearPlanDesdeSharecart, urlDeProtocolo, datosDelProfesional, primerNombre } from "@/lib/protocoloPaciente";
import { enviarPlantillaWhatsApp, motivoLegible } from "@/app/services/vambeService";

export const runtime = "nodejs";

const MAX_ENVIOS_POR_CARRITO = 3; // evita repetir el mensaje al paciente por un doble clic o reintentos

const falla = (error, status, extra = {}) =>
  NextResponse.json({ ok: false, error, usarLinkManual: true, ...extra }, { status });

export async function POST(req) {
  const customerId = idDeSesion(req.cookies);
  if (!customerId) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });

  if (process.env.VAMBE_ENVIO_PROTOCOLO !== "1" || !process.env.VAMBE_TEMPLATE_PROTOCOLO) {
    return falla("El envío por Vambe no está activo", 503);
  }

  const body = await req.json().catch(() => null);
  const token = String(body?.token || "").trim();
  if (!token) return falla("Falta el token del carrito", 400);

  const { data: carrito } = await supabase
    .from("sharecarts")
    .select("token, owner_id, name, phone, items, extra")
    .eq("token", token)
    .maybeSingle();
  if (!carrito) return falla("No existe ese carrito", 404);

  const admins = (process.env.ADMIN_IDS?.split(",") || []).map((s) => s.trim());
  if (String(carrito.owner_id) !== String(customerId) && !admins.includes(String(customerId).trim())) {
    return falla("No autorizado", 403);
  }

  // Teléfono guardado como +521XXXXXXXXXX; Vambe pide el código de país con "+"
  const digitos = String(carrito.phone || "").replace(/\D/g, "");
  const diezDigitos = digitos.slice(-10);
  if (diezDigitos.length < 10) return falla("El carrito no tiene un teléfono válido", 400);
  const telefono = `+52${diezDigitos}`;

  const previos = Number(carrito.extra?.vambe_envios?.cuenta || 0);
  if (previos >= MAX_ENVIOS_POR_CARRITO) {
    return falla("Este protocolo ya se envió varias veces por WhatsApp", 429);
  }

  try {
    // La plantilla lleva un botón con la URL https://cart.vitahub.mx/{{1}}: necesita el plan del paciente
    const slug = await crearPlanDesdeSharecart(token);
    if (!slug) return falla("No se pudo armar el plan del paciente", 500);
    const link = urlDeProtocolo(slug);

    const pro = await datosDelProfesional(carrito.owner_id);
    // Sin nombre, el saludo queda "Hola ¿cómo estás?"
    const nombrePaciente = primerNombre(carrito.name || carrito.extra?.patient_info?.name) || "¿cómo estás?";
    // WhatsApp exige imagen en el encabezado: la foto del profesional (o la de su colección) o, si no hay, la V
    const imagen = /^https:\/\//.test(pro?.foto || "")
      ? pro.foto
      : "https://pro.vitahub.mx/V.png";

    // Orden que exige Vambe para esta plantilla: imagen del encabezado, {{1}}, {{2}}, variable del botón
    const r = await enviarPlantillaWhatsApp({
      phone: telefono,
      templateName: process.env.VAMBE_TEMPLATE_PROTOCOLO,
      variables: [imagen, nombrePaciente, pro?.nombre || "tu profesional", slug],
      contactName: carrito.name || undefined,
    });

    await supabase
      .from("sharecarts")
      .update({
        extra: {
          ...(carrito.extra || {}),
          vambe_envios: { cuenta: previos + 1, ultimo: new Date().toISOString(), messageId: r?.messageId || null },
        },
      })
      .eq("token", token);

    // Columnas de compartido (la primera vez); si la migración aún no existe, falla sin estorbar
    await supabase.from("sharecarts").update({ compartido_at: new Date().toISOString(), compartido_via: "vambe" }).eq("token", token).is("compartido_at", null);
    // Último envío por Vambe: arranca en "enviado"; el cron y el armador lo suben a entregado / leído / fallo
    await supabase.from("sharecarts").update({ vambe_estado: "enviado", vambe_entregado_at: null, vambe_leido_at: null, vambe_motivo: null }).eq("token", token);

    return NextResponse.json({ ok: true, enviado: true, messageId: r?.messageId || null, link });
  } catch (err) {
    console.error("[enviar-whatsapp]", err?.message);
    // `motivoTexto` va listo para mostrarse al profesional; `motivo` queda para diagnóstico
    const crudo = err?.vambe?.message || err?.vambe?.code || err?.message || "";
    const motivoTexto = motivoLegible(crudo);
    // Que quede constancia del rechazo (p. ej. el paciente pidió no recibir mensajes): si ya había un envío
    // bueno de este protocolo no se pisa; solo se marca cuando no hay estado o ya estaba en fallo.
    await supabase.from("sharecarts").update({ vambe_estado: "fallo", vambe_motivo: motivoTexto }).eq("token", token).or("vambe_estado.is.null,vambe_estado.eq.fallo");
    return falla("No se pudo enviar por Vambe", 502, {
      motivo: err?.vambe?.code || err?.vambe?.message || undefined,
      motivoTexto,
    });
  }
}
