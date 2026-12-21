-- Registro del consumo de la API de Anthropic: una fila por consulta, solo números.
-- NO guarda lo que escribe el usuario ni lo que responde la IA.
create table if not exists public.ia_uso (
  id                      bigint generated always as identity primary key,
  created_at              timestamptz not null default now(),
  funcion                 text not null,      -- vita_pro | vita_app | tienda_ia | identificar_producto | ai_search
  modelo                  text,
  cliente                 text,               -- id de Shopify del profesional o del usuario de la app (si se conoce)
  pagina                  text,               -- pantalla desde la que se preguntó (solo vita_pro)
  llamadas_api            integer not null default 1,   -- llamadas a Anthropic dentro de la consulta (búsquedas = más de 1)
  tokens_entrada          integer not null default 0,
  tokens_salida           integer not null default 0,
  tokens_cache_lectura    integer not null default 0,
  tokens_cache_escritura  integer not null default 0,
  productos_mostrados     integer,            -- tarjetas que devolvió Vita (vita_pro)
  acciones                text,               -- botones sugeridos, separados por coma (vita_pro)
  saludo                  boolean,            -- true si fue la primera respuesta del día (vita_pro)
  error                   boolean not null default false,
  etiqueta                text,               -- evento o campaña a medir: 'buen-fin-2026', 'lanzamiento-x'... (ver usoIA.js)
  datos                   jsonb               -- dato libre extra de la campaña (producto, descuento, origen…)
);

create index if not exists ia_uso_created_idx on public.ia_uso (created_at desc);
create index if not exists ia_uso_funcion_idx on public.ia_uso (funcion, created_at desc);
create index if not exists ia_uso_cliente_idx on public.ia_uso (cliente, created_at desc);
create index if not exists ia_uso_etiqueta_idx on public.ia_uso (etiqueta, created_at desc) where etiqueta is not null;

-- Solo el backend (service role) lee y escribe.
alter table public.ia_uso enable row level security;

-- Consumo por día (hora de México) y función.
create or replace view public.vw_ia_uso_diario as
select
  (created_at at time zone 'America/Mexico_City')::date as dia,
  funcion,
  count(*)                       as consultas,
  count(distinct cliente)        as usuarios,
  sum(llamadas_api)              as llamadas_api,
  sum(tokens_entrada)            as tokens_entrada,
  sum(tokens_salida)             as tokens_salida,
  sum(tokens_cache_lectura)      as tokens_cache_lectura,
  count(*) filter (where error)  as con_error
from public.ia_uso
group by 1, 2
order by 1 desc, 3 desc;

-- Cuánto usa Vita Pro cada profesional por día (para ver adopción y poner límites).
create or replace view public.vw_ia_uso_vita_pro_por_profesional as
select
  (created_at at time zone 'America/Mexico_City')::date as dia,
  cliente,
  count(*)                    as consultas,
  sum(tokens_entrada + tokens_salida) as tokens,
  sum(productos_mostrados)    as productos_mostrados
from public.ia_uso
where funcion = 'vita_pro'
group by 1, 2
order by 1 desc, 3 desc;

-- Resultado de un evento o campaña: consultas, usuarios y gasto por etiqueta y día.
create or replace view public.vw_ia_uso_por_etiqueta as
select
  etiqueta,
  (created_at at time zone 'America/Mexico_City')::date as dia,
  funcion,
  count(*)                       as consultas,
  count(distinct cliente)        as usuarios,
  sum(tokens_entrada + tokens_salida) as tokens,
  sum(productos_mostrados)       as productos_mostrados
from public.ia_uso
where etiqueta is not null
group by 1, 2, 3
order by 2 desc, 1, 4 desc;
