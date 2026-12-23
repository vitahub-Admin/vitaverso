// GET /api/pro/peptidos/<slug> → { ok, peptido }  (solo whitelist; a los demás, 404)
import { NextResponse } from "next/server";
import { resolveCustomerId } from "@/lib/customerAppAuth";
import { puedeVerPeptidos, obtenerPeptido } from "@/lib/peptidos";

const noExiste = () => NextResponse.json({ ok: false, error: "No encontrado" }, { status: 404 });

export async function GET(req, { params }) {
  const customerId = await resolveCustomerId(req);
  if (!(await puedeVerPeptidos(customerId))) return noExiste();
  try {
    const { slug } = await params;
    const peptido = await obtenerPeptido(slug);
    return peptido ? NextResponse.json({ ok: true, peptido }) : noExiste();
  } catch (err) {
    console.error("[api/pro/peptidos/slug]", err.message);
    return NextResponse.json({ ok: false, error: "No se pudo cargar" }, { status: 500 });
  }
}
