/**
 * POST /api/restock-request
 *
 * El especialista pide la reposición de un producto sin stock desde el armador.
 * Guarda la solicitud (tabla `solicitudes`) y avisa al equipo por correo (Resend).
 *
 * Body: { product_id, product_title, variant_id?, sku? }
 *
 * La identidad del especialista NO viene del body: se resuelve de la sesión,
 * igual que en /api/favoritos. Así el dato de demanda no es falsificable y el
 * front no necesita conocer la URL del webhook.
 */

import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveCustomerId, unauthorized } from "@/lib/customerAppAuth";
import { solicitarReposicion } from "@/lib/solicitudes";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

export async function POST(req) {
  try {
    const customerId = await resolveCustomerId(req);
    if (!customerId) return unauthorized();

    const { product_id, product_title, variant_id, sku, seccion } = await req.json();
    if (!product_id) {
      return NextResponse.json({ ok: false, error: "product_id requerido" }, { status: 400 });
    }

    // Datos del especialista para que el equipo sepa quién lo pide
    const { data: aff } = await supabase
      .from("affiliates")
      .select("first_name, last_name, email")
      .eq("shopify_customer_id", Number(customerId))
      .maybeSingle();

    if (!aff?.email) {
      return NextResponse.json({ ok: false, error: "No pudimos identificar tu cuenta" }, { status: 403 });
    }
    await solicitarReposicion({
      afiliado: { shopify_customer_id: customerId, ...aff },
      producto_id: product_id,
      producto_titulo: product_title,
      variant_id,
      sku,
      origen: seccion ? `Vitahub Pro · ${seccion}` : "Vitahub Pro",
    });

    return NextResponse.json({ ok: true });

  } catch (err) {
    console.error("[restock-request]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
