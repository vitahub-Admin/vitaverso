/**
 * Catálogo de los 32 estados de México, con los nombres exactos que guarda
 * `affiliates.state` desde la normalización del 8-dic-2026.
 *
 * Antes de esa limpieza el campo era texto libre y había 148 formas distintas
 * de escribir 32 estados ("cdmx", "Edo mex", "jal", "Nuevo Leon"...), lo que
 * hacía imposible agrupar profesionales por región. Para que no vuelva a
 * ensuciarse, el alta de la tienda y el editor del Pro usan un selector con
 * esta lista, y la API normaliza todo lo que llegue escrito a mano (la app
 * móvil publicada todavía tiene el campo como texto libre).
 *
 * Si se agrega un alias, va en minúsculas, sin acentos y sin puntuación:
 * `aplana()` deja la entrada en ese formato antes de buscarla.
 */

export const CDMX = 'Ciudad de México';
export const EDOMEX = 'Estado de México';

export const ESTADOS_MX = [
  'Aguascalientes',
  'Baja California',
  'Baja California Sur',
  'Campeche',
  'Chiapas',
  'Chihuahua',
  CDMX,
  'Coahuila',
  'Colima',
  'Durango',
  EDOMEX,
  'Guanajuato',
  'Guerrero',
  'Hidalgo',
  'Jalisco',
  'Michoacán',
  'Morelos',
  'Nayarit',
  'Nuevo León',
  'Oaxaca',
  'Puebla',
  'Querétaro',
  'Quintana Roo',
  'San Luis Potosí',
  'Sinaloa',
  'Sonora',
  'Tabasco',
  'Tamaulipas',
  'Tlaxcala',
  'Veracruz',
  'Yucatán',
  'Zacatecas',
];

/** minúsculas, sin acentos, sin puntuación, espacios colapsados */
export function aplana(valor) {
  return String(valor ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.,\-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Abreviaturas oficiales, variantes y nombres históricos.
const ALIAS = {
  cdmx: CDMX,
  df: CDMX,
  'd f': CDMX,
  'distrito federal': CDMX,
  'distrito capital': CDMX,
  'federal district': CDMX,
  'cuidad de mexico': CDMX,
  'cd de mexico': CDMX,
  'cd mexico': CDMX,
  'ciudad de mexico mexico': CDMX,
  edomex: EDOMEX,
  'edo mex': EDOMEX,
  mex: EDOMEX,
  'edo de mexico': EDOMEX,
  'edo estado de mexico': EDOMEX,
  'estado de mexico mexico': EDOMEX,
  jal: 'Jalisco',
  ver: 'Veracruz',
  veracru: 'Veracruz',
  'veracruz veracruz': 'Veracruz',
  'veracruz de ignacio de la llave': 'Veracruz',
  chih: 'Chihuahua',
  'chihuahua mexico': 'Chihuahua',
  chis: 'Chiapas',
  'chiapas mexico': 'Chiapas',
  oax: 'Oaxaca',
  pue: 'Puebla',
  tamps: 'Tamaulipas',
  yuc: 'Yucatán',
  coah: 'Coahuila',
  'coahuila de zaragoza': 'Coahuila',
  gto: 'Guanajuato',
  hgo: 'Hidalgo',
  tlax: 'Tlaxcala',
  'q r': 'Quintana Roo',
  'q roo': 'Quintana Roo',
  qroo: 'Quintana Roo',
  qr: 'Quintana Roo',
  qro: 'Querétaro',
  'queretaro de arteaga': 'Querétaro',
  gro: 'Guerrero',
  mich: 'Michoacán',
  'michoacan de ocampo': 'Michoacán',
  mor: 'Morelos',
  tab: 'Tabasco',
  dgo: 'Durango',
  col: 'Colima',
  'b c': 'Baja California',
  bc: 'Baja California',
  bcn: 'Baja California',
  bcs: 'Baja California Sur',
  'b c s': 'Baja California Sur',
  'n l': 'Nuevo León',
  nl: 'Nuevo León',
  nuevoleon: 'Nuevo León',
  sin: 'Sinaloa',
  son: 'Sonora',
  slp: 'San Luis Potosí',
  's l p': 'San Luis Potosí',
  zac: 'Zacatecas',
  ags: 'Aguascalientes',
  nay: 'Nayarit',
  camp: 'Campeche',
};

// "México" a secas no se puede resolver: puede ser la ciudad o el estado.
const AMBIGUOS = new Set(['mexico', 'mexico mexico', 'de mexico']);

const POR_PLANO = new Map(ESTADOS_MX.map((e) => [aplana(e), e]));
Object.entries(ALIAS).forEach(([k, v]) => POR_PLANO.set(k, v));

/**
 * Resuelve un estado escrito a mano al nombre canónico.
 *
 * @returns {{ok: true, estado: string}} si quedó resuelto (estado vacío
 *   incluido, que se guarda como cadena vacía),
 *   o {{ok: false, motivo: string}} con un mensaje para mostrarle a la persona.
 */
export function normalizaEstado(valor) {
  const plano = aplana(valor);
  if (!plano) return { ok: true, estado: '' };

  if (AMBIGUOS.has(plano)) {
    return {
      ok: false,
      motivo: `"${String(valor).trim()}" puede ser la ciudad o el estado. Escribe "${CDMX}" o "${EDOMEX}".`,
    };
  }

  const estado = POR_PLANO.get(plano);
  if (estado) return { ok: true, estado };

  return {
    ok: false,
    motivo: `"${String(valor).trim()}" no es uno de los 32 estados de México. Revisa cómo lo escribiste.`,
  };
}

/** true si el valor ya está escrito exactamente como lo guardamos. */
export function esEstadoCanonico(valor) {
  return ESTADOS_MX.includes(valor);
}
