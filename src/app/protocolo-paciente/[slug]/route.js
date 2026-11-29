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

export async function GET(_req, { params }) {
  const { slug } = await params;
  try {
    const datos = await cargarProtocolo(slug);
    if (!datos) return vacia(404);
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
