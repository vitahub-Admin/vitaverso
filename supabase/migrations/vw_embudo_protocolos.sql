-- Embudo de protocolos para VitaPulse: un renglón por carrito/protocolo (sharecarts) con todo lo que
-- le pasó: se compartió, se entregó, se leyó, el paciente lo abrió, tocó Comprar, compró.
-- Requiere las columnas de sharecarts_vambe_estado.sql, sharecarts_visto.sql y sharecarts_compartido.sql.
--
-- Compra = orden de Shopify pagada (paid / partially_paid / partially_refunded, status ≠ suspect) que trae
--   · el token del carrito en orders.share_cart, o
--   · el token de un carrito nacido de su plan (sharecarts.extra->>'plan_slug' = planes_paciente.slug).
-- Los protocolos anteriores al registro de "compartido" que salieron por WhatsApp personal o copiando el link
-- no tienen señal de envío: figuran como 'creado' hasta que el paciente los abra o compre.

create or replace view vw_protocolos_embudo as
with validas as (
  select order_id, share_cart, total, shopify_created_at
  from orders
  where share_cart is not null
    and financial_status in ('paid', 'partially_paid', 'partially_refunded')
    and coalesce(status, '') <> 'suspect'
),
compras as (
  select s.token as token_origen, o.order_id, o.total, o.shopify_created_at
  from sharecarts s
  join validas o on o.share_cart = s.token
  union
  select p.origen_token, o.order_id, o.total, o.shopify_created_at
  from planes_paciente p
  join sharecarts s2 on s2.extra ->> 'plan_slug' = p.slug
  join validas o on o.share_cart = s2.token
),
agg as (
  select token_origen,
         count(*)                   as ordenes,
         sum(total)                 as monto,
         min(shopify_created_at)    as primera_compra_at
  from compras
  group by token_origen
)
select
  s.token,
  s.created_at,
  s.owner_id,
  nullif(trim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), '') as profesional,
  s.extra ->> 'origen'                                   as origen,
  (s.extra ->> 'plan_slug') is not null                  as es_de_plan,   -- carrito nacido de la compra de un plan: no es un protocolo armado
  coalesce(s.phone, '') <> ''                            as tiene_telefono,
  -- envío
  (s.compartido_at is not null or s.vambe_estado is not null or s.visto_at is not null or coalesce(ag.ordenes, 0) > 0) as enviado,
  coalesce(s.compartido_via, case when s.vambe_estado is not null then 'vambe' end) as enviado_via,
  coalesce(s.compartido_at, (s.extra -> 'vambe_envios' ->> 'ultimo')::timestamptz)  as enviado_at,
  -- WhatsApp por Vambe
  s.vambe_estado,
  s.vambe_entregado_at,
  s.vambe_leido_at,
  s.vambe_motivo,
  -- paciente
  s.visto_at,
  s.visto_n,
  s.comprar_clic_at,
  -- compra
  coalesce(ag.ordenes, 0)       as ordenes,
  coalesce(ag.monto, 0)         as monto,
  ag.primera_compra_at,
  (coalesce(ag.ordenes, 0) > 0) as compro,
  -- hasta dónde llegó (la etapa más avanzada)
  case
    when coalesce(ag.ordenes, 0) > 0                         then 'comprado'
    when s.comprar_clic_at is not null                       then 'clic_comprar'
    when s.visto_at is not null                              then 'abierto'
    when s.vambe_leido_at is not null or s.vambe_estado = 'leido' then 'leido'
    when s.vambe_estado = 'entregado'                        then 'entregado'
    when s.vambe_estado = 'fallo'                            then 'fallo'
    when s.compartido_at is not null or s.vambe_estado is not null then 'enviado'
    else 'creado'
  end as etapa
from sharecarts s
left join affiliates a on a.shopify_customer_id::text = s.owner_id::text
left join agg ag on ag.token_origen = s.token;

-- Resumen por profesional: sobre los protocolos armados (no los nacidos de un plan).
create or replace view vw_protocolos_por_profesional as
select
  owner_id,
  max(profesional)                                                         as profesional,
  count(*)                                                                 as protocolos,
  count(*) filter (where enviado)                                          as enviados,
  count(*) filter (where enviado_via = 'vambe')                            as enviados_vambe,
  count(*) filter (where enviado_via = 'whatsapp_personal')                as enviados_wa_personal,
  count(*) filter (where enviado_via = 'copiar_link')                      as enviados_link,
  count(*) filter (where vambe_estado in ('entregado', 'leido'))           as entregados,
  count(*) filter (where vambe_estado = 'leido')                           as leidos,
  count(*) filter (where vambe_estado = 'fallo')                           as fallidos,
  count(*) filter (where visto_at is not null)                             as abiertos,
  count(*) filter (where comprar_clic_at is not null)                      as clic_comprar,
  count(*) filter (where compro)                                           as compraron,
  coalesce(sum(monto), 0)                                                  as monto_comprado,
  round(100.0 * count(*) filter (where visto_at is not null) / nullif(count(*) filter (where enviado), 0), 1) as pct_abiertos,
  round(100.0 * count(*) filter (where compro)               / nullif(count(*) filter (where enviado), 0), 1) as pct_compraron,
  max(created_at)                                                          as ultimo_protocolo_at
from vw_protocolos_embudo
where not es_de_plan
  and origen in ('protocolo', 'armador-checkout')
group by owner_id;
