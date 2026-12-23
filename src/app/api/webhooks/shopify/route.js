import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendPushToAffiliate } from "@/lib/affiliateNotifications";
import { marcarCuponUsado } from "@/lib/storeCredit";
import { marcarDescuentoUsado, PREFIJOS_CLIENTE } from "@/lib/descuentosClientes";
import { otorgarCashback, anularCashback } from "@/lib/cashback";
import { acusarPagoDiferido } from "@/lib/acusePago";
import { interpretarOrdenShopify } from "@/lib/cobroShopify";
import { confirmarVenta, revertirVenta } from "@/lib/ventaConsultorio";
import { cancelarOrdenEnBaseLinker } from "@/lib/baselinker";
import { registrarCompraEnPlan } from "@/lib/planCompras";
import { createCalendarEvent } from "@/lib/bookingCalendar";
import { BOOKING_TZ, toOffsetISO, formatoCita } from "@/lib/bookingTz";
import { Resend } from "resend";
import { peptidosParaCobro, descontarStock } from "@/lib/peptidos";
import { armarProtocolo } from "@/lib/protocoloDatos";
import { buildPrescriptionEmail } from "@/lib/protocoloCorreo";
import { enviarGuiaDePedido } from "@/lib/protocoloGeneral";
import { viaVitaPulse, armarEvento, enviarEvento, proEnviaCorreos } from "@/lib/correosVitaPulse";

export const runtime = "nodejs";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

const resend = new Resend(process.env.RESEND_API_KEY);

async function sendProtocolEmail(payload, shareCartToken) {
  try {
    const customerEmail = payload.customer?.email || payload.email;
    if (!customerEmail) return;

    // Datos del sharecart (nombre del paciente + owner + origen + productos del protocolo)
    const { data: cartData } = await supabase
      .from("sharecarts")
      .select("owner_id, name, extra, items")
      .eq("token", shareCartToken)
      .maybeSingle();

    if (!cartData) return;

    // Solo enviar para prescripciones generadas desde Protocolos Clínicos
    if (cartData.extra?.origen !== 'protocolo') return;

    // Nombre del especialista desde affiliates
    const { data: affiliateData } = await supabase
      .from("affiliates")
      .select("first_name, last_name, email")
      .eq("shopify_customer_id", Number(cartData.owner_id))
      .maybeSingle();

    // El correo y el PDF dicen lo mismo: ambos salen del protocolo que armó el profesional.
    // Si el carrito no trajera productos, se usan los de la orden.
    const lineasOrden = (payload.line_items || []).map(i => ({ variant_id: i.variant_id, quantity: i.quantity }));
    const titulos = Object.fromEntries((payload.line_items || []).map(i => [i.variant_id, i.title || ""]));
    const lineItems = await armarProtocolo({
      items:    cartData.items?.length ? cartData.items : lineasOrden,
      dosisMap: cartData.extra?.dosis_map || {},
      titulos,
    });
    if (!lineItems.length) return;

    const patientName =
      cartData.name ||
      [payload.customer?.first_name, payload.customer?.last_name].filter(Boolean).join(" ") ||
      "Paciente";

    const affiliateName =
      [affiliateData?.first_name, affiliateData?.last_name].filter(Boolean).join(" ") ||
      "Tu especialista en Vitahub";

    const date = new Date(payload.created_at).toLocaleDateString("es-MX", {
      year: "numeric", month: "long", day: "numeric",
    });

    const pro_envia = proEnviaCorreos();
    if (!pro_envia) {
      // Corte (CORREOS_PROTOCOLO_DESDE_PRO=0): el correo lo manda VitaPulse leyendo la base.
      // Aquí solo se sigue guardando la orden en el protocolo, abajo.
    } else if (viaVitaPulse("protocolo")) {
      // Sale por VitaPulse, sin respaldo por Resend. Si falla, se libera la orden para que un
      // reenvío de Shopify lo vuelva a intentar; el evento_id evita que se duplique.
      const r = await enviarEvento(armarEvento({
        tipo: "protocolo",
        ref: payload.id,
        asunto: "Tu protocolo de suplementación — Vitahub Pro",
        nombre: patientName,
        email: customerEmail,
        emailApp: customerEmail,
        especialista: [affiliateData?.first_name, affiliateData?.last_name].filter(Boolean).join(" ") || null,
        especialistaRol: "autor",
        ordenNumero: payload.order_number,
        fechaIso: payload.created_at,
        pdfUrl: `https://pro.vitahub.mx/api/protocolo-pdf?token=${shareCartToken}`,
        lineItems,
      }));
      if (!r.ok) {
        console.error(`[webhook] protocolo no enviado a VitaPulse (orden #${payload.order_number}): ${r.motivo}`);
        if (r.reintentar) {
          await supabase.from("orders").update({ protocol_email_sent_at: null }).eq("order_id", payload.id);
        }
        return;
      }
    } else {
      const html = buildPrescriptionEmail({
        affiliateName,
        patientName,
        orderNumber: payload.order_number,
        date,
        lineItems,
        shareCartToken,
      });

      await resend.emails.send({
        from: "Vitahub Pro <noreply@pro.vitahub.mx>",
        to: customerEmail,
        subject: "Tu protocolo de suplementación — Vitahub Pro",
        html,
        tags: [{ name: "flujo", value: "protocolo" }],
      });
    }

    // El PDF se descarga después: guarda la orden y su fecha para mostrarlas igual que el correo
    try {
      const { data: fresco } = await supabase.from("sharecarts").select("extra").eq("token", shareCartToken).maybeSingle();
      await supabase.from("sharecarts")
        .update({ extra: { ...(fresco?.extra || cartData.extra || {}), order_number: payload.order_number, order_date: payload.created_at } })
        .eq("token", shareCartToken);
    } catch (e) {
      console.error("[webhook] no se pudo guardar la orden en el protocolo:", e?.message);
    }

    if (pro_envia) console.log(`[webhook] Prescripción enviada → ${customerEmail} (orden #${payload.order_number})`);
  } catch (err) {
    console.error("[webhook] sendProtocolEmail error:", err?.message);
  }
}

