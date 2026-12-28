-- Tags de Shopify por producto (normalizados: minúsculas, sin acentos). Los llena el sync del catálogo.
alter table public.product_catalog add column if not exists tags text[];
create index if not exists product_catalog_tags_gin on public.product_catalog using gin (tags);
