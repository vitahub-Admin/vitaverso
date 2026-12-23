/**
 * El carrito del armador, visto desde afuera del armador.
 *
 * El armador guarda su protocolo en el localStorage del navegador y lo vuelve a leer cada vez que
 * se monta. Eso es lo que permite agregar un péptido desde su ficha, en otra página, y encontrarlo
 * en el protocolo al volver: se escribe aquí y se navega al armador.
 *
 * El precio que se guarda es solo para mostrar: el que se cobra lo lee el servidor de Supabase
 * cuando arma el borrador (ver protocoloBorrador.js). Lo que hay acá lo puede editar cualquiera.
 */
import { CLAVE_PEPTIDO } from "@/lib/peptidosClave";

const CLAVE = "vh_protocolo_carrito";

export function leerCarritoLocal() {
  try {
    const crudo = localStorage.getItem(CLAVE);
    const lista = crudo ? JSON.parse(crudo) : [];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function guardar(lista) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
    return true;
  } catch {
    return false;
  }
}

export const clavePeptido = (slug) => `${CLAVE_PEPTIDO}${slug}`;

export function peptidoEnProtocolo(slug) {
  return leerCarritoLocal().some((i) => i.variant_id === clavePeptido(slug));
}

/**
 * El péptido como ítem del carrito del armador.
 *
 * Se arma acá, en un solo lugar, porque hay dos caminos para prescribirlo: la pestaña Péptidos
 * dentro del armador (que lo mete en su estado) y la ficha suelta en /peptidos/<slug> (que lo
 * escribe en el localStorage y navega hasta allá). El ítem tiene que ser el mismo en los dos.
 */
export function itemPeptido({ peptido, pauta, cantidad = 1 }) {
  return {
    variant_id: clavePeptido(peptido.slug),
    product_id: null,
    title: peptido.nombre,
    variant_title: peptido.mg_por_vial ? `${Number(peptido.mg_por_vial)} mg por frasco` : null,
    image: peptido.imagen_url || null,
    price: Number(peptido.precio ?? 0),
    quantity: Math.max(1, Number(cantidad) || 1),
    // Lo que distingue a un péptido dentro del carrito. El armador lo usa para mostrarlo
    // distinto y para no mandarlo a las consultas que solo entienden variantes de Shopify.
    peptido: {
      slug: peptido.slug,
      sku: peptido.sku || null,
      mg_por_vial: peptido.mg_por_vial ?? null,
      ...pauta, // { dosis, unidad, agua_ml, unidades, jeringa, frecuencia, via, instruccion }
    },
    // El armador trata `dosage` como la indicación de toma de cualquier producto: así el péptido
    // entra en el PDF, en el protocolo y en el dosis_map sin tocar nada de eso.
    dosage: {
      amount: pauta?.dosis ?? null,
      unit: pauta?.unidad ?? "mg",
      momentos: [],
      acompanamiento: "",
      nota: pauta?.instruccion || "",
    },
  };
}

/**
 * Mete en el protocolo guardado en el navegador un ítem ya armado, o reemplaza el que tenga la
 * misma clave. Es el camino desde fuera del armador: él lo lee al montarse.
 * @returns {"ok" | "error"}
 */
export function guardarItemEnProtocolo(item) {
  const lista = leerCarritoLocal();
  const existe = lista.some((x) => x.variant_id === item.variant_id);
  const siguiente = existe ? lista.map((x) => (x.variant_id === item.variant_id ? item : x)) : [...lista, item];
  return guardar(siguiente) ? "ok" : "error";
}

/** Saca un ítem del protocolo guardado en el navegador. */
export function quitarDelProtocoloLocal(variantId) {
  return guardar(leerCarritoLocal().filter((x) => x.variant_id !== variantId)) ? "ok" : "error";
}

/**
 * Texto de la indicación, el mismo que ve el paciente en el protocolo y que viaja en la orden.
 */
export function instruccionPeptido({ dosis, unidad, unidades, jeringa, frecuencia, via }) {
  const partes = [];
  if (dosis != null && dosis !== "") partes.push(`${dosis} ${unidad || "mg"} por aplicación`);
  if (unidades != null) partes.push(`${unidades} unidades en jeringa de ${jeringa || "insulina"}`);
  if (frecuencia) partes.push(frecuencia);
  if (via) partes.push(`vía ${String(via).toLowerCase()}`);
  return partes.join(" · ");
}
