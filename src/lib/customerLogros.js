// Logros (insignias) del paciente de la app de clientes.
// La lista vive en la tabla customer_app_logros y lo ganado en customer_app_logros_ganados
// (supabase/migrations/customer_app_logros.sql). Agregar un logro = un INSERT, sin release.
//
// Todo se calcula desde el historial real del servidor (supplement_intake), así que:
//   · son retroactivos — quien ya venía marcando recibe lo que le tocaba;
//   · no se pierden al cambiar de teléfono;
//   · el profesional los puede consultar (la vista customer_app_logros_vista ya los une
//     con specialist_shopify_id).
//
// Se otorgan en cada toma, desde /api/customer-app/intake. Sin cron y sin script a mano.
//
// Ojo, limitación conocida y compartida con la racha y el calendario: los días pasados se
// evalúan contra los suplementos que el paciente tiene HOY en seguimiento. Si quitó uno, los
// días viejos se recalculan sin él.
import { supabase, mxDate, addDays, diffDays } from "@/lib/customerSupplements";
import { seguimiento, marcas } from "@/lib/tomasCliente";
import { agruparMarcas, evaluarDia } from "@/lib/tomas";

const CACHE_MS = 5 * 60 * 1000;
const HISTORIAL_MAX_DIAS = 730; // tope del recorrido día a día (2 años)
const ADHERENCIA_DIAS = 30;
const DIAS_POR_MES = 30;

let cache = { at: 0, logros: [] };

/**
 * De cada medida al número que le toca. Agregar una medida nueva es agregar una línea acá
 * (back, nunca la app). Lo que no esté en esta tabla se muestra bloqueado y no se otorga.
 * Ver el encabezado del SQL para qué significa cada una.
 */
const MEDIDAS = {
  racha: (d) => d.mejorRacha,
  tomas: (d) => d.tomas,
  dias: (d) => d.dias,
  perfectos: (d) => d.perfectos,
  meses: (d) => d.meses,
  recompras: (d) => d.recompras,
  terminados: (d) => d.terminados,
  adherencia: (d) => d.adherencia,
};

/** Medidas que se otorgan solas (para validar en el admin). */
export const NOMBRES_MEDIDAS = Object.keys(MEDIDAS);

/** Tras editar la lista desde el admin: esta instancia la relee ya (las demás, en ≤5 min). */
export function olvidarDefiniciones() {
  cache = { at: 0, logros: [] };
}

/** La lista activa, en orden. Caché de 5 min: se edita en Supabase y entra sola. */
export async function definiciones() {
  if (Date.now() - cache.at < CACHE_MS) return cache.logros;
  const { data, error } = await supabase
    .from("customer_app_logros")
    .select("slug, nombre, detalle, icono, color, medida, meta, orden, festejar")
    .eq("activo", true)
    .order("orden", { ascending: true });
  // Sin tabla (todavía no se corrió el SQL) o error: la app sigue andando, sin logros
  if (error) console.error("[customerLogros] definiciones:", error.message);
  cache = { at: Date.now(), logros: error ? [] : data ?? [] };
  return cache.logros;
}

// ── Las medidas ──────────────────────────────────────────────────────────────

// Pedidos del cliente en Shopify. recompras = los que vinieron después del primero.
async function contarPedidos(userId) {
  const { data: u } = await supabase
    .from("customer_app_users").select("shopify_customer_id").eq("id", userId).maybeSingle();
  const cid = u?.shopify_customer_id;
  if (!cid) return 0;
  const { count } = await supabase
    .from("orders").select("order_id", { count: "exact", head: true }).eq("customer_id", cid);
  return Math.max(0, (count ?? 0) - 1);
}

// Ciclos que llegaron a su fecha de fin (sin filtrar por activo: un protocolo terminado
// puede haberse pausado o quitado después y igual se terminó).
async function contarTerminados(userId, hoy) {
  const { count } = await supabase
    .from("supplement_tracking").select("shopify_variant_id", { count: "exact", head: true })
    .eq("user_id", userId).not("end_date", "is", null).lt("end_date", hoy);
  return count ?? 0;
}

