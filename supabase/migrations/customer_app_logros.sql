-- Logros (insignias) del paciente · app de clientes "Mi Vitahub"
--
-- Antes vivían escritos a mano dentro de la app (vitaverse-cliente/lib/logros.js) y el progreso
-- se guardaba en el teléfono: cambiar de celular borraba todo y agregar un logro pedía un
-- release. Ahora la lista vive acá y lo ganado también.
--
--   customer_app_logros          → la lista. Agregar un logro = un INSERT, sin tocar la app.
--   customer_app_logros_ganados  → quién tiene cuál, con la fecha.
--
-- Los otorga el servidor en cada toma (src/lib/customerLogros.js, llamado desde
-- /api/customer-app/intake). No hay cron ni script a mano. Y como se calculan desde el
-- historial real (supplement_intake), son retroactivos: quien ya venía marcando recibe las
-- insignias que le tocaban la primera vez que marca una toma con esta versión.
--
-- ── MEDIDAS (columna `medida`) ───────────────────────────────────────────────
-- Esto es lo que hace que la lista se pueda ampliar sin programar. El logro se gana cuando
-- la medida llega a `meta`:
--
--   racha        mejor racha de días seguidos completando TODAS las tomas del día
--   tomas        tomas marcadas en total
--   dias         días distintos con al menos una toma
--   perfectos    días en que completó todas sus tomas (no hace falta que sean seguidos)
--   meses        meses siguiendo el protocolo (desde su primera toma marcada)
--   recompras    pedidos después del primero
--   terminados   suplementos cuyo ciclo llegó a su fecha de fin
--   adherencia   % de cumplimiento de los últimos 30 días (meta 80 = 80 %)
--
--   medida NULL  se muestra en la app pero no se gana solo (se otorga a mano)
--
-- Una medida que no esté en esa lista no rompe nada: el logro se muestra bloqueado y nunca
-- se otorga. Para sumar una medida nueva hay que tocar MEDIDAS en src/lib/customerLogros.js
-- (back, nunca la app).
--
-- icono: dos opciones, ninguna pide release.
--        1) El nombre de uno de los ~37 íconos que la app ya trae (ver ICONOS en
--           vitaverse-cliente/app/logros.js): Flame, Sparkles, CalendarCheck, CalendarRange,
--           CalendarDays, CalendarHeart, PackageCheck, Package, ShoppingBag, Repeat, Target,
--           Trophy, Award, Medal, Crown, Star, Heart, HeartPulse, Activity, Brain, Moon, Sun,
--           Sunrise, Dumbbell, Leaf, Droplet, Pill, CheckCheck, CircleCheck, TrendingUp, Zap,
--           Gem, Rocket, Shield, ThumbsUp, PartyPopper, Smile.
--        2) La URL https de una imagen chica (PNG/SVG), igual que las insignias de la tienda.
--           Sirve para cualquier ícono o para una insignia dibujada.
--        Un nombre que no esté en la lista y no sea https cae en "Award".
-- color: #rrggbb. festejar: true = pantalla completa de festejo la primera vez.
--
-- Ejemplo de un logro nuevo, sin tocar una línea de código:
--   insert into customer_app_logros (slug, nombre, detalle, icono, color, medida, meta, orden)
--   values ('racha60', 'Dos meses', '60 días seguidos', 'Medal', '#5966D9', 'racha', 60, 75);
--
-- Correr completo en el SQL Editor de Supabase. Idempotente.

