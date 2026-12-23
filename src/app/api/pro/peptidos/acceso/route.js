// GET /api/pro/peptidos/acceso → { ok, acceso: boolean }
// Siempre responde 200: el menú lateral lo usa para decidir si muestra la sección.
import { NextResponse } from "next/server";
import { resolveCustomerId } from "@/lib/customerAppAuth";
import { puedeVerPeptidos } from "@/lib/peptidos";

export async function GET(req) {
  const customerId = await resolveCustomerId(req);
  return NextResponse.json({ ok: true, acceso: await puedeVerPeptidos(customerId) });
}
