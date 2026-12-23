// POST /api/protocolo/visto   (cuerpo de texto: "<slug>|visto" o "<slug>|comprar")
//
// La página del paciente (pro.vitahub.mx/cart/<slug>) avisa aquí cuando se abre y cuando toca
// "Comprar". Se anota en el sharecart del que nació el plan (planes_paciente.origen_token):
// visto_at / visto_ultimo_at / visto_n / comprar_clic_at. Sin sesión: el slug es la llave.
// Siempre responde 204: es un aviso de fondo (sendBeacon) y no debe estorbar a la página.

import { createClient } from "@supabase/supabase-js";

// Cliente de servicio, no el de `@/lib/supabase`: ese usa la clave publicable, y con ella
// `planes_paciente` devuelve cero filas (tiene RLS sin política de lectura). El plan salía
// siempre null y esta ruta terminaba sin anotar nada, así que ningún protocolo registró
// apertura. La clave no se expone: esto corre solo en el servidor.
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VISITA_NUEVA_MIN = 30; // recargar o volver a abrir antes de esto no cuenta como otra visita

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type" };
const fin = () => new Response(null, { status: 204, headers: CORS });

export async function OPTIONS() { return fin(); }

export async function POST(req) {
  try {
    const [slug, evento] = String(await req.text()).trim().slice(0, 80).split("|");
    if (!/^[A-Za-z0-9]{12,40}$/.test(slug || "") || !["visto", "comprar"].includes(evento)) return fin();

    const { data: plan } = await supabase.from("planes_paciente").select("origen_token").eq("slug", slug).maybeSingle();
    if (!plan?.origen_token) return fin(); // no es un plan nuestro (p. ej. páginas de recompra)

    const { data: c } = await supabase
      .from("sharecarts")
      .select("visto_at, visto_ultimo_at, visto_n, comprar_clic_at")
      .eq("token", plan.origen_token)
      .maybeSingle();
    if (!c) return fin();

    const ahora = new Date();
    const cambios = {};
    if (evento === "visto") {
      const ultimo = c.visto_ultimo_at ? new Date(c.visto_ultimo_at).getTime() : 0;
      if (!c.visto_at) cambios.visto_at = ahora.toISOString();
      if (ahora.getTime() - ultimo > VISITA_NUEVA_MIN * 60000) {
        cambios.visto_n = (c.visto_n || 0) + 1;
        cambios.visto_ultimo_at = ahora.toISOString();
      }
    } else if (!c.comprar_clic_at) {
      cambios.comprar_clic_at = ahora.toISOString();
      if (!c.visto_at) cambios.visto_at = ahora.toISOString();
    }
    if (Object.keys(cambios).length) {
      const { error } = await supabase.from("sharecarts").update(cambios).eq("token", plan.origen_token);
      if (error) console.error("[protocolo/visto]", error.message);
    }
  } catch (err) {
    console.error("[protocolo/visto]", err?.message);
  }
  return fin();
}
