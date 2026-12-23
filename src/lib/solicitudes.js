// Registro de las peticiones que los profesionales mandan (reposición de un producto sin stock,
// producto que no encuentran…) para poder seguirles la pista. Antes iban solo por correo y a una hoja
// de Google desde n8n. Se guarda "a mejor esfuerzo": si la tabla no existe o falla, la solicitud
// igual sale por correo (ver supabase/migrations/solicitudes.sql).
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const resend = new Resend(process.env.RESEND_API_KEY);

export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const limpio = (t, max) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export async function registrarSolicitud(fila) {
  try {
    const { error } = await supabase.from("solicitudes").insert([fila]);
    if (error) console.error("[solicitudes] no se guardó:", error.message);
  } catch (e) {
    console.error("[solicitudes] no se guardó:", e.message);
  }
}

const DESTINO_REPOSICION = () =>
  (process.env.SOLICITUD_REPOSICION_EMAIL || "guillermo@vitahub.mx,maxi@vitahub.mx,gio@vitahub.mx").split(",").map((s) => s.trim()).filter(Boolean);

/**
 * Un profesional pide la reposición de un producto sin stock. Guarda la solicitud y avisa al equipo.
 * `afiliado` = { shopify_customer_id, first_name, last_name, email }.
 */
export async function solicitarReposicion({ afiliado, producto_id, producto_titulo, variant_id, sku, vendor, origen }) {
  const nombre = limpio(`${afiliado?.first_name ?? ""} ${afiliado?.last_name ?? ""}`, 120) || afiliado?.email || "Un profesional";
  const email = afiliado?.email || null;
  const titulo = limpio(producto_titulo, 200) || `Producto ${producto_id}`;
  const cuando = new Date().toLocaleString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "short", timeStyle: "short" });

  await registrarSolicitud({
    tipo: "reposicion",
    afiliado_id: afiliado?.shopify_customer_id ? Number(afiliado.shopify_customer_id) : null,
    email,
    nombre,
    producto_id: String(producto_id),
    producto_titulo: titulo,
    datos: { variant_id: variant_id || null, sku: sku || null, vendor: vendor || null },
    origen: origen || "Vitahub Pro",
  });

  const { error } = await resend.emails.send({
    from: "Vitahub Pro <noreply@pro.vitahub.mx>",
    to: DESTINO_REPOSICION(),
    ...(email ? { replyTo: email } : {}),
    subject: "Solicitud de reposición",
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;padding:8px">
  <p>El profesional <strong>${esc(nombre)}</strong>${email ? ` (${esc(email)})` : ""} solicitó la reposición de un producto sin stock:</p>
  <p style="background:#f4f9fb;border-left:4px solid #2bb9b8;padding:12px 16px;font-size:16px"><strong>${esc(titulo)}</strong><br><span style="font-size:12px;color:#666">ID ${esc(producto_id)}${sku ? ` · SKU ${esc(sku)}` : ""}</span></p>
  <p style="color:#888;font-size:12px">${esc(cuando)} · desde ${esc(origen || "Vitahub Pro")}</p>
</div>`,
    text: `El profesional ${nombre} (${email || "sin correo"}) solicitó la reposición de "${titulo}" (ID ${producto_id}) el ${cuando}.`,
    tags: [{ name: "flujo", value: "solicitud_reposicion" }],
  });
  if (error) throw new Error(`Resend: ${error.message ?? JSON.stringify(error)}`);
}