/**
 * Falló la creación del evento de Calendar (y con él el enlace de Meet) de una cita pagada.
 * Avisa por correo a quien opera (REGISTRO_ALERTA_EMAIL o BASELINKER_ALERTA_EMAIL) y por push
 * al profesional, para que alguien le mande el enlace al paciente.
 */
async function avisarFallaCalendar(appointment, affiliate, err) {
  const detalle = err?.message || String(err);
  console.error(`[booking] falló Calendar · cita ${appointment.id} · ${appointment.client_email} · ${detalle}`);

  const cuando = formatoCita(appointment.starts_at);
  const para = (process.env.REGISTRO_ALERTA_EMAIL || process.env.BASELINKER_ALERTA_EMAIL || "").trim();
  if (para) {
    try {
      await resend.emails.send({
        from: "Vitahub Pro <noreply@pro.vitahub.mx>",
        to: para.split(",").map((s) => s.trim()).filter(Boolean),
        subject: "Una cita pagada quedó sin enlace de Meet",
        html: `<p>Se pagó una cita pero <strong>no se pudo crear el evento en Google Calendar</strong>, así que no tiene enlace de videollamada.</p>
<ul>
<li><strong>Profesional:</strong> ${affiliate?.display_name || "—"}</li>
<li><strong>Paciente:</strong> ${appointment.client_name} · ${appointment.client_email}${appointment.client_phone ? " · " + appointment.client_phone : ""}</li>
<li><strong>Cuándo:</strong> ${cuando.fecha}, ${cuando.hora} hs (hora de Ciudad de México)</li>
<li><strong>Cita:</strong> ${appointment.id}</li>
<li><strong>Error:</strong> ${detalle}</li>
</ul>
<p>La cita sigue confirmada. Puede que el profesional haya revocado el acceso a su Calendar (que lo vuelva a conectar en Mis Citas). Para reintentar el evento y el correo: <code>POST /api/admin/booking/reprocess</code> con <code>{ "appointment_id": "${appointment.id}" }</code>.</p>`,
        tags: [{ name: "flujo", value: "alerta_booking_calendar" }],
      });
    } catch (e) {
      console.error("[booking] no se pudo mandar el aviso de Calendar:", e.message);
    }
  }

  if (affiliate?.shopify_customer_id) {
    try {
      await sendPushToAffiliate(
        affiliate.shopify_customer_id,
        "Falta el enlace de tu videollamada",
        `No pudimos crear el enlace de Meet para la cita de ${appointment.client_name} (${cuando.fecha}, ${cuando.hora} hs). Compártelo tú con el paciente o vuelve a conectar tu Google Calendar.`,
        { type: "booking_calendar_error", appointmentId: appointment.id }
      );
    } catch (e) {
      console.error("[booking] no se pudo avisar al profesional:", e.message);
    }
  }
}

