// Página del plan que recibe el paciente (pro.vitahub.mx/cart/<slug>).
//
// Diseño y comportamiento: entrega de María y Guille (docs/protocolo-paciente.html), en
// src/lib/protocoloPacienteBase.js. Aquí se arman los datos de cada plan:
//   · el plan del paciente (tabla planes_paciente): productos, frascos, pauta por momento;
//   · Shopify en el momento en que se abre: precio, precio tachado, foto, presentación;
//   · el profesional: nombre, especialidad y foto.
//
// El plan es aparte del sharecart. El paciente edita el plan; al pulsar "Comprar" se genera un
// sharecart nuevo con lo que hay en ese momento (extra.plan_slug apunta de vuelta) y el pago
// de ese sharecart se anota en planes_paciente.compras.

import { createHash } from "node:crypto";
import { customAlphabet } from "nanoid";
import { supabase, shopifyAdmin, variantMeta } from "@/lib/customerSupplements";
import { tomasDeDosage, totalTomas, momentosOrdenados, ETIQUETA_MOMENTO } from "@/lib/dosaje";
import { ESTILOS, LOGO_SVG, SCRIPT } from "@/lib/protocoloPacienteBase";
import { SCRIPT_PLAN } from "@/lib/protocoloPlanScript";
import { ESTILOS_ESCRITORIO } from "@/lib/protocoloEscritorio";
import { construirPermalink, validarVariantes } from "@/lib/permalinkCarrito";
import { POST as crearSharecart } from "@/app/api/sharecart/checkout/route";

// Base de los links que recibe el paciente. Hoy pro.vitahub.mx/cart; al mover el dominio
// cart.vitahub.mx a este proyecto se cambia con PLAN_URL_BASE=https://cart.vitahub.mx (sin tocar código).
export const DOMINIO_PROTOCOLO = (process.env.PLAN_URL_BASE || "https://pro.vitahub.mx/cart").replace(/\/+$/, "");
const ENVIO_GRATIS_DESDE = 599; // la regla que muestra hoy el sitio
const SLUG_LARGO = 16;          // sus avisos de seguimiento piden 12 o más
const MAX_PRODUCTOS = 30;
const MAX_FRASCOS = 6;

const nuevoSlug = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ", SLUG_LARGO);

export const urlDeProtocolo = (slug) => `${DOMINIO_PROTOCOLO}/${slug}`;
const slugValido = (slug) => /^[A-Za-z0-9]{12,40}$/.test(slug || "");

// ── Plan: crear, guardar, comprar ────────────────────────────────────────────

/** [{ variant_id, quantity, quitado? }] limpio: enteros, 1–6 frascos, sin repetidos. */
function limpiarItems(items) {
  const vistos = new Set();
  const salida = [];
  for (const i of Array.isArray(items) ? items : []) {
    const variant_id = Number(i?.variant_id ?? i?.id);
    if (!Number.isInteger(variant_id) || variant_id <= 0 || vistos.has(variant_id)) continue;
    vistos.add(variant_id);
    const quantity = Math.max(1, Math.min(MAX_FRASCOS, Math.round(Number(i?.quantity) || 1)));
    salida.push(i?.quitado ? { variant_id, quantity, quitado: true } : { variant_id, quantity });
  }
  return salida.slice(0, MAX_PRODUCTOS);
}

/** Devuelve el slug del plan nacido de un sharecart del armador; si todavía no hay, lo crea. */
export async function crearPlanDesdeSharecart(token) {
  const { data: existente } = await supabase.from("planes_paciente").select("slug").eq("origen_token", token).maybeSingle();
  if (existente) return existente.slug;

  const { data: carrito, error } = await supabase
    .from("sharecarts")
    .select("token, name, phone, owner_id, items, extra")
    .eq("token", token)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!carrito) return null;

  const items = limpiarItems(carrito.items);
  if (!items.length) throw new Error("El carrito no tiene productos");
  const dosis_map = carrito.extra?.dosis_map || {};

  for (let intento = 0; intento < 3; intento++) {
    const slug = nuevoSlug();
    const { error: errIns } = await supabase.from("planes_paciente").insert({
      slug,
      owner_id: String(carrito.owner_id),
      origen_token: token,
      nombre: carrito.name || carrito.extra?.patient_info?.name || null,
      telefono: carrito.phone || null,
      paciente: carrito.extra?.patient_info || {},
      items,
      dosis_map,
      nota: String(carrito.extra?.nota || carrito.extra?.nota_general || "").trim() || null,
      original: { items, dosis_map },
    });
    if (!errIns) return slug;
    if (errIns.code !== "23505") throw new Error(errIns.message); // 23505: slug repetido, se reintenta
  }
  throw new Error("No se pudo generar un slug único");
}