-- ── La lista ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customer_app_logros (
  slug        TEXT PRIMARY KEY,
  nombre      TEXT NOT NULL,
  detalle     TEXT,
  icono       TEXT NOT NULL DEFAULT 'Award',
  color       TEXT NOT NULL DEFAULT '#1b3f7a',
  medida      TEXT,
  meta        NUMERIC NOT NULL DEFAULT 1,
  orden       INTEGER NOT NULL DEFAULT 100,
  festejar    BOOLEAN NOT NULL DEFAULT false,
  activo      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Quién tiene cuál ────────────────────────────────────────────────────────
-- valor = con cuánto lo ganó (la racha, las tomas…), para poder auditar después.
-- festejado_at = ya vio la pantalla de festejo (antes era `festejados` en el teléfono).
CREATE TABLE IF NOT EXISTS customer_app_logros_ganados (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES customer_app_users(id) ON DELETE CASCADE,
  -- RESTRICT a propósito: borrar un logro de la lista borraría la historia de quienes lo
  -- ganaron. Para sacarlo de circulación va `activo = false`.
  logro_slug   TEXT NOT NULL REFERENCES customer_app_logros(slug) ON DELETE RESTRICT,
  valor        NUMERIC,
  earned_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  festejado_at TIMESTAMPTZ,
  UNIQUE (user_id, logro_slug)
);

CREATE INDEX IF NOT EXISTS customer_app_logros_ganados_user_idx
  ON customer_app_logros_ganados (user_id, earned_at DESC);
CREATE INDEX IF NOT EXISTS customer_app_logros_ganados_slug_idx
  ON customer_app_logros_ganados (logro_slug);

-- Para que el profesional pueda pedir los logros de sus pacientes sin escanear la tabla
CREATE INDEX IF NOT EXISTS customer_app_users_specialist_idx
  ON customer_app_users (specialist_shopify_id);

-- Solo el servidor (service role) las usa
ALTER TABLE customer_app_logros ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_app_logros_ganados ENABLE ROW LEVEL SECURITY;

-- ── Vista para mirar quién tiene qué ────────────────────────────────────────
-- security_invoker: respeta el RLS de quien pregunta, así que desde fuera del servidor no
-- devuelve nada. Sirve en el SQL Editor y para el día que el Pro la consulte.
--
--   Los logros de un paciente:
--     select logro, earned_at from customer_app_logros_vista where email = 'x@y.com' order by earned_at;
--   Los pacientes de un profesional, con cuántos logros tiene cada uno:
--     select paciente, email, count(*) from customer_app_logros_vista
--      where specialist_shopify_id = 1234567890 group by 1, 2 order by 3 desc;
--   Embudo: cuántos alcanzaron cada logro (para ver si una meta quedó lejos):
--     select logro, count(*) from customer_app_logros_vista group by 1 order by 2 desc;
CREATE OR REPLACE VIEW customer_app_logros_vista
WITH (security_invoker = true) AS
SELECT
  g.user_id,
  u.email,
  NULLIF(trim(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')), '') AS paciente,
  u.specialist_shopify_id,
  g.logro_slug,
  l.nombre  AS logro,
  l.detalle,
  l.medida,
  l.meta,
  g.valor,
  g.earned_at,
  g.festejado_at
FROM customer_app_logros_ganados g
JOIN customer_app_users u  ON u.id   = g.user_id
LEFT JOIN customer_app_logros l ON l.slug = g.logro_slug;

-- ── Los 8 que ya existían en la app ─────────────────────────────────────────
-- Mismos slugs que tenía lib/logros.js, para no perder los que ya se ganaron en el teléfono.
-- ON CONFLICT DO NOTHING: volver a correr esto no pisa los cambios hechos en la tabla.
INSERT INTO customer_app_logros (slug, nombre, detalle, icono, color, medida, meta, orden, festejar) VALUES
  ('arranque',  'Comenzaste',               'Tu primera toma',          'Sparkles',      '#2BB9B8', 'tomas',      1,   10, false),
  ('ritmo3',    'Tomando ritmo',            '3 días seguidos',          'Flame',         '#F0A23B', 'racha',      3,   20, false),
  ('racha7',    'Semana completa',          '7 días seguidos',          'CalendarCheck', '#2BB9B8', 'racha',      7,   30, true),
  ('recompra',  'Sin quedarte sin frasco',  'Repusiste a tiempo',       'PackageCheck',  '#5966D9', 'recompras',  1,   40, false),
  ('racha15',   'Dos semanas',              '15 días seguidos',         'CalendarRange', '#F0A23B', 'racha',      15,  50, false),
  ('tomas100',  '100 tomas',                'Cien tomas marcadas',      'Target',        '#5966D9', 'tomas',      100, 60, false),
  ('racha30',   'Mes completo',             '30 días seguidos',         'Trophy',        '#2BB9B8', 'racha',      30,  70, true),
  ('protocolo', 'Protocolo terminado',      'Completaste tu protocolo', 'Award',         '#1b3f7a', 'terminados', 1,   80, false)
ON CONFLICT (slug) DO NOTHING;
