// POST /api/solicitud-producto
//
// "¿Hay algún suplemento que no encuentras?": el formulario del pie de vitahub.mx, que solo ven los
// profesionales con sesión en la tienda. Antes el navegador llamaba a un flujo de n8n que mandaba el
// correo a María; ahora el aviso sale desde aquí, con Resend, igual que el resto de los correos de Pro.
//
// Body: { customer_email, customer_name, product_request }   (los nombres del payload viejo, a propósito:
// así el cambio en la tienda es solo la URL).
//
// Pública porque la llama el navegador desde vitahub.mx, donde no hay sesión de Pro. Se protege con:
//   · el correo tiene que ser de un afiliado activo (afiliadoPorCorreo), así no sirve para mandar spam
//   · límite por correo y por IP, y tope de largo en el texto
//   · todo lo que va al correo se escapa
// Destino: SOLICITUD_PRODUCTO_EMAIL, separados por coma (por defecto María, Maxi y Gio).
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { afiliadoPorCorreo } from "@/lib/proLoginCode";
import { registrarSolicitud } from "@/lib/solicitudes";

export const runtime = "nodejs";

const resend = new Resend(process.env.RESEND_API_KEY);
const DESTINO = () => (process.env.SOLICITUD_PRODUCTO_EMAIL || "maria@vitahub.mx,maxi@vitahub.mx,gio@vitahub.mx").split(",").map((s) => s.trim()).filter(Boolean);

const CORS = {
  "Access-Control-Allow-Origin": "https://vitahub.mx",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const responder = (json, status = 200) => NextResponse.json(json, { status, headers: CORS });

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

// Un freno, no una cuenta exacta: vive en la memoria de cada instancia
const usos = new Map(); // clave → { hora, n }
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

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const limpio = (t, max) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export async function POST(req) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = limpio(body?.customer_email, 120).toLowerCase();
    const producto = limpio(body?.product_request, 200);
    if (!producto) return responder({ ok: false, error: "Escribe el nombre del producto." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return responder({ ok: false, error: "No pudimos identificar tu cuenta." }, 400);

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip";
    if (!permitir(`ip:${ip}`, 20) || !permitir(`correo:${email}`, 5)) {
      return responder({ ok: false, error: "Ya mandaste varias solicitudes. Intenta más tarde." }, 429);
    }

    const afiliado = await afiliadoPorCorreo(email);
    if (!afiliado) return responder({ ok: false, error: "No pudimos identificar tu cuenta." }, 403);

    // El nombre sale de nuestra base, no de lo que mande el navegador
    const nombre = limpio(`${afiliado.first_name ?? ""} ${afiliado.last_name ?? ""}`, 120) || limpio(body?.customer_name, 120) || email;

    await registrarSolicitud({
      tipo: "producto",
      afiliado_id: afiliado.shopify_customer_id ? Number(afiliado.shopify_customer_id) : null,
      email,
      nombre,
      producto_titulo: producto,
      origen: "Tienda · pie de página",
    });

    const { error } = await resend.emails.send({
      from: "Vitahub Pro <noreply@pro.vitahub.mx>",
      to: DESTINO(),
      replyTo: email,
      subject: "Solicitud de producto de un afiliado",
      html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;padding:8px">
  <p>El afiliado <strong>${esc(nombre)}</strong> (${esc(email)}) solicita que tengamos en el sitio este producto:</p>
  <p style="background:#f4f9fb;border-left:4px solid #2bb9b8;padding:12px 16px;font-size:16px"><strong>${esc(producto)}</strong></p>
  <p style="color:#888;font-size:12px">Respondiendo este correo le escribes directo a ${esc(nombre)}.</p>
</div>`,
      text: `El afiliado ${nombre} (${email}) solicita que tengamos en el sitio este producto: ${producto}`,
      tags: [{ name: "flujo", value: "solicitud_producto" }],
    });
    if (error) throw new Error(`Resend: ${error.message ?? JSON.stringify(error)}`);

    return responder({ ok: true });
  } catch (err) {
    console.error("[solicitud-producto]", err?.message);
    return responder({ ok: false, error: "No pudimos enviar tu solicitud. Intenta de nuevo más tarde." }, 500);
  }
}
