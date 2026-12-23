// Correos de una cita pagada: uno al profesional (nueva cita) y otro al paciente (confirmación).
// Reemplazan al flujo "mail booking" de n8n (Gmail). Van por Resend.
import { Resend } from "resend";
import { esc } from "@/lib/solicitudes";

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM = "Vitahub Reservas <noreply@pro.vitahub.mx>";

const cuando = (d) =>
  d.fecha_local ? `${d.fecha_local}, ${d.hora_local} a ${d.hora_fin_local} hs (hora de Ciudad de México)` : d.starts_at;

const fila = (etq, val, primera) =>
  `<tr><td style="padding:6px 0;${primera ? "" : "border-top:1px solid #dce6f5;"}"><span style="color:#888;font-size:13px">${etq}</span><br><strong style="color:#1b3f7a;font-size:15px">${val}</strong></td></tr>`;

function marco(titulo, subtitulo, cuerpo, extra) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:40px 0"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08)">
<tr><td style="background:#1b3f7a;padding:32px;text-align:center"><h1 style="color:#fff;margin:0;font-size:22px">${titulo}</h1><p style="color:#a8bfdf;margin:8px 0 0;font-size:14px">${subtitulo}</p></td></tr>
<tr><td style="padding:32px">${cuerpo}</td></tr>
${extra || ""}
<tr><td style="background:#f4f6f9;padding:20px;text-align:center;border-top:1px solid #e8ecf2"><p style="color:#aaa;font-size:12px;margin:0">© Vitahub · <a href="https://vitahub.mx" style="color:#1b3f7a;text-decoration:none">vitahub.mx</a></p></td></tr>
</table></td></tr></table></body></html>`;
}

const botonMeet = (link) =>
  `<tr><td style="padding:0 32px 24px"><a href="${esc(link)}" style="display:inline-block;background:#1b3f7a;color:#fff;text-decoration:none;font-size:14px;font-weight:bold;padding:12px 24px;border-radius:10px">🎥 Unirse por Google Meet</a></td></tr>`;

/** `d` es el mismo cuerpo que antes se mandaba a n8n. Devuelve { afiliado, cliente } con el resultado de cada envío. */
export async function enviarCorreosCita(d) {
  const out = {};

  if (d.affiliate_email) {
    const cuerpo = `<p style="color:#333;font-size:16px;margin:0 0 24px">Hola <strong>${esc(d.affiliate_name)}</strong>, tienes una nueva cita confirmada y pagada.</p>
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4ff;border-radius:12px;padding:24px;margin-bottom:24px">
${fila("Servicio", esc(d.service_name), true)}
${fila("Cliente", esc(d.client_name))}
${fila("Fecha y hora", esc(cuando(d)))}
${fila("Duración", `${esc(d.duration_minutes)} minutos`)}
${fila("Contacto del cliente", `${esc(d.client_name)}</strong><br><span style="color:#555;font-size:13px;font-weight:normal">✉️ ${esc(d.client_email)}${d.client_phone ? `<br>📱 ${esc(d.client_phone)}` : ""}</span><strong>`)}
</table>
<p style="color:#666;font-size:13px;margin:0">El pago fue procesado correctamente. Esta cita ya suma a tus ganancias en Vitahub Pro.</p>`;
    const r = await resend.emails.send({
      from: FROM,
      to: d.affiliate_email,
      ...(d.client_email ? { replyTo: d.client_email } : {}),
      subject: "Nueva cita agendada 📅",
      html: marco("📅 Nueva cita agendada", "Vitahub · Panel de afiliados", cuerpo, d.meet_link ? botonMeet(d.meet_link) : ""),
      tags: [{ name: "flujo", value: "cita_afiliado" }],
    });
    out.afiliado = r.error ? { error: r.error.message ?? String(r.error) } : { ok: true };
  }

  if (d.client_email) {
    const cuerpo = `<p style="color:#333;font-size:16px;margin:0 0 24px">Hola <strong>${esc(d.client_name)}</strong>, tu reserva fue procesada exitosamente. 🎉</p>
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4ff;border-radius:12px;padding:24px;margin-bottom:24px">
${fila("Servicio", esc(d.service_name), true)}
${fila("Especialista", esc(d.affiliate_name))}
${fila("Fecha y hora", esc(cuando(d)))}
${fila("Duración", `${esc(d.duration_minutes)} minutos`)}
</table>
<p style="color:#666;font-size:13px;margin:0 0 20px">Si tienes alguna consulta, responde este correo o contacta directamente a tu especialista.</p>
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f4ff;border-radius:12px;padding:16px"><tr><td>
<p style="color:#888;font-size:12px;margin:0 0 6px">Tu especialista</p>
<p style="color:#1b3f7a;font-size:14px;font-weight:bold;margin:0 0 4px">${esc(d.affiliate_name)}</p>
${d.affiliate_email ? `<p style="color:#555;font-size:13px;margin:2px 0">✉️ ${esc(d.affiliate_email)}</p>` : ""}
${d.affiliate_phone ? `<p style="color:#555;font-size:13px;margin:2px 0">📱 ${esc(d.affiliate_phone)}</p>` : ""}
</td></tr></table>`;
    const extra = d.meet_link
      ? botonMeet(d.meet_link)
      : `<tr><td style="padding:0 32px 24px"><div style="border-left:4px solid #f59e0b;padding:12px 16px;background:#fffbeb;border-radius:0 8px 8px 0"><p style="color:#92400e;font-size:13px;margin:0">⚠️ Tu especialista te confirmará por correo o WhatsApp el medio de la consulta (videollamada o presencial).</p></div></td></tr>`;
    const r = await resend.emails.send({
      from: FROM,
      to: d.client_email,
      ...(d.affiliate_email ? { replyTo: d.affiliate_email } : {}),
      subject: "¡Tu cita está confirmada! ✅",
      html: marco("✅ Cita confirmada", "Vitahub · Sistema de reservas", cuerpo, extra),
      tags: [{ name: "flujo", value: "cita_cliente" }],
    });
    out.cliente = r.error ? { error: r.error.message ?? String(r.error) } : { ok: true };
  }
  return out;
}
