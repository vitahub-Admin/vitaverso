-- ─────────────────────────────────────────────────────────────
-- Plan del paciente: la página que ve el paciente en /cart/<slug>
--
-- Es aparte del sharecart. El plan es lo que el paciente edita (quitar, cantidades, agregar) y
-- sobrevive a cualquier número de compras. Cada vez que pulsa "Comprar" se genera un sharecart
-- nuevo con los productos de ese momento (sharecarts.extra.plan_slug apunta de vuelta al plan),
-- y el webhook de pago agrega la compra a `compras`.
--
-- Solo lo toca el backend con la llave de servicio: RLS activo y sin políticas.
-- Correr completo en el SQL Editor de Supabase. Se puede correr más de una vez sin dañar nada.
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS planes_paciente (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Llave pública de la página (16 caracteres al azar). Quien la tiene, ve y edita el plan.
  slug            text NOT NULL UNIQUE,

  -- Profesional dueño: a él se acredita toda venta del plan (customer id de Shopify)
  owner_id        text NOT NULL,

  -- Sharecart del armador del que nació, si nació de uno
  origen_token    text,

  -- Paciente
  nombre          text,
  telefono        text,
  paciente        jsonb NOT NULL DEFAULT '{}'::jsonb,   -- patient_info del armador

  -- Estado actual (lo que el paciente va editando): [{ variant_id, quantity }]
  items           jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Pauta por variante, igual que sharecarts.extra.dosis_map: { "<variant_id>": { tomas, momentos, … } }
  dosis_map       jsonb NOT NULL DEFAULT '{}'::jsonb,
  nota            text,                                  -- "Nota del profesional"

  -- Lo que recomendó el profesional, intacto (items + dosis_map). Nunca se sobrescribe.
  original        jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- Último sharecart generado que aún no se paga, para no crear uno nuevo si nada cambió
  ultimo_token    text,
  ultimo_hash     text,

  -- Compras: [{ token, orden, fecha, items, total }]. Una entrada por orden pagada, no se edita.
  compras         jsonb NOT NULL DEFAULT '[]'::jsonb,

  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planes_paciente_owner  ON planes_paciente (owner_id);
CREATE INDEX IF NOT EXISTS idx_planes_paciente_origen ON planes_paciente (origen_token) WHERE origen_token IS NOT NULL;

ALTER TABLE planes_paciente ENABLE ROW LEVEL SECURITY;
