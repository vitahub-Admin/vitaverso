import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { resolveCustomerId, unauthorized } from '@/lib/customerAppAuth';
import { Resend } from 'resend';
import { CODE_TTL_MIN } from '@/lib/customerAppAccount';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

const resend = new Resend(process.env.RESEND_API_KEY);

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

const escaparHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function POST(req) {
  try {
    const customerIdNum = await resolveCustomerId(req);
    if (!customerIdNum) return unauthorized();

    const { data: affiliate, error } = await supabase
      .from('affiliates')
      .select('email, first_name, email_verified, verify_code, verify_code_expires_at')
      .eq('shopify_customer_id', customerIdNum)
      .single();

    if (error || !affiliate) return NextResponse.json({ ok: false, error: 'Afiliado no encontrado' }, { status: 404 });
    if (affiliate.email_verified) return NextResponse.json({ ok: false, error: 'La cuenta ya está verificada' }, { status: 400 });

    // Si ya tiene un código vigente se reenvía el mismo (con 15 minutos más): antes cada
    // pedido generaba uno nuevo y el profesional escribía el del primer correo, que ya no valía.
    const vigente = affiliate.verify_code && new Date(affiliate.verify_code_expires_at) > new Date();
    const code    = vigente ? affiliate.verify_code : generateCode();
    const expires = new Date(Date.now() + CODE_TTL_MIN * 60 * 1000).toISOString();

    const { error: errGuardar } = await supabase
      .from('affiliates')
      .update({ verify_code: code, verify_code_expires_at: expires })
      .eq('shopify_customer_id', customerIdNum);
    if (errGuardar) throw new Error(errGuardar.message);

    const nombre = escaparHtml(String(affiliate.first_name || '').trim().split(/\s+/)[0]);

    // Mismo formato que el código de login (lib/proLoginCode): el código va en el asunto y hay
    // versión en texto plano; con asunto genérico y solo HTML, Hotmail lo mandaba a no deseados.
    const { error: errEnvio } = await resend.emails.send({
      from: 'Vitahub Pro <noreply@pro.vitahub.mx>',
      to: affiliate.email,
      subject: `${code} es tu código para verificar tu correo en Vitahub Pro`,
      html: `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px;background:#f9f9f9;border-radius:12px">
          <img src="https://pro.vitahub.mx/LOGO.png" alt="Vitahub Pro" width="137" height="40" style="display:block;border:0;height:40px;width:auto;margin-bottom:24px" />
          <h2 style="color:#1b3f7a;margin:0 0 8px">${nombre ? `Hola, ${nombre}` : 'Verifica tu correo'}</h2>
          <p style="color:#555;margin:0 0 24px">Escribe este código en la app Vitahub Pro para confirmar tu correo:</p>
          <div style="background:#1b3f7a;color:#fff;font-size:32px;font-weight:bold;letter-spacing:8px;text-align:center;padding:20px;border-radius:10px">
            ${code}
          </div>
          <p style="color:#999;font-size:12px;margin-top:24px">
            El código vence en ${CODE_TTL_MIN} minutos. Si pides otro antes, te llega este mismo. Si no lo pediste, ignora este mensaje.
          </p>
        </div>
      `,
      text: `Tu código para verificar tu correo en Vitahub Pro es ${code}. Vence en ${CODE_TTL_MIN} minutos.`,
      // Para poder separar las métricas por tipo de envío: sin esto, en Resend
      // los tres flujos se ven como un solo montón.
      tags: [{ name: 'flujo', value: 'verificacion' }],
    });
    if (errEnvio) throw new Error(`Resend: ${errEnvio.message ?? JSON.stringify(errEnvio)}`);

    return NextResponse.json({ ok: true, message: 'Código enviado al email registrado' });
  } catch (err) {
    console.error('❌ verify/request:', err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