async function traerPlan(slug) {
  if (!slugValido(slug)) return null;
  const { data } = await supabase.from("planes_paciente").select("*").eq("slug", slug).maybeSingle();
  return data || null;
}

/** Solo se aceptan variantes que ya estaban en el plan o que existen en el catálogo de Vitahub. */
async function revisarItems(plan, items) {
  const limpios = limpiarItems(items);
  const conocidos = new Set((plan.items || []).map((i) => i.variant_id));
  const nuevos = limpios.filter((i) => !conocidos.has(i.variant_id)).map((i) => i.variant_id);
  if (nuevos.length) {
    const { data } = await supabase.from("product_catalog").select("variant_id").in("variant_id", nuevos);
    const validos = new Set((data || []).map((r) => Number(r.variant_id)));
    if (nuevos.some((id) => !validos.has(id))) return { error: "Ese producto no está disponible" };
  }
  return { items: limpios };
}

/** El paciente cambió algo en la página: se guarda en el plan. */
export async function guardarItemsDePlan(slug, items) {
  const plan = await traerPlan(slug);
  if (!plan) return { status: 404, error: "No existe ese plan" };
  const r = await revisarItems(plan, items);
  if (r.error) return { status: 400, error: r.error };
  if (!r.items.length) return { status: 400, error: "El plan no puede quedar vacío" };
  const { error } = await supabase.from("planes_paciente").update({ items: r.items, updated_at: new Date().toISOString() }).eq("slug", slug);
  if (error) return { status: 500, error: "No se pudo guardar" };
  return { status: 200, ok: true };
}

/**
 * "Comprar mi protocolo": guarda lo que hay en la página y devuelve el link de pago.
 * Si desde el último link sin pagar no cambió nada, se reusa ese sharecart; si no, se crea uno nuevo.
 */
export async function comprarPlan(slug, items) {
  const plan = await traerPlan(slug);
  if (!plan) return { status: 404, error: "No existe ese plan" };

  if (items !== undefined) {
    const r = await revisarItems(plan, items);
    if (r.error) return { status: 400, error: r.error };
    plan.items = r.items;
  }
  const activos = (plan.items || []).filter((i) => !i.quitado).map(({ variant_id, quantity }) => ({ variant_id, quantity }));
  if (!activos.length) return { status: 400, error: "Agrega al menos un producto" };

  const hash = createHash("sha1")
    .update(activos.map((i) => `${i.variant_id}:${i.quantity}`).sort().join(","))
    .digest("hex");

  let token = null;
  let checkoutUrl = null;
  const yaPagado = (plan.compras || []).some((c) => c.token === plan.ultimo_token);

  if (plan.ultimo_token && plan.ultimo_hash === hash && !yaPagado) {
    // Nada cambió desde el último link sin pagar: mismo sharecart, solo se revisa que haya stock
    const { problemas } = await validarVariantes(activos.map((i) => i.variant_id));
    if (problemas.length) {
      const nombres = problemas.map((p) => `"${p.title || p.variant_id}" (${p.motivo})`).join(", ");
      return { status: 400, error: `Estos productos no se pueden comprar ahora: ${nombres}. Quítalos de tu pedido o escríbenos.` };
    }
    token = plan.ultimo_token;
    checkoutUrl = construirPermalink({ items: activos, attributes: { specialist_ref: plan.owner_id, share_cart: token } });
  } else {
    const res = await crearSharecart(new Request("http://interno/api/sharecart/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_id: plan.owner_id,
        name: plan.nombre,
        phone: plan.telefono,
        items: activos,
        // origen "protocolo": de eso dependen el correo de prescripción, el PDF y la app del cliente
        extra: { origen: "protocolo", via: "plan-paciente", plan_slug: slug, dosis_map: plan.dosis_map, patient_info: plan.paciente, nota: plan.nota },
      }),
    }));
    const r = await res.json();
    if (!r.ok) return { status: 400, error: r.error || "No se pudo preparar tu pedido" };
    token = r.token;
    checkoutUrl = r.checkoutUrl;
  }
  if (!checkoutUrl) return { status: 500, error: "No se pudo armar el link de pago" };

  await supabase
    .from("planes_paciente")
    .update({ items: plan.items, ultimo_token: token, ultimo_hash: hash, updated_at: new Date().toISOString() })
    .eq("slug", slug);

  return { status: 200, ok: true, checkoutUrl };
}

