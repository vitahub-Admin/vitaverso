// Acuse de pago diferido para la app de clientes (Mi Vitahub).
//
// Mercado Pago y dLocal crean el pedido como "pendiente" y el pago se acredita después
// (OXXO, transferencia…): en Mercado Pago lo normal son 15–40 h. Cuando por fin pasa a
// pagado, el cliente recibe un push "¡Recibimos tu pago!" que abre Envíos y queda en su
// bandeja de notificaciones.
//
// Reglas (revisadas el 10-dic-2026 contra 1,602 pedidos de 90 días):
//   · solo pasarelas que pueden quedar pendientes: Mercado Pago Checkout Pro y dLocal
//     (tarjeta, PayPal, Mercado Crédito, Fintoc y Aplazo se acreditan al instante)
//   · y solo si se pagó 10 min o más después de crearse el pedido: antes de eso el
//     cliente sigue en la pantalla de confirmación y no hace falta avisarle
//   · una sola vez por pedido: Shopify manda orders/paid y orders/updated casi juntos;
//     el candado es el event_id único de la campaña ("pago-recibido:<orderId>")
//   · solo a quien tiene cuenta en la app (por su cliente de Shopify o, si no, su correo)

import { supabase } from "@/lib/customerSupplements";
import { enviarNotificaciones } from "@/lib/customerNotifications";

const PASARELAS_DIFERIDAS = ["checkout mercado pago", "dlocal go local payments"];
const MIN_DEMORA_MIN = 10;

export function esPagoDiferido(payload, ahora = Date.now()) {
  if (payload?.financial_status !== "paid" || payload?.cancelled_at) return false;
  const pasarelas = (payload.payment_gateway_names ?? []).map((g) => String(g).toLowerCase());
  if (!pasarelas.some((g) => PASARELAS_DIFERIDAS.includes(g))) return false;
  const creado = new Date(payload.created_at).getTime();
  if (!Number.isFinite(creado)) return false;
  return (ahora - creado) / 60000 >= MIN_DEMORA_MIN;
}

async function usuarioDeLaApp(payload) {
  const shopifyId = payload.customer?.id;
  if (shopifyId) {
    const { data } = await supabase
      .from("customer_app_users").select("id").eq("shopify_customer_id", shopifyId).limit(1).maybeSingle();
    if (data) return data.id;
  }
  const email = String(payload.email || payload.contact_email || payload.customer?.email || "").trim().toLowerCase();
  if (!email) return null;
  const { data } = await supabase.from("customer_app_users").select("id").eq("email", email).limit(1).maybeSingle();
  return data?.id ?? null;
}

/**
 * Llamar desde el webhook de Shopify con el pedido ya pagado. Nunca lanza.
 * @returns {{ enviado: boolean, motivo?: string }}
 */
export async function acusarPagoDiferido(payload) {
  try {
    if (!esPagoDiferido(payload)) return { enviado: false, motivo: "no aplica" };
    const userId = await usuarioDeLaApp(payload);
    if (!userId) return { enviado: false, motivo: "sin cuenta en la app" };

    const pedido = payload.name || `#${payload.order_number}`;
    const title = "¡Recibimos tu pago!";
    const body = `Tu pedido ${pedido} ya está confirmado y lo empezamos a preparar.`;

    // Candado: si el event_id ya existe, este pedido ya se avisó
    const { data: campana, error } = await supabase
      .from("customer_notification_campaigns")
      .insert({
        title, body, source: "webhook", evento: "pago-recibido",
        event_id: `pago-recibido:${payload.id}`, created_by: "shopify",
        audience: { tipo: "usuario", usuario: userId }, recipients: 1,
      })
      .select("id")
      .single();
    if (error) {
      if (error.code === "23505") return { enviado: false, motivo: "ya avisado" };
      throw new Error(error.message);
    }

    const r = await enviarNotificaciones(
      [{ userId, title, body, data: { type: "order", evento: "pago-recibido", orderId: String(payload.id), pedido } }],
      { campaignId: campana.id }
    );
    await supabase
      .from("customer_notification_campaigns")
      .update({ recipients: r.destinatarios, sent_count: r.enviados, no_token_count: r.sin_token, failed_count: r.fallidos })
      .eq("id", campana.id);
    return { enviado: r.enviados > 0, motivo: r.enviados ? undefined : "sin push (quedó en su bandeja)" };
  } catch (err) {
    console.error("[acusePago]", payload?.name, err.message);
    return { enviado: false, motivo: err.message };
  }
}
