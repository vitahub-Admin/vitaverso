// POST /api/solicitud-reposicion
//
// Botón "Solicitar reposición" de las tarjetas de producto de vitahub.mx (solo lo ven los profesionales
// con sesión y un producto sin stock). Reemplaza al flujo "solicitud de repo" de n8n: guarda la solicitud
// y avisa al equipo por Resend. Misma protección que /api/solicitud-producto (afiliado activo, límites).
//
// Body (el payload viejo): { product_id, product_title, variant_id, sku, vendor, customer_email, customer_name, origen }
import { NextResponse } from "next/server";
import { afiliadoPorCorreo } from "@/lib/proLoginCode";
import { solicitarReposicion, limpio } from "@/lib/solicitudes";

export const runtime = "nodejs";

const CORS = {
  "Access-Control-Allow-Origin": "https://vitahub.mx",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const responder = (json, status = 200) => NextResponse.json(json, { status, headers: CORS });

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const usos = new Map();
function permitir(clave, max) {
  const hora = Math.floor(Date.now() / 3_600_000);
  const u = usos.get(clave);
  if (!u || u.hora !== hora) {
    if (usos.size > 5000) usos.clear();
    usos.set(clave, { hora, n: 1 });
    return true;
  }
  if (u.n >= max) return false;
  u.n++;
  return true;
}

export async function POST(req) {
  try {
    const b = await req.json().catch(() => ({}));
    const email = limpio(b?.customer_email, 120).toLowerCase();
    const productoId = limpio(b?.product_id, 40);
    if (!productoId) return responder({ ok: false, error: "Falta el producto." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return responder({ ok: false, error: "No pudimos identificar tu cuenta." }, 400);

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip";
    if (!permitir(`ip:${ip}`, 60) || !permitir(`correo:${email}`, 30)) {
      return responder({ ok: false, error: "Ya mandaste varias solicitudes. Intenta más tarde." }, 429);
    }

    const afiliado = await afiliadoPorCorreo(email);
    if (!afiliado) return responder({ ok: false, error: "No pudimos identificar tu cuenta." }, 403);

    await solicitarReposicion({
      afiliado: { ...afiliado, email },
      producto_id: productoId,
      producto_titulo: b?.product_title,
      variant_id: limpio(b?.variant_id, 40) || null,
      sku: limpio(b?.sku, 80) || null,
      vendor: limpio(b?.vendor, 80) || null,
      origen: "Tienda · tarjeta de producto",
    });
    return responder({ ok: true });
  } catch (err) {
    console.error("[solicitud-reposicion]", err?.message);
    return responder({ ok: false, error: "No pudimos enviar tu solicitud. Intenta de nuevo más tarde." }, 500);
  }
}