async function handleBookingPayment(payload) {
  const getAttr = (name) =>
    payload.note_attributes?.find((a) => a.name === name)?.value || null;

  const appointmentId = getAttr("booking_appointment_id");
  if (!appointmentId) return false;

  const { data: appointment } = await supabase
    .from("booking_appointments")
    .select(`
      *,
      booking_affiliates (shopify_customer_id, display_name, google_calendar_token, google_calendar_id),
      booking_services (name, duration_minutes, price, currency)
    `)
    .eq("id", appointmentId)
    .maybeSingle();

  if (!appointment) return false;

  // Rebote de nuestra propia corrección (abajo): la cita ya se procesó, no repetir
  // evento de Calendar ni avisos.
  if (getAttr("corregido") && getAttr("specialist_ref")) return true;

  // La orden de una cita no lleva comisión de producto, pero queda marcada con el
  // profesional que atendió (specialist_ref), igual que el resto de las órdenes.
  const refCita = appointment.booking_affiliates?.shopify_customer_id;
  if (refCita && !getAttr("specialist_ref")) {
    const atributos = [
      ...(payload.note_attributes || []).filter((x) => x.name !== "specialist_ref" && x.name !== "corregido"),
      { name: "specialist_ref", value: String(refCita) },
      { name: "corregido", value: "vitahubpro automat" },
    ];
    try {
      const r = await fetch(`https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/orders/${payload.id}.json`, {
        method: "PUT",
        headers: { "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN, "Content-Type": "application/json" },
        body: JSON.stringify({ order: { id: payload.id, note_attributes: atributos } }),
      });
      if (!r.ok) console.error("[booking] no se pudo marcar el specialist_ref:", await r.text());
    } catch (e) {
      console.error("[booking] no se pudo marcar el specialist_ref:", e.message);
    }
  }

  // Confirmar la cita
  await supabase
    .from("booking_appointments")
    .update({
      status: "confirmed",
      shopify_order_id: String(payload.id),
      shopify_order_number: String(payload.order_number),
    })
    .eq("id", appointmentId);

  // Registrar ganancia en el wallet del afiliado (idempotente)
  const affiliate = appointment.booking_affiliates;
  let gananciaCita = 0;
  if (affiliate) {
    const { data: existingEarning } = await supabase
      .from("point_transactions_live")
      .select("id")
      .eq("reference_id", String(appointmentId))
      .eq("reference_type", "booking_appointment")
      .maybeSingle();

    if (!existingEarning) {
      const servicePrice = Number(appointment.booking_services?.price || 0);
      const { data: commissionSetting } = await supabase
        .from("platform_settings")
        .select("value")
        .eq("key", "booking_commission_rate")
        .maybeSingle();
      const commissionRate = Number(commissionSetting?.value ?? 0.10);
      const earning = Number((servicePrice * (1 - commissionRate)).toFixed(2));

      if (earning > 0) {
        const { error: errGanancia } = await supabase.from("point_transactions_live").insert([{
          customer_id: Number(affiliate.shopify_customer_id),
          points: earning,
          direction: "IN",
          category: "booking",
          status: "confirmed",
          reference_id: String(appointmentId),
          reference_type: "booking_appointment",
          description: `Cita: ${appointment.booking_services?.name} — ${appointment.client_name}`,
          actor_type: "system",
          metadata: {
            appointment_id: appointmentId,
            service_name: appointment.booking_services?.name,
            client_email: appointment.client_email,
            shopify_order_id: String(payload.id),
            gross_amount: servicePrice,
            commission_rate: commissionRate,
          },
        }]);
        if (errGanancia) {
          console.error(`[booking] no se pudo acreditar la cita ${appointmentId}:`, errGanancia.message);
        } else {
          gananciaCita = earning;
        }
      }
    }
  }

  // Crear evento en Google Calendar del afiliado (primero, para tener el meet_link)
  let meetLink = null;
  let calendarError = false;
  if (affiliate?.google_calendar_token) {
    try {
      const event = await createCalendarEvent(
        affiliate.google_calendar_token,
        affiliate.google_calendar_id,
        {
          summary: `${appointment.booking_services.name} — ${appointment.client_name}`,
          description: appointment.client_notes || "",
          start: { dateTime: toOffsetISO(appointment.starts_at), timeZone: BOOKING_TZ },
          end: { dateTime: toOffsetISO(appointment.ends_at), timeZone: BOOKING_TZ },
          attendees: [{ email: appointment.client_email }],
        },
        async (newTokens) => {
          await supabase
            .from("booking_affiliates")
            .update({ google_calendar_token: newTokens })
            .eq("shopify_customer_id", Number(affiliate.shopify_customer_id));
        }
      );
      meetLink = event.conferenceData?.entryPoints?.find((e) => e.entryPointType === "video")?.uri || null;
      await supabase
        .from("booking_appointments")
        .update({
          google_calendar_event_id: event.id,
          meet_link: meetLink,
        })
        .eq("id", appointmentId);
    } catch (err) {
      // No se bloquea la cita (ya está pagada y confirmada), pero ya no pasa en silencio:
      // sin evento no hay enlace de Meet y alguien tiene que mandarlo a mano.
      calendarError = true;
      await avisarFallaCalendar(appointment, affiliate, err);
    }
  }

  // Aviso en la app Pro: solo la primera vez que se confirma (el webhook puede repetirse)
  if (affiliate?.shopify_customer_id && appointment.status !== "confirmed") {
    try {
      const cuando = formatoCita(appointment.starts_at);
      const paciente = (appointment.client_name || "Tu paciente").trim();
      const servicio = (appointment.booking_services?.name || "una cita").trim();
      const titulo = gananciaCita > 0 ? "¡Te reservaron una cita! 📅" : "Nueva cita agendada";
      const cuerpo = gananciaCita > 0
        ? `Ganaste $${gananciaCita.toFixed(2)} MXN: ${paciente} reservó ${servicio} para el ${cuando.fecha} a las ${cuando.hora}.`
        : `${paciente} reservó ${servicio} para el ${cuando.fecha} a las ${cuando.hora}.`;
      await sendPushToAffiliate(
        affiliate.shopify_customer_id,
        titulo,
        cuerpo,
        { type: "booking_new", appointmentId, amount: gananciaCita || undefined }
      );
    } catch (e) {
      console.error("[booking] no se pudo avisar la cita nueva:", e.message);
    }
  }

  // Notificar a n8n para emails de confirmación (cliente + afiliado)
  if (process.env.N8N_BOOKING_CONFIRMED_WEBHOOK) {
    const { data: affiliateAccount } = await supabase
      .from("affiliates")
      .select("email, phone")
      .eq("shopify_customer_id", Number(affiliate?.shopify_customer_id))
      .maybeSingle();

    try {
      await fetch(process.env.N8N_BOOKING_CONFIRMED_WEBHOOK, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointment_id: appointmentId,
          client_name: appointment.client_name,
          client_email: appointment.client_email,
          client_phone: appointment.client_phone || null,
          service_name: appointment.booking_services?.name,
          duration_minutes: appointment.booking_services?.duration_minutes,
          starts_at: appointment.starts_at,
          ends_at: appointment.ends_at,
          // Hora ya convertida al huso de las citas, para que el correo no tenga que convertir nada
          timezone: BOOKING_TZ,
          fecha_local: formatoCita(appointment.starts_at).fecha,
          hora_local: formatoCita(appointment.starts_at).hora,
          hora_fin_local: formatoCita(appointment.ends_at).hora,
          affiliate_name: affiliate?.display_name || null,
          affiliate_email: affiliateAccount?.email || null,
          affiliate_phone: affiliateAccount?.phone || null,
          meet_link: meetLink,
          // Para que el correo explique por qué no hay enlace de Meet
          calendar_conectado: !!affiliate?.google_calendar_token,
          calendar_error: calendarError,
          shopify_order_id: String(payload.id),
        }),
      });
    } catch (err) {
      console.error("❌ n8n booking webhook failed:", err.message);
    }
  }

  return true;
}

/**
 * Dueño del carrito compartido del que salió la orden.
 * Prueba primero el atributo share_cart y después el token en la URL de entrada
 * (?shared-cart-id=), que es lo único que queda cuando el tema no manda atributos.
 * Un token sin dueño no corta la búsqueda: se sigue con el siguiente.
 */
async function resolveCartOwner(shareCart, landingSite) {
  const candidatos = [];
  if (shareCart) candidatos.push({ token: shareCart, via: "share_cart" });

  if (landingSite) {
    try {
      const ls = new URL(landingSite, "https://vitahub.mx");
      const token = ls.searchParams.get("shared-cart-id") || ls.searchParams.get("ml-shared-cart-id");
      if (token && token !== shareCart) candidatos.push({ token, via: "landing_site" });
    } catch (_) { /* URL inválida, ignorar */ }
  }

  for (const c of candidatos) {
    const { data } = await supabase
      .from("sharecarts")
      .select("owner_id")
      .eq("token", c.token)
      .maybeSingle();
    if (data?.owner_id) return { ownerId: String(data.owner_id), ...c };
  }
  return null;
}

const getCollectionHandle = (landingSite) => {
  if (!landingSite) return null;
  const match = landingSite.match(/^\/collections\/([^/?]+)/);
  return match ? match[1] : null;
};

