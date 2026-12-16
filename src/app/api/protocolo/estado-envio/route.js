// GET /api/protocolo/estado-envio?token=<token del carrito>
//
// Dice en qué quedó el WhatsApp que se mandó por Vambe de un protocolo: si está en camino, si ya
// salió, si se entregó, si el paciente lo leyó, o si falló y por qué (en español, listo para mostrar).
// Solo lo puede consultar el dueño del carrito (o un admin). Guarda el último estado en el carrito.
//
//   → { ok, estado: "pendiente"|"enviado"|"entregado"|"leido"|"fallo"|"desconocido", motivo?, final }

import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { idDeSesion } from "@/lib/sesionWeb";
import { estadoMensajeWhatsApp, motivoLegible } from "@/app/services/vambeService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Estados de Vambe → los que ve el profesional
const ESTADOS = { accepted: "pendiente", queued: "pendiente", sent: "enviado", delivered: "entregado", read: "leido", failed: "fallo" };

export async function GET(req) {
  const customerId = idDeSesion(req.cookies);
  if (!customerId) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });

  const token = String(new URL(req.url).searchParams.get("token") || "").trim();
  if (!token) return NextResponse.json({ ok: false, error: "Falta el token del carrito" }, { status: 400 });

  const { data: carrito } = await supabase
    .from("sharecarts")
    .select("token, owner_id, extra")
    .eq("token", token)
    .maybeSingle();
  if (!carrito) return NextResponse.json({ ok: false, error: "No existe ese carrito" }, { status: 404 });

  const admins = (process.env.ADMIN_IDS?.split(",") || []).map((s) => s.trim());
  if (String(carrito.owner_id) !== String(customerId) && !admins.includes(String(customerId).trim())) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 403 });
  }

  const envio = carrito.extra?.vambe_envios;
  if (!envio?.messageId) return NextResponse.json({ ok: true, estado: "desconocido", final: true });

  try {
    const st = await estadoMensajeWhatsApp(envio.messageId);
    if (!st) return NextResponse.json({ ok: true, estado: "pendiente", final: false });

    const estado = ESTADOS[String(st.status || "").toLowerCase()] || "pendiente";
    const motivo = estado === "fallo" ? motivoLegible(st.failedReason) : undefined;
    const final = estado === "leido" || estado === "fallo";

    if (envio.estado !== estado) {
      await supabase
        .from("sharecarts")
        .update({ extra: { ...carrito.extra, vambe_envios: { ...envio, estado, ...(motivo ? { motivo } : {}), actualizado: new Date().toISOString() } } })
        .eq("token", token);
    }
    return NextResponse.json({ ok: true, estado, motivo, final });
  } catch (err) {
    console.error("[estado-envio]", err?.message);
    return NextResponse.json({ ok: false, error: "No se pudo consultar el estado" }, { status: 502 });
  }
}
