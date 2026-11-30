// GET /api/crons/eship-entregas
// Marca como entregados en Shopify los envíos de eShip que su página de seguimiento ya da
// por entregados (eShip no se lo avisa a Shopify). Ver src/lib/eshipEntregas.js.
// Vercel Cron cada 6 h. Protegido con Authorization: Bearer CRON_SECRET.
// ?simular=1 → solo informa, no cambia nada.
import { NextResponse } from "next/server";
import { actualizarEntregasEship } from "@/lib/eshipEntregas";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req) {
  if (req.headers.get("Authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const simular = new URL(req.url).searchParams.get("simular") === "1";
    const r = await actualizarEntregasEship({ aplicar: !simular });
    console.log(`eship-entregas: pendientes ${r.pendientes}, revisados ${r.revisados}, entregados ${r.entregados.length}, en camino ${r.enCamino}, sin leer ${r.sinLeer}, errores ${r.errores.length}${r.frenado ? ", frenado por eShip (429)" : ""}`);
    return NextResponse.json({ ok: true, simular, ...r });
  } catch (err) {
    console.error("❌ eship-entregas:", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
