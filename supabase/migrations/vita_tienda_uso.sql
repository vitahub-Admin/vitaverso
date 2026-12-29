-- Freno de gasto de Vita en la tienda (POST /api/tienda/vita/chat, ver src/lib/vitaTienda.js).
--
-- A diferencia de Vita en la app y de Vita en Pro, acá no hay sesión: el endpoint es público,
-- así que el límite no puede vivir en la memoria de cada instancia (cada instancia tendría el
-- suyo y el freno casi no frenaría). Una fila por día y por clave:
--
--   'ip:<ip>'  preguntas de ese visitante hoy
--   'global'   preguntas de toda la tienda hoy (el corta-circuito de gasto)
--
-- NO guarda lo que la gente escribe ni la respuesta: solo un contador. La IP se guarda para
-- contar y nada más; las filas viejas se borran con limpiar_vita_tienda_uso().
create table if not exists public.vita_tienda_uso (
  dia    date not null,
  clave  text not null,
  n      integer not null default 0,
  primary key (dia, clave)
);

-- Suma 1 y devuelve el total del día ya sumado. Atómico: dos visitantes a la vez no se pisan.
create or replace function public.vita_tienda_contar(p_clave text, p_dia date)
returns integer
language sql
security definer
set search_path = public
as $$
  insert into public.vita_tienda_uso (dia, clave, n)
  values (p_dia, p_clave, 1)
  on conflict (dia, clave) do update set n = public.vita_tienda_uso.n + 1
  returning n;
$$;

-- Cuánto va del día sin sumar nada (para mirar el tope global sin gastarlo).
create or replace function public.vita_tienda_ver(p_clave text, p_dia date)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select n from public.vita_tienda_uso where dia = p_dia and clave = p_clave), 0);
$$;

-- Los contadores no sirven de nada pasados unos días.
create or replace function public.limpiar_vita_tienda_uso()
returns void
language sql
as $$
  delete from public.vita_tienda_uso where dia < current_date - 7;
$$;

create index if not exists vita_tienda_uso_dia_idx on public.vita_tienda_uso (dia);

-- Solo el backend (service role) lee y escribe.
alter table public.vita_tienda_uso enable row level security;
