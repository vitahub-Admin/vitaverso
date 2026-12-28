// Etiquetas (tags) de Shopify para el catálogo: se guardan normalizadas (minúsculas, sin acentos)
// en product_catalog.tags, para que Vita pueda buscar por tema ("menopausia", "salud femenina")
// y no solo por ingrediente o nombre.

export const normalizarTag = (t) =>
  String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// Tags que no dicen nada del tema del producto: campañas, descuentos, duración, públicos y
// dietas genéricas. Las marcas se dejan (no estorban y sirven para buscar por marca).
const RUIDO = /^(buen-?fin|black|cyber|descuento|duracion|vitadeals|indiferente|pro$|adultos|\+?\d|sin (gluten|lactosa|azucar)|nuevo|oferta|promo)/;

/** Tags de un producto listos para guardar: normalizados, sin ruido y sin repetidos. */
export function limpiarTags(tags) {
  const out = new Set();
  for (const t of tags ?? []) {
    const n = normalizarTag(t);
    if (n.length > 2 && !RUIDO.test(n)) out.add(n);
  }
  return [...out];
}
