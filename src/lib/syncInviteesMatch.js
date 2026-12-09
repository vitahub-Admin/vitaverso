
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

const PAGINA = 1000;

// Lee todos los afiliados con correo en pocas consultas (paginado por id) y arma
// un mapa correo(minúsculas) → id. Si un correo lo tienen dos afiliados queda
// como ambiguo (null) y no se asigna, igual que antes con `.single()`.
async function mapaAfiliadosPorCorreo() {
  const mapa = new Map();
  let ultimoId = 0;

  while (true) {
    const { data, error } = await supabase
      .from('affiliates')
      .select('id, email')
      .not('email', 'is', null)
      .gt('id', ultimoId)
      .order('id', { ascending: true })
      .limit(PAGINA);

    if (error) throw error;
    if (!data?.length) break;

    for (const a of data) {
      const correo = String(a.email).trim().toLowerCase();
      if (!correo) continue;
      mapa.set(correo, mapa.has(correo) ? null : a.id);
    }

    ultimoId = data[data.length - 1].id;
    if (data.length < PAGINA) break;
  }

  return mapa;
}

export async function syncInviteesMatch() {
  console.log('🔹 Iniciando re-match invitees...');

  // Traer todos los invitees sin affiliate_id
  const { data: invitees, error } = await supabase
    .from('scheduled_call_invitees')
    .select('id, email')
    .is('affiliate_id', null)
    .not('email', 'is', null);

  if (error) {
    console.error('❌ Error obteniendo invitees:', error.message);
    throw error;
  }

  console.log(`🔹 Invitees sin match: ${invitees.length}`);

  if (!invitees.length) return { total: 0, matched: 0 };

  // Antes: una consulta a `affiliates` por cada invitado, cada 30 min. Ahora: la
  // tabla se lee una vez y se compara en memoria; solo se escribe lo que sí coincide.
  const porCorreo = await mapaAfiliadosPorCorreo();

  let matched = 0;

  for (const invitee of invitees) {
    const afiliadoId = porCorreo.get(String(invitee.email).trim().toLowerCase());
    if (!afiliadoId) continue;

    const { error: errUpdate } = await supabase
      .from('scheduled_call_invitees')
      .update({ affiliate_id: afiliadoId })
      .eq('id', invitee.id);

    if (errUpdate) console.error(`❌ Error asignando invitee ${invitee.id}:`, errUpdate.message);
    else matched++;
  }

  console.log(`✅ Re-match completado: ${matched} de ${invitees.length}`);
  return { total: invitees.length, matched };
}
