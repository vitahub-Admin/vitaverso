// GET /api/pro/peptidos → { ok, peptidos: [...] }  (solo whitelist; a los demás, 404)
import { NextResponse } from "next/server";
import { resolveCustomerId } from "@/lib/customerAppAuth";
import { puedeVerPeptidos, listarPeptidos } from "@/lib/peptidos";

const noExiste = () => NextResponse.json({ ok: false, error: "No encontrado" }, { status: 404 });

export async function GET(req) {
  const customerId = await resolveCustomerId(req);
  if (!(await puedeVerPeptidos(customerId))) return noExiste();
  try {
    return NextResponse.json({ ok: true, peptidos: await listarPeptidos() });
  } catch (err) {
    console.error("[api/pro/peptidos]", err.message);
    return NextResponse.json({ ok: false, error: "No se pudo cargar" }, { status: 500 });
  }
}
