// GET /api/crons/vita-tienda-limpiar
//
// Borra los contadores viejos de Vita en la tienda (tabla vita_tienda_uso, ver
// supabase/migrations/vita_tienda_uso.sql). Esos contadores llevan la dirección IP del
// visitante, que es un dato personal: sirve para limitar cuántas consultas hace cada uno en el
// día y para nada más.
//
// Esto NO es housekeeping opcional. El aviso de privacidad de vitahub.mx promete que ese
// conteo se elimina dentro de los siete días siguientes, y esta es la pieza que lo cumple:
// la función de Postgres existía desde el principio pero no la llamaba nadie.
//
// Vercel Cron diario. Authorization: Bearer CRON_SECRET.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

export async function GET(req) {
  if (req.headers.get("Authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }

  const { error } = await supabase.rpc("limpiar_vita_tienda_uso");
  if (error) {
    console.error("[vita-tienda-limpiar]", error.message);
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  // Lo que queda después de limpiar, sólo para verlo en el log (son filas de días recientes)
  const { count } = await supabase
    .from("vita_tienda_uso")
    .select("clave", { count: "exact", head: true });

  console.log(`[vita-tienda-limpiar] listo, quedan ${count ?? "?"} filas`);
  return NextResponse.json({ ok: true, filas: count ?? null });
}
