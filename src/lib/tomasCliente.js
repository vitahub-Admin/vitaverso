// Seguimiento y marcas de tomas de un cliente de la app, y su racha.
// Lo usan /api/customer-app/intake y el chat de Vita (src/lib/vitaChat.js).
import { supabase, addDays } from "@/lib/customerSupplements";
import { agruparMarcas, evaluarDia } from "@/lib/tomas";

const RACHA_MAX_DIAS = 120;

/** Suplementos activos con fecha de inicio (lo que cuenta para las tomas). */
export async function seguimiento(userId) {
  const { data, error } = await supabase
    .from("supplement_tracking")
    .select("shopify_variant_id, start_date, end_date, reminder_times, product_title, custom_name, custom")
    .eq("user_id", userId)
    .eq("active", true)
    .not("start_date", "is", null);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function marcas(userId, desde, hasta) {
  let q = supabase.from("supplement_intake").select("*").eq("user_id", userId).gte("taken_date", desde);
  if (hasta) q = q.lte("taken_date", hasta);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function computeStreak(userId, today) {
  const [rows, intakes] = await Promise.all([seguimiento(userId), marcas(userId, addDays(today, -RACHA_MAX_DIAS))]);
  if (!rows.length) return 0;
  const porDia = agruparMarcas(intakes);
  const completo = (day) => {
    const e = evaluarDia(rows, porDia.get(day), day);
    return e ? e.done >= e.req : null;
  };

  let streak = 0;
  let day = completo(today) ? today : addDays(today, -1);
  for (let i = 0; i < RACHA_MAX_DIAS; i++) {
    const c = completo(day);
    if (c === false) break;
    if (c === true) streak++;
    else if (!rows.some((r) => r.start_date <= day)) break; // antes de empezar
    day = addDays(day, -1);
  }
  return streak;
}
