/**
 * Vuelca el catálogo de scripts/peptidos_aeternal.mjs a la tabla `peptidos` de Supabase.
 *
 *   node scripts/peptidos_cargar.mjs            → simulacro: dice qué haría, no escribe
 *   node scripts/peptidos_cargar.mjs --aplicar  → escribe en Supabase
 *
 * Es idempotente: hace upsert por slug, así que se puede correr las veces que haga falta
 * después de editar el catálogo. Con --aplicar también borra los 3 péptidos de ejemplo
 * (peptido-alfa / beta / gamma) que dejó la migración inicial.
 *
 * Lo que se maneja desde Supabase y este script NO pisa: precio y stock (solo los pone al
 * crear: 200 de prueba y 0), y video_url y documentos (nunca los toca).
 */
import fs from "fs";
import { PEPTIDOS, FAMILIAS, MARCA, PAUTAS } from "./peptidos_aeternal.mjs";

const env = Object.fromEntries(
  fs.readFileSync(".env", "utf8").split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")])
);

const APLICAR = process.argv.includes("--aplicar");
const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SECRET_KEY;
const EJEMPLOS = ["peptido-alfa", "peptido-beta", "peptido-gamma"];

if (!URL || !KEY) { console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SECRET_KEY en .env"); process.exit(1); }

async function sb(ruta, opciones = {}) {
  const r = await fetch(`${URL}/rest/v1/${ruta}`, {
    ...opciones,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...opciones.headers },
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${txt}`);
  return txt ? JSON.parse(txt) : null;
}

// ── Texto plano derivado, para la pestaña vieja y para el contexto de Vita ────
const lista = (xs) => xs.map((x) => `• ${x}`).join("\n");

function paraQueSirve(p) {
  const d = p.datos;
  const partes = [];
  for (const b of d.descripcion ?? []) {
    if (typeof b === "string") partes.push(b);
    else partes.push(`${b.intro}\n${lista(b.items)}`);
  }
  if (d.beneficios?.length) partes.push(`${d.beneficios_titulo ?? "Beneficios clínicos"}:\n${lista(d.beneficios)}`);
  return partes.join("\n\n");
}

function modoUso(p) {
  const d = p.datos;
  const partes = [];
  const r = d.reconstitucion;
  if (r) {
    const rec = [];
    if (r.texto) rec.push(r.texto);
    if (r.pasos?.length) rec.push(lista(r.pasos));
    if (r.concentracion) rec.push(`Concentración final: ${r.concentracion}`);
    if (r.conservacion) rec.push(r.conservacion);
    if (r.vida_util) rec.push(r.vida_util);
    partes.push(`Reconstitución:\n${rec.join("\n")}`);
  }
  if (d.conversion?.equivalencia) partes.push(d.conversion.equivalencia);
  for (const b of d.protocolo?.bloques ?? []) {
    const cuerpo = [b.texto, b.items?.length ? lista(b.items) : null, b.cierre].filter(Boolean).join("\n");
    if (cuerpo) partes.push(b.titulo ? `${b.titulo}:\n${cuerpo}` : cuerpo);
  }
  return partes.join("\n\n");
}

/**
 * Mililitros de agua bacteriostática que indica la ficha, para precargar la calculadora.
 * Se saca del propio texto del fabricante ("Agregar 2.5 ml de agua bacteriostática al
 * vial de 50 mg") en vez de repetirlo a mano, así nunca se despega de lo que dice la ficha.
 * El simulacro lo imprime para poder verificarlo de un vistazo.
 */
function aguaMl(p) {
  const r = p.datos.reconstitucion;
  if (!r) return null;
  for (const t of [r.texto, ...(r.pasos ?? [])]) {
    const m = /(\d+(?:[.,]\d+)?)\s*m[lL]\b/.exec(t ?? "");
    if (m) return Number(m[1].replace(",", "."));
  }
  return null;
}

// ── Fila lista para la tabla ──────────────────────────────────────────────────
function fila(p) {
  const fam = FAMILIAS[p.familia];
  return {
    slug: p.slug,
    nombre: p.nombre,
    subtitulo: p.subtitulo,
    familia: p.familia,
    marca: MARCA,
    sku: p.sku ?? null,
    mg_por_vial: p.mg_por_vial,
    imagen_url: p.sin_imagen ? null : `/peptidos/${p.slug}.webp`,
    activo: true,
    orden: p.orden,
    para_que_sirve: paraQueSirve(p),
    modo_uso: modoUso(p),
    componentes: p.componentes ?? [{ nombre: p.nombre, cantidad: `${p.mg_por_vial} mg`, vd: "" }],
    // video_url y documentos NO se tocan: los carga Maxi en Supabase y volver a correr
    // este script no debe borrárselos. Al crear la fila quedan en el default de la tabla.
    datos: { ...p.datos, familia_nombre: fam.nombre, familia_lema: fam.lema, agua_ml: aguaMl(p), pauta: PAUTAS[p.slug] ?? null },
    updated_at: new Date().toISOString(),
  };
}

const filas = PEPTIDOS.map(fila);

// ── Chequeo previo: la columna `familia` se agregó después de la migración original ──
async function faltaColumnaFamilia() {
  try { await sb("peptidos?select=familia&limit=1"); return false; } catch { return true; }
}

// ── Simulacro ────────────────────────────────────────────────────────────────
async function simulacro() {
  for (const f of filas) {
    const avisos = f.datos.revisar?.length ? `  ⚠ ${f.datos.revisar.length} para revisar` : "";
    const agua = f.datos.agua_ml ? `${f.datos.agua_ml} mL` : "—";
    // Unidades en jeringa U-100 que da la pauta por defecto, para cotejarlas con las tablas del PDF
    const pa = f.datos.pauta;
    let jeringa = "sin pauta";
    if (pa && f.datos.agua_ml) {
      const mcgMl = (f.mg_por_vial * 1000) / f.datos.agua_ml;
      const u = ((pa.unidad === "mg" ? pa.dosis * 1000 : pa.dosis) / mcgMl) * 100;
      jeringa = `${pa.dosis} ${pa.unidad} → ${Number(u.toFixed(1))} U`;
    }
    console.log(`${String(f.orden).padStart(2)} ${f.slug.padEnd(22)} ${String(f.mg_por_vial).padStart(3)}mg + ${agua.padEnd(7)} ${jeringa.padEnd(20)} ${(f.imagen_url ? "img" : "SIN IMAGEN").padEnd(10)}${avisos}`);
  }
  const sinImagen = filas.filter((f) => !f.imagen_url).map((f) => f.slug);
  const sinSku = filas.filter((f) => !f.sku).map((f) => f.slug);
  console.log(`\n${filas.length} péptidos. Sin imagen: ${sinImagen.join(", ") || "ninguno"}. Sin SKU: ${sinSku.join(", ") || "ninguno"}.`);
  console.log(`Borraría los ejemplos: ${EJEMPLOS.join(", ")}`);
  if (await faltaColumnaFamilia()) {
    console.log("\n⚠ Falta la columna `familia`. Corre esto antes en el SQL Editor de Supabase:");
    console.log("    alter table peptidos add column if not exists familia text;");
  }
  console.log("\nSimulacro. Para escribir de verdad: node scripts/peptidos_cargar.mjs --aplicar");
}

// ── Escritura ────────────────────────────────────────────────────────────────
async function aplicar() {
  if (await faltaColumnaFamilia()) {
    console.error("Falta la columna `familia` en la tabla peptidos. Corre esto en el SQL Editor de Supabase y volvé a intentar:");
    console.error("    alter table peptidos add column if not exists familia text;");
    process.exitCode = 1;
    return;
  }

  const existentes = new Set((await sb("peptidos?select=slug")).map((r) => r.slug));

  // precio y stock solo al crear: si ya existe, los deja como estén en Supabase
  const aEscribir = filas.map((f) => (existentes.has(f.slug) ? f : { ...f, precio: 200, stock: 0 }));

  await sb("peptidos?on_conflict=slug", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(aEscribir),
  });

  const nuevos = filas.filter((f) => !existentes.has(f.slug)).length;
  console.log(`Escritos ${filas.length} péptidos (${nuevos} nuevos, ${filas.length - nuevos} actualizados).`);

  const sobran = EJEMPLOS.filter((s) => existentes.has(s));
  if (sobran.length) {
    await sb(`peptidos?slug=in.(${sobran.join(",")})`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    console.log(`Borrados los ejemplos: ${sobran.join(", ")}`);
  }
}

await (APLICAR ? aplicar() : simulacro());
