-- Peticiones de los profesionales (reposición de producto, etc.) para seguirles la pista.
-- Antes iban solo por correo y a una hoja de Google desde n8n.
create table if not exists public.solicitudes (
  id              uuid primary key default gen_random_uuid(),
  tipo            text not null,                    -- 'reposicion' | 'producto' | ...
  estado          text not null default 'pendiente',-- 'pendiente' | 'atendida' | 'descartada'
  afiliado_id     bigint,                           -- shopify_customer_id del profesional
  email           text,
  nombre          text,
  producto_id     text,
  producto_titulo text,
  datos           jsonb not null default '{}'::jsonb,
  origen          text,
  nota            text,
  atendida_at     timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists solicitudes_tipo_estado_idx on public.solicitudes (tipo, estado, created_at desc);
create index if not exists solicitudes_producto_idx on public.solicitudes (producto_id);
alter table public.solicitudes enable row level security;  -- solo la service key (sin políticas)
