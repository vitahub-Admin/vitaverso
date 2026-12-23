-- ─────────────────────────────────────────────────────────────────────────────
-- Péptidos: catálogo propio, solo visible en Pro para una whitelist.
--
-- Corre esto en el SQL Editor de Supabase. Es seguro volver a correrlo:
-- las tablas se crean solo si faltan y los ejemplos no se duplican.
--
-- No toca product_catalog ni nada de Shopify: los péptidos viven solo aquí.
-- El acceso se controla en el servidor (src/lib/peptidos.js); las tablas llevan
-- RLS activado y sin políticas, así que solo se leen con la llave de servicio.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists peptidos (
  id                uuid primary key default gen_random_uuid(),
  slug              text unique not null,
  nombre            text not null,
  subtitulo         text,
  marca             text,
  sku               text,
  precio            numeric(10,2),
  mg_por_vial       numeric(10,2),          -- contenido del frasco, para precargar la calculadora
  imagen_url        text,                   -- ruta en /public (ej. /peptidos/pep-alfa.png)
  stock             integer not null default 0,
  activo            boolean not null default true,
  orden             integer not null default 0,
  para_que_sirve    text,
  modo_uso          text,
  componentes       jsonb not null default '[]',   -- [{ nombre, cantidad, vd }]
  video_url         text,                   -- video de reconstitución
  documentos        jsonb not null default '[]',   -- [{ titulo, url, subido, actualizado }]
  datos             jsonb not null default '{}',   -- lo que vaya haciendo falta, sin migrar
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_peptidos_activo_orden on peptidos (activo, orden);

-- Familia del catálogo Aeternal: SCULPT, PERFORMANCE, BALANCE, BEAUTY, LONGEVITY, MIND, DRIVE.
-- Se agregó al cargar el catálogo real; el nombre y el lema de cada familia van en `datos`.
alter table peptidos add column if not exists familia text;

-- Quién puede ver los péptidos. Customer ID de Shopify del profesional.
create table if not exists peptidos_acceso (
  customer_id  bigint primary key,
  nota         text,
  created_at   timestamptz not null default now()
);

alter table peptidos        enable row level security;
alter table peptidos_acceso enable row level security;

-- Tú, como única persona con acceso por ahora
insert into peptidos_acceso (customer_id, nota)
values (8203251581249, 'Maxi (pruebas)')
on conflict (customer_id) do nothing;

-- Tres péptidos de ejemplo con nombre genérico, para ver cómo se ve
insert into peptidos (slug, nombre, subtitulo, marca, sku, precio, mg_por_vial, stock, orden,
                      para_que_sirve, modo_uso, componentes, video_url, documentos)
values
  ('peptido-alfa', 'Péptido Alfa', 'Liofilizado · 5 mg por frasco', 'Marca de ejemplo', 'PEP-ALFA-5', 1200, 5, 12, 1,
   'Texto de ejemplo: aquí va la descripción de para qué se usa comúnmente este péptido y en qué apoya.',
   'Texto de ejemplo: reconstituir con agua bacteriostática y conservar en refrigeración. Dosis y frecuencia según indicación del profesional.',
   '[{"nombre":"Péptido Alfa","cantidad":"5 mg","vd":""}]',
   null,
   '[{"titulo":"Ficha técnica (ejemplo)","url":"#","subido":"2026-12-21","actualizado":"2026-12-21"}]'),
  ('peptido-beta', 'Péptido Beta', 'Liofilizado · 10 mg por frasco', 'Marca de ejemplo', 'PEP-BETA-10', 2100, 10, 5, 2,
   'Texto de ejemplo: aquí va la descripción de para qué se usa comúnmente este péptido y en qué apoya.',
   'Texto de ejemplo: reconstituir con agua bacteriostática y conservar en refrigeración. Dosis y frecuencia según indicación del profesional.',
   '[{"nombre":"Péptido Beta","cantidad":"10 mg","vd":""}]',
   null,
   '[]'),
  ('peptido-gamma', 'Péptido Gamma', 'Liofilizado · 2 mg por frasco', 'Marca de ejemplo', 'PEP-GAMMA-2', 800, 2, 0, 3,
   'Texto de ejemplo: aquí va la descripción de para qué se usa comúnmente este péptido y en qué apoya.',
   'Texto de ejemplo: reconstituir con agua bacteriostática y conservar en refrigeración. Dosis y frecuencia según indicación del profesional.',
   '[{"nombre":"Péptido Gamma","cantidad":"2 mg","vd":""}]',
   null,
   '[]')
on conflict (slug) do nothing;
