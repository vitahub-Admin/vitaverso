// GET /api/pro/pacientes-app — pacientes del profesional que usan Mi Vitahub, con sus logros
// y su constancia de los últimos 30 días. El profesional sale de la sesión (nunca de un
// parámetro), y solo ve a los pacientes que la app tiene vinculados a él.
//   → { ok, pacientes: [{ nombre, email, ultimaToma, diasActivos30, logros: [{ nombre, detalle, color, icono, earned_at }] }] }
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { idDeSesion } from "@/lib/sesionWeb";
import { supabase, mxDate, addDays } from "@/lib/customerSupplements";

const DIAS = 30;

export async function GET() {
  // Datos de salud de pacientes: exige sesión completa
  const especialista = idDeSesion(await cookies(), { completa: true });
  if (!especialista) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });

  try {
    const { data: usuarios, error } = await supabase
      .from("customer_app_users")
      .select("id, email, first_name, last_name")
      .eq("specialist_shopify_id", Number(especialista));
    if (error) throw new Error(error.message);
    if (!usuarios?.length) return NextResponse.json({ ok: true, pacientes: [] });

    const ids = usuarios.map((u) => u.id);
    const desde = addDays(mxDate(), -DIAS);
    const [{ data: tomas }, { data: ganados }, { data: defs }] = await Promise.all([
      supabase.from("supplement_intake").select("user_id, taken_date").in("user_id", ids).gte("taken_date", desde),
      supabase.from("customer_app_logros_ganados").select("user_id, logro_slug, earned_at").in("user_id", ids),
      supabase.from("customer_app_logros").select("slug, nombre, detalle, color, icono, orden"),
    ]);

    const dias = new Map(); // user_id → Set de fechas
    for (const t of tomas ?? []) {
      if (!dias.has(t.user_id)) dias.set(t.user_id, new Set());
      dias.get(t.user_id).add(String(t.taken_date));
    }
    const def = Object.fromEntries((defs ?? []).map((d) => [d.slug, d]));
    const logrosDe = new Map();
    for (const g of ganados ?? []) {
      const d = def[g.logro_slug];
      if (!d) continue;
      if (!logrosDe.has(g.user_id)) logrosDe.set(g.user_id, []);
      logrosDe.get(g.user_id).push({ nombre: d.nombre, detalle: d.detalle, color: d.color, icono: d.icono, orden: d.orden, earned_at: g.earned_at });
    }

    const pacientes = usuarios.map((u) => {
      const f = [...(dias.get(u.id) ?? [])].sort();
      return {
        nombre: [u.first_name, u.last_name].filter(Boolean).join(" ") || null,
        email: u.email,
        ultimaToma: f.at(-1) ?? null,
        diasActivos30: f.length,
        logros: (logrosDe.get(u.id) ?? []).sort((a, b) => a.orden - b.orden).map(({ orden, ...l }) => l),
      };
    }).sort((a, b) => b.diasActivos30 - a.diasActivos30 || b.logros.length - a.logros.length);

    return NextResponse.json({ ok: true, pacientes });
  } catch (err) {
    console.error("pro/pacientes-app error:", err);
    return NextResponse.json({ ok: false, error: "No se pudieron cargar tus pacientes" }, { status: 500 });
  }
}