/**
 * Todas las medidas de un paciente en una pasada sobre su historial.
 * `racha` (la actual, que ya calculó el endpoint) se usa tal cual; `mejorRacha` sale del
 * historial completo, porque cortar una racha no quita la insignia ya ganada.
 */
export async function medidasDe(userId, { hoy = mxDate(), racha = null, necesita = null } = {}) {
  const pide = (m) => !necesita || necesita.has(m);
  const d = {
    racha: racha ?? 0, mejorRacha: racha ?? 0, tomas: 0, dias: 0,
    perfectos: 0, meses: 0, recompras: 0, terminados: 0, adherencia: 0,
  };

  const [rows, intakes] = await Promise.all([
    seguimiento(userId),
    marcas(userId, addDays(hoy, -HISTORIAL_MAX_DIAS)),
  ]);

  d.tomas = intakes.length;
  const diasConMarca = new Set(intakes.map((i) => String(i.taken_date)));
  d.dias = diasConMarca.size;

  if (intakes.length && pide("meses")) {
    const primera = [...diasConMarca].sort()[0];
    d.meses = Math.max(0, Math.floor(diffDays(primera, hoy) / DIAS_POR_MES));
  }

  // Recorrido día a día: mejor racha, días perfectos y adherencia de los últimos 30
  if (rows.length && (pide("racha") || pide("perfectos") || pide("adherencia"))) {
    const porDia = agruparMarcas(intakes);
    const inicios = rows.map((r) => r.start_date).filter(Boolean).sort();
    const desdeMarcas = [...diasConMarca].sort()[0];
    let desde = inicios[0] ?? desdeMarcas ?? hoy;
    if (desdeMarcas && desdeMarcas < desde) desde = desdeMarcas;
    const tope = addDays(hoy, -HISTORIAL_MAX_DIAS);
    if (desde < tope) desde = tope;

    const desdeAdherencia = addDays(hoy, -ADHERENCIA_DIAS);
    let req = 0;
    let done = 0;
    let corrida = 0;
    for (let day = desde; day <= hoy; day = addDays(day, 1)) {
      const e = evaluarDia(rows, porDia.get(day), day);
      // Día sin suplementos en seguimiento: ni suma ni corta
      if (!e) continue;
      if (e.done >= e.req) {
        d.perfectos++;
        corrida++;
        if (corrida > d.mejorRacha) d.mejorRacha = corrida;
      } else if (day !== hoy) {
        // Hoy todavía está en curso: no corta la racha ni baja el porcentaje
        corrida = 0;
      }
      if (day !== hoy && day >= desdeAdherencia) {
        req += e.req;
        done += e.done;
      }
    }
    d.adherencia = req ? Math.round((done / req) * 100) : 0;
  }

  if (pide("recompras")) d.recompras = await contarPedidos(userId);
  if (pide("terminados")) d.terminados = await contarTerminados(userId, hoy);

  return d;
}

// ── Otorgar ──────────────────────────────────────────────────────────────────

function valorDe(logro, d) {
  const fn = MEDIDAS[logro.medida];
  return fn ? Number(fn(d) ?? 0) : null;
}

