// Consulta a Vambe en qué quedó el WhatsApp de un protocolo y lo guarda en el carrito:
// en `extra.vambe_envios` (siempre) y en las columnas vambe_* (si ya existen en la tabla).
// Lo usan la ruta que consulta el armador y el cron que lo mantiene al día.
import { supabase } from "@/lib/supabase";
import { estadoMensajeWhatsApp, motivoLegible } from "@/app/services/vambeService";

// Estados de Vambe → los que ve el profesional
const ESTADOS = { accepted: "pendiente", queued: "pendiente", sent: "enviado", delivered: "entregado", read: "leido", failed: "fallo" };

// carrito: { token, extra }. Devuelve { estado, motivo, final, cambio } o null si Vambe aún no lo conoce.
export async function refrescarEstadoEnvio(carrito) {
  const envio = carrito.extra?.vambe_envios;
  if (!envio?.messageId) return { estado: "desconocido", final: true, cambio: false };

  const st = await estadoMensajeWhatsApp(envio.messageId);
  if (!st) return { estado: "pendiente", final: false, cambio: false };

  const estado = ESTADOS[String(st.status || "").toLowerCase()] || "pendiente";
  const motivo = estado === "fallo" ? motivoLegible(st.failedReason) : undefined;
  const final = estado === "leido" || estado === "fallo";
  const cambio = envio.estado !== estado;

  if (cambio) {
    await supabase
      .from("sharecarts")
      .update({
        extra: {
          ...carrito.extra,
          vambe_envios: {
            ...envio, estado, ...(motivo ? { motivo } : {}),
            ...(st.deliveredAt ? { entregado: st.deliveredAt } : {}),
            ...(st.readAt ? { leido: st.readAt } : {}),
            actualizado: new Date().toISOString(),
          },
        },
      })
      .eq("token", carrito.token);
  }

  // Columnas propias, aparte: si la migración aún no se corrió falla en silencio y no estorba.
  if (estado !== "pendiente") {
    const { error } = await supabase
      .from("sharecarts")
      .update({
        vambe_estado: estado,
        vambe_entregado_at: st.deliveredAt || st.readAt || null,
        vambe_leido_at: st.readAt || null,
        vambe_motivo: motivo || null,
      })
      .eq("token", carrito.token);
    if (error && !/vambe_/.test(error.message || "")) console.error("[vambeEstado] columnas:", error.message);
  }
  return { estado, motivo, final, cambio };
}

// Revisa los envíos de los últimos `dias` días que aún no terminan (ni leídos ni fallidos).
export async function actualizarEnviosVambe({ dias = 7, todos = false } = {}) {
  const desde = new Date(Date.now() - dias * 864e5).toISOString();
  const { data, error } = await supabase
    .from("sharecarts")
    .select("token, extra")
    .not("extra->vambe_envios->>messageId", "is", null)
    .gte("created_at", desde)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);

  const r = { revisados: 0, cambios: 0, errores: 0, porEstado: {} };
  for (const c of data || []) {
    const e = c.extra?.vambe_envios?.estado;
    if (!todos && (e === "leido" || e === "fallo")) continue;
    try {
      const x = await refrescarEstadoEnvio(c);
      r.revisados++;
      if (x.cambio) r.cambios++;
      r.porEstado[x.estado] = (r.porEstado[x.estado] || 0) + 1;
    } catch (err) {
      r.errores++;
      console.error("[vambe-estado]", c.token, err?.message);
    }
  }
  return r;
}
