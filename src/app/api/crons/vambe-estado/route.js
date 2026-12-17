// GET /api/crons/vambe-estado
// Pone al día el estado (enviado / entregado / leído / falló) de los WhatsApp de protocolo
// mandados por Vambe en los últimos días. Ver src/lib/vambeEstado.js.
// Vercel Cron cada hora. Protegido con Authorization: Bearer CRON_SECRET.
// ?dias=N → ventana (default 7).  ?todos=1 → revisa también los que ya estaban en "leído"/"falló" (relleno).
import { NextResponse } from "next/server";
import { actualizarEnviosVambe } from "@/lib/vambeEstado";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req) {
  if (req.headers.get("Authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const q = new URL(req.url).searchParams;
    const dias = Math.min(Math.max(parseInt(q.get("dias"), 10) || 7, 1), 365);
    const r = await actualizarEnviosVambe({ dias, todos: q.get("todos") === "1" });
    console.log(`vambe-estado: revisados ${r.revisados}, cambios ${r.cambios}, errores ${r.errores}`);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    console.error("❌ vambe-estado:", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