async function ganados(userId) {
  const { data, error } = await supabase
    .from("customer_app_logros_ganados")
    .select("logro_slug, valor, earned_at, festejado_at")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/**
 * Otorga lo que corresponda. Devuelve SOLO los recién ganados, con su definición completa
 * (para que la app pueda festejar).
 * `previos` y `medidas` se pueden pasar ya calculados para no repetir consultas.
 */
async function otorgar(userId, { hoy, racha, previos = null, medidas = null }) {
  const defs = (await definiciones()).filter((l) => MEDIDAS[l.medida]);
  if (!defs.length) return [];

  const yaTiene = new Set((previos ?? (await ganados(userId))).map((g) => g.logro_slug));
  const pendientes = defs.filter((l) => !yaTiene.has(l.slug));
  if (!pendientes.length) return [];

  const d = medidas ?? (await medidasDe(userId, { hoy, racha, necesita: new Set(pendientes.map((l) => l.medida)) }));

  const nuevos = pendientes
    .map((l) => ({ logro: l, valor: valorDe(l, d) }))
    .filter(({ logro, valor }) => valor != null && valor >= Number(logro.meta));
  if (!nuevos.length) return [];

  const { error } = await supabase.from("customer_app_logros_ganados").insert(
    nuevos.map(({ logro, valor }) => ({ user_id: userId, logro_slug: logro.slug, valor }))
  );
  // 23505: carrera entre dos pedidos (doble toque, cola offline) — ya estaba otorgado
  if (error && error.code !== "23505") throw new Error(error.message);

  return nuevos.map(({ logro, valor }) => ({ ...logro, valor, earned_at: new Date().toISOString() }));
}

/**
 * Como otorgar(), pero nunca tira: si algo falla devuelve [] y la toma se guarda igual.
 * Es lo que llama /api/customer-app/intake en cada marca.
 */
export async function evaluarLogros(userId, opciones = {}) {
  try {
    return await otorgar(userId, { hoy: mxDate(), racha: null, ...opciones });
  } catch (err) {
    console.error("[customerLogros] evaluarLogros:", err.message);
    return [];
  }
}

// ── Para la pantalla de Logros ───────────────────────────────────────────────

/**
 * Lista completa para la pantalla, otorgando de paso lo que corresponda (así el paciente ve
 * al entrar lo que ya tenía ganado por historial, sin esperar a su próxima toma).
 *
 * { tomas, racha, mejorRacha, logros: [{ …definición, ganado, valor, progreso, festejar }] }
 * `ganado` = fecha ISO o null. `progreso` = 0..1 (0 si la medida no se mide sola).
 */
export async function logrosDe(userId, { hoy = mxDate(), racha = null } = {}) {
  const [defs, previos] = await Promise.all([definiciones(), ganados(userId)]);
  const d = await medidasDe(userId, { hoy, racha });

  // Una sola pasada de medidas para otorgar y para armar la lista
  const nuevos = await otorgar(userId, { hoy, racha, previos, medidas: d }).catch((err) => {
    console.error("[customerLogros] logrosDe/otorgar:", err.message);
    return [];
  });
  const porSlug = Object.fromEntries(
    [...previos, ...nuevos.map((l) => ({ logro_slug: l.slug, valor: l.valor, earned_at: l.earned_at }))]
      .map((g) => [g.logro_slug, g])
  );

  return {
    tomas: d.tomas,
    racha: d.racha,
    mejorRacha: d.mejorRacha,
    logros: defs.map((l) => {
      const g = porSlug[l.slug];
      const valor = valorDe(l, d);
      const meta = Number(l.meta) || 1;
      return {
        slug: l.slug,
        nombre: l.nombre,
        detalle: l.detalle,
        icono: l.icono,
        color: l.color,
        medida: l.medida,
        meta,
        festejar: !!l.festejar,
        ganado: g?.earned_at ?? null,
        festejado: !!g?.festejado_at,
        valor: g ? Number(g.valor ?? valor ?? meta) : (valor ?? 0),
        progreso: valor == null ? 0 : Math.min(valor / meta, 1),
      };
    }),
  };
}

/** Marca que ya vio el festejo de ese logro. Devuelve true si le tocaba festejar. */
export async function marcarFestejado(userId, slug) {
  const { data, error } = await supabase
    .from("customer_app_logros_ganados")
    .update({ festejado_at: new Date().toISOString() })
    .eq("user_id", userId).eq("logro_slug", slug).is("festejado_at", null)
    .select("logro_slug");
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}