// ── Textos ───────────────────────────────────────────────────────────────────

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "CATSUHO TOKASHIKI" → "Catsuho Tokashiki" (los nombres suelen venir en mayúsculas). */
const nombrePropio = (s) =>
  String(s ?? "").trim().toLowerCase().replace(/(^|[\s'-])(\S)/g, (_, a, b) => a + b.toUpperCase());

export const primerNombre = (s) => nombrePropio(s).split(/\s+/)[0] || "";

const pesos = (n) => Number(n).toFixed(2);

const fechaLarga = (iso) =>
  new Date(iso || Date.now()).toLocaleDateString("es-MX", {
    day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City",
  });

/** Foto de Shopify a un ancho dado (las URLs ya pueden traer ?v=). */
const foto = (url, ancho) => (url ? `${url}${url.includes("?") ? "&" : "?"}width=${ancho}` : null);

const SIN_CAMBIO = /^(ml|mg|g|gr|ui|mcg|kg)$/i;
// Sustantivo: cápsulas → cápsula, sobres → sobre. Adjetivo: vegetales → vegetal, blandas → blanda.
const singularNombre = (w) => (/[aeiouáéíóú]s$/.test(w) && w.length > 3 ? w.slice(0, -1) : w);
const singularAdj = (w) => (/[^aeiouáéíóú]es$/.test(w) ? w.slice(0, -2) : /s$/.test(w) && w.length > 3 ? w.slice(0, -1) : w);
const plural = (w) => (/[aeiouáéíóú]$/.test(w) ? w + 's' : w + 'es');

/** "cápsulas vegetales" + 1 → "1 cápsula vegetal"; "Medidas" + 2 → "2 medidas". */
function unidades(n, unidad) {
  const palabras = String(unidad || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!palabras.length) palabras.push('dosis');
  if (SIN_CAMBIO.test(palabras[0])) return `${n} ${palabras.join(' ')}`;
  const uno = Number(n) === 1;
  const [nombre, ...resto] = palabras;
  const s = singularNombre(nombre);
  const salida = [uno ? s : plural(s), ...resto.map((w) => { const a = singularAdj(w); return uno ? a : plural(a); })];
  return `${n} ${salida.join(' ')}`;
}

/** Los títulos de la tienda pueden ser larguísimos: aquí se dejan hasta la primera coma o el primer "con"/"para". */
function tituloCorto(t) {
  let s = String(t || '').split('|')[0].trim();
  s = s.split(',')[0].trim();
  if (s.length > 60) s = s.split(/ con | para /)[0].trim();
  return s;
}

// ── Íconos de cada momento (los de la entrega; Mediodía y Tarde siguen su estilo) ──

const SVG = (d) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONO = {
  Mañana: SVG('<path d="M3 18h18"/><path d="M6.5 18a5.5 5.5 0 0 1 11 0"/><path d="M12 6v3M4.9 10.9l2 2M19.1 10.9l-2 2"/>'),
  Mediodía: SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  Tarde: SVG('<path d="M3 18h18"/><path d="M6.5 18a5.5 5.5 0 0 1 11 0"/><path d="M12 9V6M7 11l-1.5-1.5M17 11l1.5-1.5"/>'),
  Noche: SVG('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
  "Antes de dormir": SVG('<path d="M3 18v-7M3 14h18v4M21 14v-1a3 3 0 0 0-3-3h-7v4"/><circle cx="7" cy="11" r="1.6"/>'),
};
const iconoDe = (m) => ICONO[m] || ICONO.Mañana;
const etiquetaMomento = (m) => ETIQUETA_MOMENTO[m] || m;

/** "por la mañana", "al dormir"… para la frase de cómo tomarlo. */
const ENFRASE = {
  Mañana: "por la mañana", Mediodía: "al mediodía", Tarde: "por la tarde",
  Noche: "por la noche", "Antes de dormir": "al dormir",
};

// ── Datos ────────────────────────────────────────────────────────────────────

const QUERY_VARIANTES = `query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on ProductVariant {
      id title price compareAtPrice
      image { url }
      product { id title vendor featuredImage { url } }
      tipo_dosis:     metafield(namespace: "custom", key: "tipo_dosis")     { value }
      dosis:          metafield(namespace: "custom", key: "dosis")          { value }
      total_unidades: metafield(namespace: "custom", key: "total_unidades") { value }
      total_dosis:    metafield(namespace: "custom", key: "total_dosis")    { value }
    }
  }
}`;

async function fotoDeColeccion(collectionId) {
  if (!collectionId) return null;
  try {
    const d = await shopifyAdmin(
      `query($id: ID!) { collection(id: $id) { image { url } } }`,
      { id: `gid://shopify/Collection/${collectionId}` }
    );
    return d?.collection?.image?.url ?? null;
  } catch {
    return null;
  }
}

export async function datosDelProfesional(ownerId) {
  const id = Number(ownerId);
  if (!id) return {};
  const [{ data: afil }, { data: cita }] = await Promise.all([
    supabase.from("affiliates").select("first_name, last_name, profession, shopify_collection_id").eq("shopify_customer_id", id).maybeSingle(),
    supabase.from("booking_affiliates").select("display_name, specialty, photo_url").eq("shopify_customer_id", id).maybeSingle(),
  ]);
  const nombre = nombrePropio(cita?.display_name || `${afil?.first_name || ""} ${afil?.last_name || ""}`);
  return {
    nombre,
    especialidad: (cita?.specialty || afil?.profession || "").trim() || null,
    foto: cita?.photo_url || (await fotoDeColeccion(afil?.shopify_collection_id)),
  };
}

/**
 * Todo lo que necesita la página de un protocolo, por su slug. null si no existe.
 */
export async function cargarProtocolo(slug) {
  const plan = await traerPlan(slug);
  if (!plan) { console.warn("[protocolo-paciente] sin plan para el slug"); return null; }

  const items = (plan.items || [])
    .map((i) => ({ variantId: Number(i.variant_id), cantidad: Math.max(1, Math.min(MAX_FRASCOS, Number(i.quantity) || 1)), quitado: !!i.quitado }))
    .filter((i) => i.variantId);
  if (!items.length) { console.warn("[protocolo-paciente] plan sin productos", slug); return null; }

  const dosisMap = plan.dosis_map || {};
  const carrito = { owner_id: plan.owner_id, created_at: plan.created_at };

  const [shopify, { data: catalogo }, profesional] = await Promise.all([
    shopifyAdmin(QUERY_VARIANTES, { ids: items.map((i) => `gid://shopify/ProductVariant/${i.variantId}`) }),
    supabase.from("product_catalog").select("variant_id, product_id, brand, modo_de_uso").in("variant_id", items.map((i) => i.variantId)),
    datosDelProfesional(carrito.owner_id),
  ]);

  const variantes = {};
  for (const n of shopify?.nodes || []) if (n?.id) variantes[Number(n.id.split("/").pop())] = n;
  const cat = {};
  (catalogo || []).forEach((r) => { cat[r.variant_id] = r; });

  const productos = items
    .map((item) => {
      const v = variantes[item.variantId];
      if (!v) return null; // la variante ya no existe en la tienda
      const meta = variantMeta(v);
      const d = dosisMap[String(item.variantId)] || {};
      const unidad = d.dosis_unit || meta.tipoDosis || "cápsula";
      const tomas = tomasDeDosage(
        { tomas: d.tomas, momentos: d.momentos, amount: d.dosis_amount },
        { dosis: meta.dosis }
      );
      const sinPauta = !d.tomas && !(d.momentos || []).length && !d.dosis_amount;
      const porDia = sinPauta ? 0 : totalTomas(tomas);
      const precio = Number(v.price);
      const lista = Number(v.compareAtPrice) > precio ? Number(v.compareAtPrice) : precio;
      return {
        clave: `p${item.variantId}`,
        variantId: item.variantId,
        cantidad: item.cantidad,
        quitado: item.quitado,
        titulo: tituloCorto(v.product?.title),
        marca: cat[item.variantId]?.brand || v.product?.vendor || "",
        presentacion: v.title && v.title !== "Default Title" ? v.title : (meta.unitsPerBottle ? unidades(meta.unitsPerBottle, unidad) : ""),
        imagen: foto(v.image?.url || v.product?.featuredImage?.url, 400),
        precio, lista,
        unidadesFrasco: meta.unitsPerBottle || 0,
        unidad,
        tomas: sinPauta ? {} : tomas,
        porDia,
        instruccion: d.instruccion || "",
        acompanamiento: String(d.acompanamiento || "").trim(),
        nota: String(d.nota || "").trim(),
        modoDeUso: sinPauta ? (cat[item.variantId]?.modo_de_uso || "") : "",
      };
    })
    .filter(Boolean);
  if (!productos.length) { console.warn("[protocolo-paciente] ninguna variante existe en Shopify", slug, Object.keys(variantes).length); return null; }

  return {
    slug,
    paciente: primerNombre(plan.nombre || plan.paciente?.name),
    ownerId: String(carrito.owner_id || ""),
    profesional,
    fecha: fechaLarga(carrito.created_at),
    notaGeneral: String(plan.nota || "").trim(),
    ultimaCompra: (plan.compras || []).length ? plan.compras[plan.compras.length - 1] : null,
    productos,
  };
}

// ── HTML ─────────────────────────────────────────────────────────────────────

function frase(p) {
  const momentos = momentosOrdenados(p.tomas);
  if (!momentos.length) {
    return p.modoDeUso ? esc(p.modoDeUso) : (p.instruccion ? esc(p.instruccion) : "Sigue la indicación de tu profesional.");
  }
  const partes = momentos.map((m, i) => {
    const n = p.tomas[m];
    // El primer momento lleva la unidad ("1 cápsula"); los demás, solo el número si es la misma unidad
    return `<b>${i === 0 ? unidades(n, p.unidad) : n}</b> ${ENFRASE[m] || `en ${etiquetaMomento(m).toLowerCase()}`}`;
  });
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1]}` : partes[0];
  const como = p.acompanamiento ? `, ${esc(p.acompanamiento.replace(/\.$/, "").toLowerCase())}` : "";
  return `Toma ${lista}${como}.`;
}

function tarjeta(p) {
  const pills = momentosOrdenados(p.tomas)
    .map((m) => `<span class="pill">${iconoDe(m)}${esc(etiquetaMomento(m))} · ${p.tomas[m]}</span>`)
    .join("");
  const descuento = p.lista > p.precio ? Math.round((1 - p.precio / p.lista) * 100) : 0;
  return `
  <article class="prod${p.quitado ? " off" : ""}" data-item="${p.clave}" data-nom="${esc(p.titulo)}" data-price="${pesos(p.precio)}" data-list="${pesos(p.lista)}" data-qty="${p.cantidad}" data-var="${p.variantId}" data-caps="${p.unidadesFrasco && p.porDia ? p.unidadesFrasco : ""}" data-dia="${p.porDia || ""}">
    <div class="head">
      <div class="ph">${p.imagen ? `<img src="${esc(p.imagen)}" alt="${esc(p.titulo)}">` : ""}</div>
      <div>
        <div class="quitado">Quitado de tu pedido</div>
        ${p.marca ? `<div class="brand">${esc(p.marca)}</div>` : ""}
        <h3>${esc(p.titulo)}</h3>
        ${p.presentacion ? `<div class="pres">${esc(p.presentacion)}</div>` : ""}
        <div class="price"><b>$${pesos(p.precio)}</b>${descuento ? `<s>$${pesos(p.lista)}</s><i>-${descuento}%</i>` : ""}</div>
      </div>
    </div>
    <div class="take">
      <div class="lbl">Cómo tomarlo</div>
      <p>${frase(p)}</p>
      ${pills ? `<div class="pills">${pills}</div>` : ""}
      ${p.nota ? `<p style="font-size:13px;color:var(--text-2)">${esc(p.nota)}</p>` : ""}
    </div>
    <div class="qty"><div class="step"><button type="button" class="menos" aria-label="Un frasco menos">−</button><output></output><button type="button" class="mas" aria-label="Un frasco más">+</button></div><div class="dur">Te alcanza para <b></b></div></div><p class="promo"></p>
    <button class="tog" type="button"><span class="rem">✕&nbsp; Quitar de mi pedido</span><span class="add">＋&nbsp; Agregar de nuevo</span></button>
  </article>`;
}

function tuDia(productos) {
  // momento → [{ clave, titulo, unidades, como }] en el orden habitual del día
  const porMomento = {};
  for (const p of productos) {
    for (const m of momentosOrdenados(p.tomas)) {
      (porMomento[m] ||= []).push(p);
    }
  }
  const orden = momentosOrdenados(Object.fromEntries(Object.keys(porMomento).map((m) => [m, 1])));
  if (!orden.length) return "";
  const slots = orden
    .map((m) => `
    <div class="slot" data-slot>
      <div class="when"><div class="ic">${iconoDe(m)}</div><b>${esc(etiquetaMomento(m))}</b></div>
      <ul>${porMomento[m]
        .map((p) => `
        <li data-p="${p.clave}"><span>${esc(p.titulo)}${p.acompanamiento ? `<small>${esc(p.acompanamiento)}</small>` : ""}</span><em>${esc(unidades(p.tomas[m], p.unidad))}</em></li>`)
        .join("")}
      </ul>
    </div>`)
    .join("");
  return `
  <h2>Tu día con el protocolo</h2>
  <p class="sub">Lo que te toca en cada momento.</p>
  <section class="day">${slots}
  </section>`;
}

export function htmlDeProtocolo(d) {
  const pro = d.profesional || {};
  const nombrePro = pro.nombre || "Tu profesional";
  const primerPro = primerNombre(nombrePro) || "Tu profesional";
  const titulo = `${nombrePro} te preparó tu protocolo`;
  const descripcion = "Qué tomar, cuándo y cómo. Revísalo y pide tus productos en VitaHub.";
  const imgOg = foto(pro.foto, 600) ? `${foto(pro.foto, 600)}&height=600&crop=center&format=jpg` : null;
  const iniciales = nombrePro.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const avatar = pro.foto
    ? `<img src="${esc(foto(pro.foto, 240))}" alt="${esc(nombrePro)}">`
    : esc(iniciales);

  return `<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex, nofollow">
<meta name="format-detection" content="telephone=no">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="VitaHub">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descripcion)}">
${imgOg ? `<meta property="og:image" content="${esc(imgOg)}">
<meta property="og:image:secure_url" content="${esc(imgOg)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="600">
<meta property="og:image:height" content="600">
<meta property="og:image:alt" content="${esc(nombrePro)}">` : ""}
<meta name="twitter:card" content="summary">
<meta name="description" content="${esc(descripcion)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@500;600;700&display=swap" rel="stylesheet">
<style>
${ESTILOS}
</style>
<style>
${ESTILOS_ESCRITORIO}
</style>
</head>
<body data-sref="${esc(d.ownerId)}" data-slug="${esc(d.slug)}" data-envio-gratis="${ENVIO_GRATIS_DESDE}">
<div class="page">

  <header class="top">
    ${LOGO_SVG}
    <div class="safe"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>Compra segura</div>
  </header>

  <section class="cover">
    <div class="eyebrow">Tu protocolo</div>
    <h1>${d.paciente ? `Hola, ${esc(d.paciente)}` : "Hola"}</h1>
    <p class="lead">${esc(primerPro)} preparó este protocolo para ti. Aquí está qué tomar, cuándo y cómo.</p>
    <div class="pro">
      <div class="av">${avatar}</div>
      <div>
        <b>${esc(nombrePro)}</b>
        <span>${esc([pro.especialidad, d.fecha].filter(Boolean).join(" · "))}</span>
      </div>
    </div>
  </section>
${d.ultimaCompra ? `
  <div class="hint" style="margin-top:12px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg><span>Compraste este protocolo el ${esc(fechaLarga(d.ultimaCompra.fecha))}${d.ultimaCompra.orden ? ` (pedido ${esc(d.ultimaCompra.orden)})` : ""}. Si ya se te acaba, puedes volver a pedirlo aquí.</span></div>` : ""}
${tuDia(d.productos)}

  <h2>Tus productos</h2>
  <p class="sub">Con las indicaciones de ${esc(primerPro)}.</p>
  <div class="hint"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg><span>Ajusta los frascos y quita lo que no quieras o ya tengas en casa.</span></div>
  <div class="prods">
${d.productos.map(tarjeta).join("\n")}
  </div>
${d.notaGeneral ? `
  <h2>Nota de ${esc(primerPro)}</h2>
  <section class="note">
    <p>${esc(d.notaGeneral)}</p>
    <span class="sig">${esc(nombrePro)}</span>
  </section>` : ""}

  <h2>Resumen</h2>
  <div class="cierre">
  <section class="sum">
    <div class="row"><span id="s-cuenta"></span><b id="s-lista"></b></div>
    <div class="row save"><span>Ahorro de hoy</span><b id="s-ahorro"></b></div>
    <div class="row paq"><span>Ahorro por paquete</span><b id="s-paquete"></b></div>
    <div class="row envio"><span>Envío</span><b id="s-envio"></b></div>
    <div class="tot"><span>Total</span><b id="s-total"></b></div>
    <p class="ship" id="s-falta"></p>
  </section>

  <div class="trust">
    <div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>Productos originales</div>
    <div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>Envío gratis desde $${ENVIO_GRATIS_DESDE} a todo México</div>
    <div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>Pagas en vitahub.mx, con compra segura</div>
  </div>
  </div>

  <p class="legal">Este protocolo es una recomendación personal de tu profesional de la salud. Los productos son suplementos alimenticios, no medicamentos. El consumo de estos productos es responsabilidad de quien los recomienda y de quien los usa.</p>
</div>

<div class="bar">
  <div class="in">
    <div class="t"><span><em id="b-envio"></em> · <b id="b-ahorro"></b></span><strong id="b-total"></strong></div>
    <a class="cta" id="cta" href="https://vitahub.mx/cart">${d.ultimaCompra ? "Volver a comprar" : "Comprar mi protocolo"} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
  </div>
</div>
<script>
${SCRIPT}
</script>
<script>
${SCRIPT_PLAN}
</script>
<script>
/* Aviso a Vitahub de que el paciente abrió su protocolo (se guarda en el sharecart del profesional) */
(function(){var h=location.hostname;if(h!=="cart.vitahub.mx"&&h!=="pro.vitahub.mx")return;
var slug=document.body.getAttribute("data-slug")||"";if(slug.length<12||!navigator.sendBeacon)return;
function av(e){try{navigator.sendBeacon("https://pro.vitahub.mx/api/protocolo/visto",slug+"|"+e)}catch(x){}}
av("visto");var c=document.getElementById("cta");if(c)c.addEventListener("click",function(){av("comprar")});})();
</script>
</body>
</html>`;
}
