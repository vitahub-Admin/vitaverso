/**
 * Cuentas de la calculadora de reconstitución. Todo en mcg y mL; la jeringa es de
 * insulina (U-100: 100 unidades = 1 mL), sea de 1 mL, 0.5 mL o 0.3 mL.
 *
 * Es aritmética pura, sin criterio clínico: la dosis la define siempre el profesional.
 */
export const UNIDADES_POR_ML = 100;

/** Capacidad en unidades de cada jeringa habitual. */
export const JERINGAS = [
  { id: "1",   ml: 1,   unidades: 100, etiqueta: "1 mL · 100 U" },
  { id: "0.5", ml: 0.5, unidades: 50,  etiqueta: "0.5 mL · 50 U" },
  { id: "0.3", ml: 0.3, unidades: 30,  etiqueta: "0.3 mL · 30 U" },
];

const num = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};

/**
 * @param mgFrasco  contenido del frasco en mg
 * @param mlAgua    agua bacteriostática que se le agrega, en mL
 * @param dosis     dosis deseada, en la unidad de `unidadDosis`
 * @param unidadDosis "mcg" | "mg"
 * @param jeringa   id de JERINGAS
 * @returns null si faltan datos, o { concentracionMcgMl, concentracionMgMl, volumenMl, unidades,
 *          dosisPorFrasco, capacidadUnidades, cabe, llenado (0–1) }
 */
export function calcularReconstitucion({ mgFrasco, mlAgua, dosis, unidadDosis = "mcg", jeringa = "1" }) {
  const mg = num(mgFrasco), ml = num(mlAgua), d = num(dosis);
  if (!(mg > 0) || !(ml > 0) || !(d > 0)) return null;
  const dosisMcg = unidadDosis === "mg" ? d * 1000 : d;
  const concentracionMcgMl = (mg * 1000) / ml;
  const volumenMl = dosisMcg / concentracionMcgMl;
  const unidades = volumenMl * UNIDADES_POR_ML;
  const j = JERINGAS.find((x) => x.id === String(jeringa)) ?? JERINGAS[0];
  return {
    concentracionMcgMl,
    concentracionMgMl: concentracionMcgMl / 1000,
    volumenMl,
    unidades,
    dosisPorFrasco: Math.floor((mg * 1000) / dosisMcg),
    capacidadUnidades: j.unidades,
    cabe: unidades <= j.unidades,
    llenado: Math.min(1, unidades / j.unidades),
  };
}

/** Número legible: pocos decimales, sin ceros de sobra. */
export function formatear(n, max = 2) {
  if (!Number.isFinite(n)) return "—";
  const fijo = n >= 100 ? 0 : n >= 10 ? 1 : max;
  return Number(n.toFixed(fijo)).toLocaleString("es-MX", { maximumFractionDigits: fijo });
}
