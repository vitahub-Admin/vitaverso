// GET /protocolo-paciente/<slug>  (y cart.vitahub.mx/<slug> o pro.vitahub.mx/cart/<slug>, ver next.config.mjs)
//
// La página del plan que recibe el paciente. Devuelve HTML completo (el diseño y el JavaScript
// de María y Guille van tal cual, ver src/lib/protocoloPaciente.js), con los datos del plan
// (tabla planes_paciente) y precio, precio tachado y foto leídos de Shopify en el momento.
//
// No hay sesión: el slug de 16 caracteres al azar actúa como llave.

import { cargarProtocolo, htmlDeProtocolo } from "@/lib/protocoloPaciente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CABECERAS = {
  "Content-Type": "text/html; charset=utf-8",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

// Portada en blanco (como la del placeholder) para cualquier cosa que no sea un plan
const vacia = (status) =>
  new Response("<!doctype html><meta charset=\"utf-8\"><meta name=\"robots\" content=\"noindex\"><title>VitaHub</title>", {
    status,
    headers: CABECERAS,
  });

// Páginas de recompra de María: HTML fijos que viven en el proyecto "cart-placeholder". Si el slug no
// es un plan nuestro, se sirven desde allá (rewrite: la URL del paciente no cambia). Solo slugs de 16
// caracteres al azar, igual que los nuestros: nada más sale de aquí hacia el otro proyecto.
const ORIGEN_RECOMPRA = "https://cart-placeholder.vercel.app";
const SLUG_RECOMPRA = /^[A-Za-z0-9_-]{16}$/;

async function paginaDeRecompra(slug) {
  if (!SLUG_RECOMPRA.test(slug)) return null;
  try {
    const r = await fetch(`${ORIGEN_RECOMPRA}/${slug}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok || !(r.headers.get("content-type") || "").includes("text/html")) return null;
    return new Response(await r.text(), {
      headers: { ...CABECERAS, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
    });
  } catch (err) {
    console.error("[protocolo-paciente] recompra", slug, err?.message);
    return null;
  }
}

export async function GET(_req, { params }) {
  const { slug } = await params;
  try {
    const datos = await cargarProtocolo(slug);
    if (!datos) return (await paginaDeRecompra(slug)) || vacia(404);
    return new Response(htmlDeProtocolo(datos), {
      headers: {
        ...CABECERAS,
        // Los precios cambian: se renueva cada minuto en el borde, no en cada visita
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (err) {
    console.error("[protocolo-paciente]", slug, err?.message);
    return vacia(500);
  }
}