async function getEspecIdFromCollectionHandle(handle) {
  const query = `
    query($handle: String!) {
      collectionByHandle(handle: $handle) {
        metafield(namespace: "custom", key: "especId") { value }
      }
    }`;
  const res = await fetch(`https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/graphql.json`, {
    method: "POST",
    headers: {
      "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables: { handle } }),
  }).then(r => r.json()).catch(() => null);

  return res?.data?.collectionByHandle?.metafield?.value || null;
}

/**
 * Correo al profesional cuando le entra una ganancia por una venta (reemplaza al flujo de n8n
 * "Vendiste un carrito"). Va por Resend; nunca frena el webhook. Se llama solo después de
 * insertar la ganancia, que es idempotente, así que no se repite por orden.
 */
async function avisarVentaPorCorreo({ specialistId, payload, orderNumber, breakdown, totalCommission, isRecompra }) {
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const { data: aff } = await supabase
    .from("affiliates")
    .select("email, first_name, status, deleted_at")
    .eq("shopify_customer_id", specialistId)
    .maybeSingle();
  if (!aff?.email || aff.status !== "active" || aff.deleted_at) return;

  const cliente = [payload.customer?.first_name, payload.customer?.last_name].filter(Boolean).join(" ").trim() || "Tu paciente";
  const porVariante = new Map((breakdown || []).map((b) => [String(b.variant_id), b]));
  const filas = (payload.line_items || []).map((i) => {
    const b = porVariante.get(String(i.variant_id));
    const gan = b ? Number(b.commission_line || 0) : 0;
    return `<tr>
      <td style="padding:8px;border-bottom:1px solid #eee">${esc(i.title || i.name)}</td>
      <td style="padding:8px;border-bottom:1px solid #eee;text-align:center">${esc(i.quantity)}</td>
      <td style="padding:8px;border-bottom:1px solid #eee;text-align:right">${gan.toFixed(2)}</td></tr>`;
  }).join("");

  const titulo = isRecompra ? "¡Tu paciente hizo una recompra!" : "¡Vendiste en Vitahub!";
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="font-family:Arial,sans-serif;line-height:1.6;color:#333;max-width:600px;margin:0 auto;padding:20px">
  <h2 style="color:#0D2133">${titulo} 🎊</h2>
  <p>Hola${aff.first_name ? ` ${esc(aff.first_name)}` : ""}, <strong>${esc(cliente)}</strong> acaba de concretar la compra <strong>#${esc(orderNumber)}</strong>${isRecompra ? " (recompra)" : " con tus recomendaciones o desde tu tienda"}.</p>
  <table style="width:100%;border-collapse:collapse;margin:15px 0">
    <thead><tr>
      <th style="text-align:left;padding:8px;border-bottom:1px solid #ddd">Producto</th>
      <th style="text-align:center;padding:8px;border-bottom:1px solid #ddd">Cantidad</th>
      <th style="text-align:right;padding:8px;border-bottom:1px solid #ddd">Tu ganancia</th></tr></thead>
    <tbody>${filas}</tbody>
  </table>
  <div style="background:#E6F4F8;padding:15px;border-radius:6px;margin:20px 0;font-weight:bold;font-size:18px">💰 Ganaste ${Number(totalCommission).toFixed(2)} MXN</div>
  <p>Ya la puedes ver en tu cuenta de Vitahub Pro.</p>
  <p style="text-align:center"><a href="https://pro.vitahub.mx/ganancias" style="display:inline-block;background:#0D2133;color:#fff;text-decoration:none;padding:12px 25px;border-radius:6px;font-weight:bold">Ir a Vitahub Pro</a></p>
  <p style="text-align:center;font-size:12px;color:#777">© ${new Date().getFullYear()} Vitahub</p>
</body></html>`;

  await resend.emails.send({
    from: "Vitahub Pro <noreply@pro.vitahub.mx>",
    to: aff.email,
    subject: isRecompra ? `¡Ganaste ${Number(totalCommission).toFixed(2)} con una recompra!` : `¡Vendiste en Vitahub! Ganaste ${Number(totalCommission).toFixed(2)}`,
    html,
    tags: [{ name: "flujo", value: "venta_afiliado" }],
  });
}

export async function POST(req) {
  try {
    const rawBody = await req.text();
    const hmac = req.headers.get("x-shopify-hmac-sha256");

    if (!hmac) {
      return NextResponse.json({ error: "No HMAC header" }, { status: 401 });
    }

    const digest = crypto
      .createHmac("sha256", process.env.SHOPIFY_WEBHOOK_SECRET)
      .update(rawBody, "utf8")
      .digest("base64");

    if (digest !== hmac) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);

    // Cobros de consultorio: Shopify solo cobró. Esta orden no es una compra de
    // tienda — no se atribuye a ningún especialista, no entra a la tabla de
    // órdenes y no genera comisión por línea (la línea es libre, sin variante).
    // Se cierra nuestra venta y se termina acá, en cualquier tema del webhook
    // (orders/create, orders/paid, orders/updated…) y esté pagada o no.
    const cobro = interpretarOrdenShopify(payload);
    if (cobro.esCobro) {
      // Cancelación o reembolso total: Shopify solo cobró, así que no deshace
      // nuestro stock de consignación ni la comisión. Eso lo hace revertirVenta.
      if (cobro.cancelada && cobro.ventaId) {
        const r = await revertirVenta(supabase, cobro.ventaId, {
          motivo: payload.financial_status === "refunded" ? "Reembolsada en Shopify" : "Cancelada en Shopify",
        });
        if (!r.ok) {
          console.error("[webhook vitahub-pro] no se pudo revertir la venta:", cobro.ventaId, r.error);
          // 500: Shopify reintenta. Es seguro repetir, revertirVenta es idempotente.
          return NextResponse.json({ error: r.error }, { status: 500 });
        }

        // BaseLinker importa la orden pero no sigue su cancelación: sin esto el
        // operario la sigue viendo como pedido por preparar. Se intenta también
        // cuando la venta ya estaba revertida: si en el primer aviso BaseLinker
        // todavía no la había importado, el siguiente aviso lo reintenta. Si falla
        // no se hace fallar al webhook; ya se deshizo lo nuestro y el aviso a
        // BaseLinker es el único que se perdería.
        let enBaseLinker = null;
        try {
          enBaseLinker = await cancelarOrdenEnBaseLinker(payload.order_number, payload.financial_status === "refunded" ? "Reembolsada en Shopify" : "Cancelada en Shopify");
          if (!enBaseLinker.ok) console.warn("[webhook vitahub-pro] BaseLinker:", enBaseLinker.motivo, "orden", payload.order_number);
        } catch (e) {
          enBaseLinker = { ok: false, error: e.message };
          console.error("[webhook vitahub-pro] no se pudo cancelar en BaseLinker:", payload.order_number, e.message);
        }

        return NextResponse.json({ success: true, type: "vitahub-pro", accion: r.yaRevertida ? "ya-revertida" : r.estadoFinal, baselinker: enBaseLinker }, { status: 200 });
      }
      if (cobro.parcial) console.warn("[webhook vitahub-pro] reembolso parcial, no se revierte solo:", cobro.ventaId);

      if (cobro.pagado && cobro.ventaId) {
        const r = await confirmarVenta(supabase, cobro.ventaId, {
          payment_id:    `shopify_${cobro.orderId}`,
          proveedor:     "shopify",
          pagoYaCobrado: true,
          // El envío que cotizó y cobró el checkout de Shopify (no lo conocemos antes de pagar)
          envioCobrado: payload.shipping_lines?.[0]
            ? { titulo: payload.shipping_lines[0].title, precio: Number(payload.shipping_lines[0].price) }
            : null,
          paciente: {
            email:  String(payload.email || payload.customer?.email || "").trim().toLowerCase() || null,
            nombre: [payload.customer?.first_name, payload.customer?.last_name].filter(Boolean).join(" ").trim()
                    || payload.shipping_address?.name || payload.billing_address?.name || null,
          },
        });
        if (!r.ok) console.error("[webhook vitahub-pro] no se pudo cerrar la venta:", cobro.ventaId, r.error);

        // El correo del protocolo (prescripción con la dosis de cada producto) sale igual
        // que en una compra normal. Esta orden se atiende aparte, así que se arma el
        // pedido con lo que se vendió —también lo entregado en el consultorio, que en
        // Shopify es una línea libre sin producto— y se manda una sola vez.
        if (r.ok && r.recienCerrada && !r.esLiquidacion && r.order?.sharecart_token) {
          const pedidoParaCorreo = {
            ...payload,
            line_items: (r.order.items || [])
              .filter(i => Number(i.quantity) > 0)
              .map(i => ({ product_id: i.product_id, variant_id: i.variant_id, title: i.title, quantity: i.quantity })),
          };
          sendProtocolEmail(pedidoParaCorreo, r.order.sharecart_token).catch(() => {});
        }
      }
      return NextResponse.json({ success: true, type: "vitahub-pro" }, { status: 200 });
    }

    // Cancelada o reembolsada entera: se apaga el cashback que generó, si no se usó
    if (payload.cancelled_at || ["refunded", "voided"].includes(payload.financial_status)) {
      await anularCashback(payload);
    }

    if (payload.financial_status !== "paid") {
      return NextResponse.json({ message: "Not paid" }, { status: 200 });
    }


    // Si es una orden de booking, la procesamos aparte y terminamos
    const isBooking = await handleBookingPayment(payload);
    if (isBooking) {
      return NextResponse.json({ success: true, type: "booking" }, { status: 200 });
    }

    // Pago que llegó después (OXXO, transferencia… vía Mercado Pago o dLocal): acuse en la
    // app de clientes. Una vez por pedido; nunca frena el resto del webhook.
    await acusarPagoDiferido(payload);

    // Cashback de la promo activa (Buen Fin): cupón BF- para su próximo pedido. Sin promo
    // prendida no hace nada; nunca frena el resto del webhook.
    await otorgarCashback(payload);

    const orderId = payload.id;
    const orderNumber = payload.order_number;
    const customer = payload.customer || {};

    const getAttr = (name) =>
      payload.note_attributes?.find((a) => a.name === name)?.value || "";

    let specialistRef = getAttr("specialist_ref") || "0000";
    const shareCart = getAttr("share_cart") || null;

    const lineItems = (payload.line_items || []).map((item) => ({
      product_id: item.product_id || null,
      title: item.title || null,
      sku: item.sku || null,
      variant_title: item.variant_title || null,
      quantity: item.quantity,
      price: Number(item.price),
    }));

    const discountTitle = payload.discount_codes?.[0]?.code || null;

    // ── Resolución de specialist_ref ─────────────────────────────
    // 1. sref explícito en la orden → gana (y traspasa la paciente)
    // 2. comprador especialista → autocompra
    // 3. carrito compartido (atributo o URL de entrada) → su dueño (y traspasa)
    // 4. metafield referido de la paciente → recompra
    // 4c. mismos productos que un carrito reciente → su dueño (sin traspaso)
    // 5. colección del especialista en la URL de entrada
    let correctedRef = null;
    let status = "ok";
    let isRecompra = false; // true cuando el cliente vuelve solo (sin sref) por metafield referido

    if (!specialistRef || specialistRef === "0000") {
      const customerId = customer.id;

      // Fetch customer tags + metafields en paralelo
      const [custRes, metaRes] = await Promise.all([
        fetch(`https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/customers/${customerId}.json?fields=id,tags`, {
          headers: { "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN },
        }).then(r => r.json()).catch(() => ({})),
        fetch(`https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/customers/${customerId}/metafields.json`, {
          headers: { "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN },
        }).then(r => r.json()).catch(() => ({ metafields: [] })),
      ]);

      const custTags      = custRes.customer?.tags || "";
      const metafields    = metaRes.metafields || [];
      const referidoMeta  = metafields.find(m => m.key === "referido");
      const referidoValue = referidoMeta?.value || "";
      const isEspecialista = custTags.split(",").map(t => t.trim().toLowerCase()).includes("especialista");

      const setReferido = (value) => {
        const body = referidoMeta
          ? JSON.stringify({ metafield: { id: referidoMeta.id, value: String(value), type: "single_line_text_field" } })
          : JSON.stringify({ metafield: { namespace: "custom", key: "referido", value: String(value), type: "single_line_text_field" } });
        const url = referidoMeta
          ? `https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/metafields/${referidoMeta.id}.json`
          : `https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/customers/${customerId}/metafields.json`;
        fetch(url, { method: referidoMeta ? "PUT" : "POST", headers: { "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN, "Content-Type": "application/json" }, body })
          .catch(e => console.error("setReferido error:", e.message));
      };

      // Dueño del carrito compartido, si la orden viene de uno
      const cartOwner = await resolveCartOwner(shareCart, payload.landing_site);

      // Paso 2: Customer es especialista → self-referral
      if (isEspecialista) {
        correctedRef = String(customerId);
        status = "corrected";
        if (!referidoValue) setReferido(customerId);

      // Paso 3: Carrito compartido → la venta es de quien lo armó.
      // Va antes que el referido: el carrito prueba qué profesional atendió
      // esta compra, el referido solo dice quién trajo a la paciente la primera
      // vez. Y la paciente pasa a ser de ese profesional para sus recompras.
      } else if (cartOwner) {
        correctedRef = cartOwner.ownerId;
        status = "corrected";
        if (referidoValue !== cartOwner.ownerId) setReferido(cartOwner.ownerId);
        if (cartOwner.via === "landing_site") {
          console.log(`[webhook] shareCart recuperado desde landing_site: ${cartOwner.token}`);
        }

      // Paso 4: Customer tiene metafield referido → recompra (cliente vuelve sin sref ni carrito)
      } else if (referidoValue) {
        correctedRef = referidoValue;
        status = "corrected";
        isRecompra = true;
      }

      // Paso 4c: Match por productos — busca sharecarts con exactamente los mismos variant_ids.
      //
      // Es el paso más frágil de la cadena porque infiere el origen sin token, así que
      // se aplica solo cuando la huella identifica de verdad:
      //   · 3+ productos — la huella de un carrito de un solo producto colisiona con
      //     cualquier orden de ese producto suelto (atribuía ventas a carritos de prueba),
      //     y con dos tampoco alcanza: unos pocos productos concentran la mayoría de
      //     las ventas, así que las parejas más comunes se repiten entre clientes
      //   · un único especialista entre los carritos que matchean — si son varios, la
      //     combinación no distingue a nadie y se prefiere no atribuir
      //   · ventana corta: un carrito viejo no debería capturar ventas de meses después
      const MATCH_MIN_PRODUCTS = 3;
      const MATCH_WINDOW_DAYS  = 14;

      if (!correctedRef) {
        const orderVariantIds = (payload.line_items || [])
          .map(i => Number(i.variant_id))
          .filter(Boolean)
          .sort((a, b) => a - b);

        if (orderVariantIds.length >= MATCH_MIN_PRODUCTS) {
          const since = new Date(Date.now() - MATCH_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
          const { data: recentCarts } = await supabase
            .from("sharecarts")
            .select("token, owner_id, items, extra")
            .gte("created_at", since)
            .not("owner_id", "is", null)
            .limit(2000); // Supabase corta a 1000 por default → explicitamos más

          const matches = (recentCarts || []).filter(cart => {
            const cartVariants = (cart.items || [])
              .map(i => Number(i.variant_id ?? i.id))
              .filter(Boolean)
              .sort((a, b) => a - b);
            return (
              cartVariants.length === orderVariantIds.length &&
              cartVariants.every((v, i) => v === orderVariantIds[i])
            );
          });

          const owners = new Set(matches.map(c => String(c.owner_id)));

          if (owners.size === 1) {
            correctedRef = String(matches[0].owner_id);
            status = "corrected";
            if (!referidoValue) setReferido(matches[0].owner_id);
            console.log(`[webhook] shareCart recuperado por match de productos: ${matches[0].token}`);
          } else if (owners.size > 1) {
            console.log(`[webhook] match de productos ambiguo: ${matches.length} carritos de ${owners.size} especialistas → sin atribuir`);
          }
        }
      }

      // Paso 5: landing_site → collection → metafield custom.especId
      if (!correctedRef) {
        const collectionHandle = getCollectionHandle(payload.landing_site);
        if (collectionHandle) {
          const especId = await getEspecIdFromCollectionHandle(collectionHandle);
          if (especId) {
            correctedRef = especId;
            status = "corrected";
          }
        }
      }

      status = correctedRef ? "corrected" : "suspect";
    } else {
      // Paso 1: Ya tiene ref válido → la paciente pasa a ser de ese profesional
      // (traspaso). Excepción: si el ref lo escribimos nosotros al corregir la
      // orden (atributo "corregido"), esto es el rebote de orders/updated y el
      // ref pudo salir de una inferencia débil; ahí solo se completa si falta.
      const refPropio = Boolean(getAttr("corregido"));

      if (customer.id) {
        fetch(`https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/customers/${customer.id}/metafields.json`, {
          headers: { "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN },
        })
          .then(r => r.json())
          .then(({ metafields = [] }) => {
            const referidoMeta  = metafields.find(m => m.key === "referido");
            const traspaso = !refPropio && referidoMeta?.value && referidoMeta.value !== specialistRef;
            if (!referidoMeta?.value || traspaso) {
              const url  = referidoMeta
                ? `https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/metafields/${referidoMeta.id}.json`
                : `https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/customers/${customer.id}/metafields.json`;
              const body = referidoMeta
                ? JSON.stringify({ metafield: { id: referidoMeta.id, value: specialistRef, type: "single_line_text_field" } })
                : JSON.stringify({ metafield: { namespace: "custom", key: "referido", value: specialistRef, type: "single_line_text_field" } });
              fetch(url, { method: referidoMeta ? "PUT" : "POST", headers: { "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN, "Content-Type": "application/json" }, body })
                .catch(e => console.error("backfill referido error:", e.message));
            }
          })
          .catch(e => console.error("backfill referido fetch error:", e.message));
      }
    }

    // Guardar orden (upsert por si llega orders/updated)
    const { error: orderError } = await supabase
      .from("orders")
      .upsert(
        {
          order_id: orderId,
          order_name: payload.name,
          customer_id: customer.id || null,
          customer_name:
            [customer.first_name, customer.last_name]
              .filter(Boolean)
              .join(" ") || null,
          customer_email: customer.email || null,
          customer_phone: customer.phone || null,
          share_cart: shareCart,
          // specialist_ref queda siempre con el profesional que cobra: si la orden
          // llegó sin ref y la resolvimos, se guarda ya el ID resuelto, sin esperar
          // a que Shopify reenvíe la orden. corrected_ref deja el rastro de que
          // hubo corrección (el valor que traía la orden era "0000").
          specialist_ref: correctedRef || specialistRef,
          corrected_ref: correctedRef,
          status,
          financial_status: payload.financial_status,
          fulfillment_status: payload.fulfillment_status || null,
          line_items: lineItems,
          discount_title: discountTitle,
          total: Number(payload.total_price),
          total_discounts: Number(payload.total_discounts),
          shopify_created_at: payload.created_at,
          shopify_updated_at: payload.updated_at,
        },
        { onConflict: "order_id" }
      );

    if (orderError) console.error("Order upsert error:", orderError);

    // Si el sharecart nació de un plan del paciente (pro.vitahub.mx/cart/<slug>), la compra se
    // anota en el historial del plan. Idempotente por orden; nunca frena el resto del webhook.
    if (shareCart) {
      registrarCompraEnPlan({
        shareCart,
        orderId,
        orderName: payload.name,
        fecha: payload.created_at,
        items: (payload.line_items || []).map((i) => ({
          variant_id: i.variant_id || null, title: i.title || null, quantity: i.quantity, price: Number(i.price),
        })),
        total: payload.total_price,
      }).catch((e) => console.error("registrarCompraEnPlan:", e.message));
    }

    // Cupones de crédito gastados en esta orden. Se marcan acá para que el
    // afiliado deje de verlos en su lista sin tener que preguntarle a Shopify
    // por cada código cada vez que abre la app.
    for (const d of payload.discount_codes || []) {
      const code = String(d?.code || "").toUpperCase();
      // VR- / BF-: descuento de recompra o cashback de un cliente (Mi Vitahub)
      if (PREFIJOS_CLIENTE.some((p) => code.startsWith(p))) {
        marcarDescuentoUsado(code, {
          orderName: payload.name,
          usedAt:    payload.created_at,
        }).catch(e => console.error("marcarDescuentoUsado:", e.message));
        continue;
      }
      if (!d?.code?.startsWith("VH-")) continue;
      marcarCuponUsado(supabase, d.code, {
        orderName: payload.name,
        usedAt:    payload.created_at,
      }).catch(e => console.error("marcarCuponUsado:", e.message));
    }

    // Si fue corregida automáticamente → actualizar note_attributes en Shopify
    if (status === "corrected" && correctedRef) {
      const mergedAttributes = [
        ...(payload.note_attributes || []).filter(
          a => a.name !== "specialist_ref" && a.name !== "corregido"
        ),
        { name: "specialist_ref", value: correctedRef },
        { name: "corregido",      value: "vitahubpro automat" },
      ];

      fetch(`https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/orders/${orderId}.json`, {
        method: "PUT",
        headers: {
          "X-Shopify-Access-Token": process.env.SHOPIFY_ACCESS_TOKEN,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ order: { id: orderId, note_attributes: mergedAttributes } }),
      })
        .then(r => { if (!r.ok) r.text().then(t => console.error("Shopify order update error:", t)) })
        .catch(e => console.error("Shopify order update error:", e.message));
    }

    // Marcar como convertido en base_datos_exports si la orden tiene sharecart
    if (shareCart) {
      supabase
        .from('sharecarts')
        .select('phone')
        .eq('token', shareCart)
        .maybeSingle()
        .then(({ data: cartData }) => {
          const cartPhone = (cartData?.phone ?? '').replace(/\D/g, '');
          if (!cartPhone) return;
          supabase
            .from('base_datos_exports')
            .update({ deleted_at: new Date().toISOString() })
            .eq('phone', cartPhone)
            .is('deleted_at', null)
            .then(({ error }) => {
              if (error) console.error('base_datos_exports update error:', error);
            });
        });
    }

    // Enviar prescripción por email (idempotencia atómica)
    // UPDATE solo aplica cuando protocol_email_sent_at IS NULL → solo el primer handler que llega lo reclama.
    // Si Shopify reintenta el webhook (o llegan dos simultáneos), el segundo UPDATE no devuelve fila → skip.
    if (shareCart) {
      supabase
        .from('orders')
        .update({ protocol_email_sent_at: new Date().toISOString() })
        .eq('order_id', orderId)
        .is('protocol_email_sent_at', null)
        .select('order_id')
        .maybeSingle()
        .then(({ data: claimed }) => {
          if (claimed) sendProtocolEmail(payload, shareCart).catch(() => {});
        });
    }

    // Compra normal (sin protocolo de un profesional): guía de uso con la porción de cada producto.
    // Apagado por defecto: solo con PROTOCOLO_A_TODOS=1. Mismo candado de una sola vez por orden.
    // El referido, si hay, solo se lee para nombrarlo como contacto; no se escribe nada en la
    // orden ni en la atribución. Se omite la autocompra de un profesional (su referido es él mismo).
    if (!shareCart && process.env.PROTOCOLO_A_TODOS === "1" && proEnviaCorreos()) {
      const refGuia = correctedRef || (specialistRef !== "0000" ? specialistRef : null);
      const esAutocompra = refGuia && String(refGuia) === String(customer.id);
      if (!esAutocompra) {
        supabase
          .from('orders')
          .update({ protocol_email_sent_at: new Date().toISOString() })
          .eq('order_id', orderId)
          .is('protocol_email_sent_at', null)
          .select('order_id')
          .maybeSingle()
          .then(({ data: claimed }) => {
            if (!claimed) return;
            return enviarGuiaDePedido({ payload, especialistaId: refGuia })
              .then(async r => {
                if (r.ok) return;
                console.log(`[webhook] guía de pedido no enviada (orden #${orderNumber}): ${r.motivo}`);
                // Si fue VitaPulse el que no respondió, se libera la orden para que un reenvío la reintente
                if (r.reintentar) {
                  await supabase.from('orders').update({ protocol_email_sent_at: null }).eq('order_id', orderId);
                }
              });
          })
          .catch(e => console.error("[webhook] guía de pedido error:", e?.message));
      }
    }

    // Determinar especialista efectivo para comisiones
    const effectiveSpecialist =
      correctedRef || (specialistRef !== "0000" ? specialistRef : null);

    if (!effectiveSpecialist) {
      return NextResponse.json(
        { message: "No valid specialist, order saved", status },
        { status: 200 }
      );
    }

    const specialistId = Number(effectiveSpecialist);

    // Idempotencia — busca tanto en string como en número por si hubo
    // discrepancia de tipo en inserciones anteriores (migración o cambio de schema).
    const { data: existingTxRows } = await supabase
      .from("point_transactions")
      .select("id")
      .in("reference_id", [String(orderId), String(Number(orderId))])
      .eq("reference_type", "shopify_order")
      .eq("category", "earning")
      .limit(1);

    if (existingTxRows?.length > 0) {
      console.log(`[webhook] Orden #${orderNumber} (${orderId}) ya procesada — skip.`);
      return NextResponse.json({ message: "Already processed" }, { status: 200 });
    }

    // Péptidos: van como línea libre del borrador, sin variante, así que no están en
    // `product_variant_commissions`. Se reconocen por el atributo oculto `_peptido` (el slug) que
    // les pone protocoloBorrador.js, y su porcentaje sale de la tabla `peptidos`.
    const slugDePeptido = (item) =>
      item.properties?.find((p) => p.name === "_peptido")?.value || null;
    const peptidosDeLaOrden = (payload.line_items || []).map(slugDePeptido).filter(Boolean);
    const fichasPeptidos = peptidosDeLaOrden.length
      ? await peptidosParaCobro(peptidosDeLaOrden).catch((e) => {
          console.error("[webhook] péptidos:", e.message);
          return new Map();
        })
      : new Map();

    // Calcular comisiones
    let totalCommission = 0;
    const breakdown = [];

    for (const item of payload.line_items) {
      const variantId = item.variant_id;
      const quantity = Number(item.quantity);
      const price = Number(item.price);

      const discount =
        item.discount_allocations?.reduce(
          (sum, d) => sum + Number(d.amount),
          0
        ) || 0;

      const subtotal = price * quantity - discount;

      const slugPep = slugDePeptido(item);
      let commissionPercent;
      if (slugPep) {
        commissionPercent = fichasPeptidos.get(slugPep)?.comision_pct ?? 0;
      } else {
        const { data: commissionData } = await supabase
          .from("product_variant_commissions")
          .select("commission_percent")
          .eq("variant_id", variantId)
          .eq("active", true)
          .maybeSingle();
        commissionPercent = commissionData?.commission_percent || 0;
      }

      const commissionLine = subtotal * (Number(commissionPercent) / 100);

      totalCommission += commissionLine;
      breakdown.push({
        variant_id: variantId,
        ...(slugPep ? { peptido: slugPep } : {}),
        quantity,
        price,
        subtotal,
        commission_percent: commissionPercent,
        commission_line: commissionLine,
      });
    }

    // El inventario de los péptidos no lo lleva Shopify ni BaseLinker: lo llevamos nosotros.
    // Va después del control de idempotencia, así que una orden reprocesada no descuenta dos veces.
    if (peptidosDeLaOrden.length) {
      const porSlug = new Map();
      for (const item of payload.line_items) {
        const s = slugDePeptido(item);
        if (s) porSlug.set(s, (porSlug.get(s) || 0) + Number(item.quantity || 0));
      }
      const bajas = await descontarStock([...porSlug].map(([slug, cantidad]) => ({ slug, cantidad })));
      console.log(`[webhook] péptidos vendidos en #${orderNumber}:`, bajas);
    }

    totalCommission = Number(totalCommission.toFixed(2));

    if (totalCommission <= 0) {
      return NextResponse.json(
        { message: "No commission", status },
        { status: 200 }
      );
    }

    const { error: txError } = await supabase
      .from("point_transactions")
      .insert([
        {
          customer_id: specialistId,
          points: totalCommission,
          direction: "IN",
          category: "earning",
          status: "confirmed",
          reference_id: String(orderId),
          reference_type: "shopify_order",
          description: `Ganancia por orden #${orderNumber}`,
          actor_type: "system",
          metadata: {
            order_number: orderNumber,
            shopify_order_id: orderId,
            corrected: !!correctedRef,
            breakdown,
          },
        },
      ]);

    if (txError) throw txError;

    const customerFirstName = [customer.first_name, customer.last_name]
      .filter(Boolean).join(' ') || 'tu contacto';

    const pushTitle = isRecompra
      ? '¡Nueva ganancia por recompra! 🔄'
      : '¡Vendiste! 🛒';

    const pushBody = isRecompra
      ? `Ganaste $${totalCommission.toFixed(2)} MXN porque ${customerFirstName} hizo una recompra de suplementos.`
      : `Ganaste $${totalCommission.toFixed(2)} MXN por la orden #${orderNumber}.`;

    sendPushToAffiliate(
      specialistId,
      pushTitle,
      pushBody,
      { type: isRecompra ? 'recompra_commission' : 'new_commission', orderId, orderNumber, amount: totalCommission }
    ).catch(() => {});

    // Con await: en serverless, un envío suelto puede cortarse al responder.
    await avisarVentaPorCorreo({ specialistId, payload, orderNumber, breakdown, totalCommission, isRecompra })
      .catch((e) => console.error("[webhook] correo de venta:", e?.message));

    await supabase.rpc("increment_affiliate_orders", {
      p_shopify_id: specialistId,
    });

    return NextResponse.json({ success: true, status }, { status: 200 });
  } catch (err) {
    console.error("Webhook error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
