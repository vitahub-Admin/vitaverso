// Anota en el plan del paciente (planes_paciente.compras) cada orden pagada de uno de sus sharecarts.
//
// Lo llama el webhook de Shopify cuando una orden pagada trae el atributo share_cart. Si ese
// sharecart nació de un plan (sharecarts.extra.plan_slug), la compra se agrega al historial del
// plan. Es idempotente por orden: Shopify reintenta y manda orders/paid y orders/updated.
// Nunca debe romper el webhook, así que quien lo llama lo hace sin esperar y captura el error.

// Cliente de servicio, no el de `@/lib/supabase`: con la clave publicable `planes_paciente`
// devuelve cero filas (RLS sin política de lectura), así que la compra nunca llegaba a anotarse.
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

export async function registrarCompraEnPlan({ shareCart, orderId, orderName, fecha, items, total }) {
  if (!shareCart) return { registrada: false };

  const { data: carrito } = await supabase.from("sharecarts").select("extra").eq("token", shareCart).maybeSingle();
  const slug = carrito?.extra?.plan_slug;
  if (!slug) return { registrada: false }; // sharecart normal del armador, no viene de un plan

  const { data: plan } = await supabase
    .from("planes_paciente")
    .select("compras, ultimo_token, updated_at")
    .eq("slug", slug)
    .maybeSingle();
  if (!plan) return { registrada: false };

  const compras = Array.isArray(plan.compras) ? plan.compras : [];
  if (compras.some((c) => String(c.orden_id) === String(orderId))) return { registrada: false, yaEstaba: true };

  compras.push({
    token: shareCart,
    orden_id: orderId,
    orden: orderName || null,
    fecha: fecha || new Date().toISOString(),
    items: items || [],
    total: Number(total) || 0,
  });

  const cambios = { compras };
  // Ese link ya se pagó: la próxima compra genera un sharecart nuevo
  if (plan.ultimo_token === shareCart) Object.assign(cambios, { ultimo_token: null, ultimo_hash: null });

  const { error } = await supabase.from("planes_paciente").update(cambios).eq("slug", slug);
  if (error) throw new Error(error.message);
  return { registrada: true, slug };
}
