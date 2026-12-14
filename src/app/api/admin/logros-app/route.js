// /api/admin/logros-app — logros (insignias) de Mi Vitahub, para el admin
// Protegida por src/proxy.js (solo ADMIN_IDS).
//   GET              → { ok, usuarios, logros: [def + ganados], recientes: [últimos 40 otorgados] }
//   POST  {logro}    → crea uno
//   PATCH {slug,...} → edita (nombre, detalle, icono, color, medida, meta, orden, festejar, activo)
// No hay DELETE a propósito: borrar un logro borraría la historia de quien lo ganó.
// Para sacarlo de circulación, activo = false (ver supabase/migrations/customer_app_logros.sql).
import { NextResponse } from "next/server";
import { supabase } from "@/lib/customerSupplements";
import { NOMBRES_MEDIDAS, olvidarDefiniciones } from "@/lib/customerLogros";

const CAMPOS = ["nombre", "detalle", "icono", "color", "medida", "meta", "orden", "festejar", "activo"];

// Valida y normaliza lo que manda el formulario. Devuelve { datos } o { error }.
function limpiar(body, { nuevo = false } = {}) {
  const datos = {};
  for (const k of CAMPOS) if (k in body) datos[k] = body[k];

  if (nuevo || "nombre" in datos) {
    datos.nombre = String(datos.nombre ?? "").trim().slice(0, 40);
    if (!datos.nombre) return { error: "Falta el nombre" };
  }
  if ("detalle" in datos) datos.detalle = String(datos.detalle ?? "").trim().slice(0, 60) || null;
  if ("icono" in datos) {
    datos.icono = String(datos.icono ?? "").trim() || "Award";
    if (!/^https:\/\//.test(datos.icono) && !/^[A-Za-z]+$/.test(datos.icono)) {
      return { error: "El ícono es el nombre de un ícono de la app o una URL https" };
    }
  }
  if ("color" in datos) {
    datos.color = String(datos.color ?? "").trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(datos.color)) return { error: "El color va como #rrggbb" };
  }
  if ("medida" in datos) {
    datos.medida = datos.medida ? String(datos.medida) : null;
    if (datos.medida && !NOMBRES_MEDIDAS.includes(datos.medida)) return { error: "Medida desconocida" };
  }
  if ("meta" in datos) {
    datos.meta = Number(datos.meta);
    if (!Number.isFinite(datos.meta) || datos.meta <= 0) return { error: "La meta tiene que ser un número mayor a 0" };
  }
  if ("orden" in datos) datos.orden = Math.round(Number(datos.orden) || 100);
  if ("festejar" in datos) datos.festejar = !!datos.festejar;
  if ("activo" in datos) datos.activo = !!datos.activo;
  return { datos };
}

export async function GET() {
  const [{ data: logros, error }, { data: ganados }, { data: recientes }, { count: usuarios }] = await Promise.all([
    supabase.from("customer_app_logros").select("*").order("orden", { ascending: true }),
    supabase.from("customer_app_logros_ganados").select("logro_slug"),
    supabase.from("customer_app_logros_vista")
      .select("email, paciente, logro, logro_slug, valor, earned_at")
      .order("earned_at", { ascending: false }).limit(40),
    supabase.from("customer_app_users").select("id", { count: "exact", head: true }),
  ]);
  if (error) {
    const falta = /does not exist|schema cache/i.test(error.message);
    return NextResponse.json({
      ok: false,
      error: falta ? "Falta correr supabase/migrations/customer_app_logros.sql en Supabase" : error.message,
    }, { status: 500 });
  }

  const cuenta = {};
  for (const g of ganados ?? []) cuenta[g.logro_slug] = (cuenta[g.logro_slug] ?? 0) + 1;

  return NextResponse.json({
    ok: true,
    usuarios: usuarios ?? 0,
    medidas: NOMBRES_MEDIDAS,
    logros: (logros ?? []).map((l) => ({ ...l, ganados: cuenta[l.slug] ?? 0 })),
    recientes: recientes ?? [],
  });
}

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const slug = String(body.slug ?? "").trim().toLowerCase();
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) {
    return NextResponse.json({ ok: false, error: "El identificador va en minúsculas, sin espacios (ej. racha60)" }, { status: 400 });
  }
  const { datos, error } = limpiar(body, { nuevo: true });
  if (error) return NextResponse.json({ ok: false, error }, { status: 400 });

  const { error: e } = await supabase.from("customer_app_logros").insert({ slug, ...datos });
  if (e) {
    const msg = e.code === "23505" ? "Ya existe un logro con ese identificador" : e.message;
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
  olvidarDefiniciones();
  return NextResponse.json({ ok: true });
}

export async function PATCH(req) {
  const body = await req.json().catch(() => ({}));
  const slug = String(body.slug ?? "").trim();
  if (!slug) return NextResponse.json({ ok: false, error: "Falta el logro" }, { status: 400 });
  const { datos, error } = limpiar(body);
  if (error) return NextResponse.json({ ok: false, error }, { status: 400 });
  if (!Object.keys(datos).length) return NextResponse.json({ ok: false, error: "Nada que guardar" }, { status: 400 });

  const { error: e } = await supabase.from("customer_app_logros").update(datos).eq("slug", slug);
  if (e) return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
  olvidarDefiniciones();
  return NextResponse.json({ ok: true });
}
