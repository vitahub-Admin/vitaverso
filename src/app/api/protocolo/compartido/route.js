// POST /api/protocolo/compartido   { token, via: "whatsapp_personal" | "copiar_link" }
// El armador avisa que el profesional sacó el protocolo hacia el paciente (tocó "Abrir WhatsApp" o
// "Copiar link"). Guarda la primera vez en sharecarts.compartido_at / compartido_via.
// Solo el dueño del carrito (o un admin). El envío por Vambe lo marca el servidor por su cuenta.
import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { idDeSesion } from "@/lib/sesionWeb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VIAS = ["whatsapp_personal", "copiar_link"];

export async function POST(req) {
  const customerId = idDeSesion(req.cookies);
  if (!customerId) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const token = String(body?.token || "").trim();
  const via = String(body?.via || "");
  if (!token || !VIAS.includes(via)) return NextResponse.json({ ok: false, error: "Datos incompletos" }, { status: 400 });

  const { data: c } = await supabase.from("sharecarts").select("owner_id").eq("token", token).maybeSingle();
  if (!c) return NextResponse.json({ ok: false, error: "No existe ese carrito" }, { status: 404 });

  const admins = (process.env.ADMIN_IDS?.split(",") || []).map((s) => s.trim());
  if (String(c.owner_id) !== String(customerId) && !admins.includes(String(customerId).trim())) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 403 });
  }

  // Solo la primera vez: si ya tenía fecha, no se toca
  const { error } = await supabase
    .from("sharecarts")
    .update({ compartido_at: new Date().toISOString(), compartido_via: via })
    .eq("token", token)
    .is("compartido_at", null);
  if (error) console.error("[protocolo/compartido]", error.message);
  return NextResponse.json({ ok: !error });
}
