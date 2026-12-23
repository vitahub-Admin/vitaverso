/**
 * Cómo se identifica un péptido dentro del armador.
 *
 * El carrito identifica todo por `variant_id`; los péptidos no tienen variante de Shopify, así que
 * usan esta clave sintética y conviven con los productos sin tocar el resto del armador. Todo lo
 * que hable con Shopify o con el catálogo de productos tiene que filtrarlas.
 *
 * Vive aparte de `peptidos.js` a propósito: ese módulo crea el cliente de Supabase con la llave de
 * servicio y es solo de servidor. Esto lo necesitan también las páginas del navegador.
 */
export const CLAVE_PEPTIDO = "pep:";
export const esClavePeptido = (id) => typeof id === "string" && id.startsWith(CLAVE_PEPTIDO);
export const slugDeClave = (id) => (esClavePeptido(id) ? id.slice(CLAVE_PEPTIDO.length) : null);

// Comisión del profesional por vender un péptido. Los péptidos no están en Shopify, así que no
// entran en `product_variant_commissions`: el porcentaje sale de aquí. Es 10 % para todos hasta
// tener los precios reales; para afinar uno en particular se le pone `comision_pct` en su `datos`
// (jsonb, se edita en Supabase sin migración). Vive acá porque la ficha la muestra en el navegador.
export const COMISION_PEPTIDOS_PCT = 10;
export const comisionPct = (p) => Number(p?.datos?.comision_pct ?? COMISION_PEPTIDOS_PCT);
