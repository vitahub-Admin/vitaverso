"use client";
import { sanitizarHtml } from "@/lib/sanitizarHtml";
import { useEfectivo, EfectivoPill, CobroEfectivoModal } from "./EfectivoPorLiquidar";
import { useState, useEffect, useRef, useCallback, useMemo, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { usePeptidosAcceso } from "@/app/components/usePeptidosAcceso";
import { esClavePeptido } from "@/lib/peptidosClave";
import { clavePeptido } from "@/lib/carritoLocal";
import FichaPeptido from "@/app/peptidos/FichaPeptido";
import { GridPeptidos } from "@/app/peptidos/PeptidoCard";
import { useCustomer } from "@/app/context/CustomerContext";
import { useVitaPro, SALUDO_ARMADOR } from "@/app/context/VitaProContext";
import VitaSwitch from "@/app/components/vita/VitaSwitch";
import VitaHilo from "@/app/components/vita/VitaHilo";
import FilaDeslizable from "@/app/components/FilaDeslizable";
import {
  X, ChevronDown, Package, Search,
  ArrowLeft, ShoppingBag, Trash2, ChevronRight,
  Plus, Minus, Heart, Pencil, MessageCircle,
  Sun, FlaskConical, Zap, Droplets,
  Save, FileClock, Bookmark, CalendarDays, Check, Sparkles,
  Link2 as LinkIcon, Banknote,
  Sunrise, Sunset, Moon, BedDouble, Clock, Calculator,
} from "lucide-react";
import {
  MOMENTOS_TOMA, ETIQUETA_MOMENTO, unidadesPorDosis, totalTomas, momentosOrdenados,
  tomasPorDefecto, tomasDeDosage, dosageDesdeTomas, unidadesPorDia, abreviarUnidad,
} from "@/lib/dosaje";

const DOSE_UNITS = ["cápsula", "tableta", "softgel", "gota", "ml", "mg", "g", "sobre", "cucharada", "probiótico", "unidad"];
const MOMENTOS   = ["Mañana", "Mediodía", "Tarde", "Noche", "Con desayuno", "Con almuerzo", "Con cena", "Antes de dormir"];
const ACOMP      = ["Con agua", "Con comida", "En ayunas"];

// ── Helpers de posología ─────────────────────────────────────────────────────

/** Normaliza la unidad de dosis para el texto de instrucción.
 *  Puede venir de detectUnit (minúscula singular) o de un metafield de Shopify,
 *  que las escribe capitalizadas y a veces ya en plural ("Cápsulas"), así que
 *  hay que poder singularizar además de pluralizar. */
function pluralUnit(u = "", n = 1) {
  const unit = u.trim().toLowerCase();
  if (!unit) return "";
  if (["ml", "mg", "g"].includes(unit)) return unit; // invariables
  const isPlural = unit.endsWith("s");
  if (n === 1) return isPlural ? unit.replace(/s$/, "") : unit;
  return isPlural ? unit : unit + "s";
}

/**
 * Convierte lista de momentos a español natural.
 * ["Mañana", "Tarde"] → "por la mañana y por la tarde"
 */
const MOMENTO_NATURAL = {
  "Mañana":          "por la mañana",
  "Mediodía":        "al mediodía",
  "Tarde":           "por la tarde",
  "Noche":           "por la noche",
  "Con desayuno":    "con el desayuno",
  "Con almuerzo":    "con el almuerzo",
  "Con cena":        "con la cena",
  "Antes de dormir": "antes de dormir",
};

const ACOMP_NATURAL = {
  "Con agua":   "con agua",
  "Con comida": "con comida",
  "En ayunas":  "en ayunas",
};

function joinList(items) {
  if (!items.length) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} y ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

/**
 * Genera texto de instrucción natural estilo Fullscript.
 * Resultado: "Tomar 5 Gotas por la mañana, al mediodía y por la tarde, con comida."
 *
 * @param {number}  amount   — número de dosis (o unidades si no hay meta)
 * @param {string}  unit     — unidad clásica (fallback sin meta)
 * @param {Array}   momentos — ["Mañana", "Tarde", ...]
 * @param {string}  acomp    — "Con agua" | "Con comida" | "En ayunas"
 * @param {object}  [meta]   — { dosis, tipo_dosis } desde metafield
 */
function buildInstruccion(amount, unit, momentos = [], acomp = "", meta = null, tomas = null) {
  // Con pauta por momento cada uno lleva su cantidad: "2 cápsulas por la mañana y 1 por la noche"
  if (tomas && totalTomas(tomas) > 0) {
    const u = meta?.tipo_dosis || unit || "";
    const orden = momentosOrdenados(tomas);
    const cantidades = orden.map(m => Number(tomas[m]));
    const natural = orden.map(m => MOMENTO_NATURAL[m] ?? m.toLowerCase());
    const iguales = cantidades.every(c => c === cantidades[0]);
    const partes = iguales
      ? [`${cantidades[0]} ${pluralUnit(u, cantidades[0])} ${joinList(natural)}`]
      : cantidades.map((c, i) => (i === 0 ? `${c} ${pluralUnit(u, c)} ${natural[i]}` : `${c} ${natural[i]}`));
    const acompTxt = ACOMP_NATURAL[acomp] ?? (acomp ? acomp.toLowerCase() : "");
    let frase = `Tomar ${iguales ? partes[0] : joinList(partes)}`;
    if (acompTxt) frase += `, ${acompTxt}`;
    return frase.endsWith(".") ? frase : frase + ".";
  }

  // — cantidad física a tomar —
  let doseStr = "";
  if (amount) {
    if (meta?.tipo_dosis && meta?.dosis != null) {
      const total = amount * meta.dosis;
      doseStr = `${total} ${pluralUnit(meta.tipo_dosis, total)}`;
    } else if (unit) {
      doseStr = `${amount} ${pluralUnit(unit, amount)}`;
    }
  }

  // — momentos → español natural —
  const mNat = momentos.map(m => MOMENTO_NATURAL[m] ?? m.toLowerCase()).filter(Boolean);
  const momentosStr = joinList(mNat);

  // — acompañamiento —
  const acompStr = ACOMP_NATURAL[acomp] ?? (acomp ? acomp.toLowerCase() : "");

  // — ensamblar oración —
  let sentence = "";
  if (doseStr)     sentence  = `Tomar ${doseStr}`;
  if (momentosStr) sentence += (sentence ? ` ${momentosStr}` : momentosStr);
  if (acompStr)    sentence += (sentence ? `, ${acompStr}` : acompStr);
  if (sentence && !sentence.endsWith(".")) sentence += ".";

  return sentence;
}

// ── Smart unit detector ───────────────────────────────────────────────────────
function detectUnit(title = "", variantTitle = "") {
  const text = `${title} ${variantTitle}`.toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, ""); // strip accents
  if (/c[a]psulas?/.test(text))        return "cápsula";
  if (/tabletas?/.test(text))          return "tableta";
  if (/softgels?/.test(text))          return "softgel";
  if (/\bml\b/.test(text))             return "ml";
  if (/gotas?/.test(text))             return "gota";
  if (/\bmg\b/.test(text))             return "mg";
  if (/cucharadas?/.test(text))        return "cucharada";
  if (/\bsobres?\b/.test(text))        return "sobre";
  if (/probi[o]ticos?/.test(text))     return "probiótico";
  if (/unidades?/.test(text))          return "unidad";
  if (/\b(gr?|gramos?)\b/.test(text))  return "g";
  return "cápsula";
}

// ── Duración estimada ─────────────────────────────────────────────────────────
// Cuántos días alcanza lo que se está prescribiendo:
//   días = dosis por frasco ÷ (dosis por toma × tomas por día) × frascos
// Solo se calcula con el metafield `total_dosis`. Las unidades sueltas
// (cápsulas, ml) no sirven: una dosis puede ser 2 cápsulas o media cucharada,
// y estimar con ellas da números equivocados. Sin ese dato, no mostramos nada.
function duracionDias({ meta, amount = 1, momentos = [], tomas = null, quantity = 1 }) {
  const porFrasco = Number(meta?.total_dosis);
  if (!porFrasco || !Number.isFinite(porFrasco)) return null;

  // Con pauta por momento: unidades al día ÷ unidades por dosis. Sin ella, como antes.
  const porDia = tomas && totalTomas(tomas) > 0
    ? totalTomas(tomas) / unidadesPorDosis(meta)
    : (Number(amount) || 1) * (momentos?.length || 1);
  if (porDia <= 0) return null;

  const frascos = Math.max(1, Number(quantity) || 1);
  const dias    = Math.floor((porFrasco * frascos) / porDia);
  if (dias < 1) return null;

  return { dias, porDia: Number(porDia.toFixed(2)), frascos, porFrasco };
}

// "24 días" · "1 mes y 5 días" · "2 meses". Meses de 30 días: es una estimación
// para el consultorio, no una cuenta de calendario.
function textoDuracion(dias) {
  if (!dias) return null;
  if (dias < 45) return `${dias} día${dias === 1 ? "" : "s"}`;
  const meses = Math.floor(dias / 30);
  const resto = dias % 30;
  const m = `${meses} mes${meses === 1 ? "" : "es"}`;
  return resto >= 5 ? `${m} y ${resto} días` : m;
}

// Retorna el tier de descuento activo ({qty, pct}) para una cantidad dada
function getBundleTier(rules, qty) {
  if (!rules?.length || qty < 2) return null;
  return [...rules].sort((a, b) => b.qty - a.qty).find(r => qty >= r.qty) || null;
}

// ── Protocolos guardados: borradores y plantillas ────────────────────────────
// Se guardan en la tabla `protocols`, en el mismo formato de "componentes" que
// ya usaba el builder: un paso por producto, con su dosis. Nunca se guardan los
// datos del paciente: un borrador se retoma y una plantilla se reusa con otra
// persona, así que esos datos no tienen por qué viajar.
function carritoAComponentes(carrito) {
  return (carrito || []).map(item => ({
    type:     "libre",
    label:    item.title,
    quantity: item.quantity || 1,
    dosage:   item.dosage || null,
    items: [{
      product_id:    item.product_id ?? null,
      variant_id:    item.variant_id,
      title:         item.title,
      variant_title: item.variant_title ?? null,
      image:         item.image ?? null,
      price:         item.price ?? null,
      // Sin esto, un protocolo guardado perdería la pauta del péptido al reabrirlo.
      ...(item.peptido ? { peptido: item.peptido } : {}),
    }],
  }));
}

function componentesACarrito(components) {
  return (components || []).flatMap(comp => {
    const it = comp.items?.[0];
    if (!it) return [];

    // Dos formatos conviven. El del armador guarda la variante plana en el
    // ítem; el del builder viejo guarda el producto arriba y las variantes
    // anidadas en items[].variants[]. Leer solo el plano dejaba el carrito
    // vacío al abrir una plantilla vieja: 33 protocolos de 8 profesionales.
    const v = it.variants?.[0] || {};
    const variantId = it.variant_id ?? v.variant_id;
    if (!variantId) return [];

    return [{
      variant_id:    variantId,
      product_id:    it.product_id ?? null,
      title:         it.title || comp.label || comp.componente || "Producto",
      variant_title: it.variant_title ?? v.variant_title ?? null,
      image:         it.image ?? it.image_url ?? null,
      price:         it.price ?? v.price ?? 0,
      quantity:      comp.quantity || 1,
      dosage:        comp.dosage || { amount: 1, unit: "cápsula", momentos: [], acompanamiento: "", nota: "", meta: null },
      ...(it.peptido ? { peptido: it.peptido } : {}),
    }];
  });
}

const FEATURED = [
  { handle: "vitamina-d-en-mexico",     label: "Vitamina D3", desc: "Regulación del calcio, inmunidad y salud ósea",          icon: Sun,          from: "from-amber-400",   to: "to-orange-500"  },
  { handle: "enzimas-digestivas",       label: "Enzimas",      desc: "Digestión eficiente y absorción óptima de nutrientes",   icon: FlaskConical, from: "from-emerald-500", to: "to-teal-700"    },
  { handle: "suplementos-con-magnesio", label: "Magnesio",     desc: "Función muscular, sueño y sistema nervioso",             icon: Zap,          from: "from-[#2BB9B8]",   to: "to-blue-700"    },
  { handle: "omega-3-en-mexico",        label: "Omega 3",      desc: "Salud cardiovascular, cerebro y control inflamatorio",   icon: Droplets,     from: "from-blue-500",    to: "to-indigo-600"  },
];

// Destino del banner "Marcas Profesionales". Va por handle y no por posición en
// FEATURED: apuntaba a FEATURED[1], así que al reordenar las destacadas el
// banner terminó abriendo Enzimas.
const PRO_COLLECTION = { handle: "marcas-profesionales", label: "Marcas Profesionales" };

// Destino del banner "Novedades". La colección se llama "novedades" en Shopify,
// en minúscula; el label es el que ve el profesional en el encabezado.
const NOVEDADES_COLLECTION = { handle: "novedades", label: "Novedades" };

const NAV_TABS = [
  ...FEATURED,
  // Handles adicionales — sin duplicar los que ya están en FEATURED
  { handle: "nad-suplemento",              label: "NAD+"           },
  { handle: "proteinas",                   label: "Proteínas"      },
  { handle: "vitaminas",                   label: "Vitaminas"      },
  { handle: "inositol-en-mexico",          label: "Inositol"       },
  { handle: "berberina-en-mexico",         label: "Berberina"      },
  { handle: "melena-de-leon-o-lions-mane", label: "Melena de León" },
  { handle: "mas-vendidos",               label: "Más Vendidos"   },
];

const fmtMXN = (n) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(Number(n) || 0);

// ── useFavorites — Supabase (auth) + localStorage (fallback / no-auth) ────────
// ── Stock en consignación ─────────────────────────────────────────────────────
// Lo que el profesional tiene físicamente en su consultorio. Sirve para
// marcarlo mientras arma el protocolo: lo que ya tiene ahí se le puede
// entregar al paciente en la consulta, sin esperar envío.
// Lo que se muestra como disponible a un profesional "fantasma"; en pantalla se ve como ∞
const UNIDADES_INFINITAS = 9999;
const verUnidades = (n) => (n >= UNIDADES_INFINITAS ? "∞" : n);

function useConsignacion(customerId) {
  const [disponibles, setDisponibles] = useState({});   // variant_id → unidades
  const [puedeCobrar, setPuedeCobrar] = useState(false); // ¿hay pasarela de pago?
  const [efectivoHabilitado, setEfectivoHabilitado] = useState(false); // cobro en efectivo
  const [infinito, setInfinito] = useState(false); // profesional "fantasma" (pruebas): todo el catálogo disponible

  useEffect(() => {
    if (!customerId) return;
    fetch("/api/consignment")
      .then(r => r.json())
      .then(d => {
        if (!d.ok) return;
        setDisponibles(d.disponibles || {});
        setPuedeCobrar(Boolean(d.puede_cobrar));
        setEfectivoHabilitado(Boolean(d.efectivo));
        setInfinito(Boolean(d.infinito));
      })
      .catch(() => {});
  }, [customerId]);

  // Unidades disponibles de una variante (0 si no tiene)
  const enConsultorio = useCallback(
    (variantId) => infinito ? UNIDADES_INFINITAS : Number(disponibles[String(variantId)] || 0), [disponibles, infinito]);

  // ¿Alguna variante de este producto está en el consultorio?
  const productoEnConsultorio = useCallback((product) =>
    infinito ? UNIDADES_INFINITAS : (product?.variants || []).reduce(
      (max, v) => Math.max(max, Number(disponibles[String(v.variant_id)] || 0)), 0),
    [disponibles, infinito]);

  return { disponibles, enConsultorio, productoEnConsultorio, puedeCobrar, efectivoHabilitado,
           tieneAlgo: infinito || Object.keys(disponibles).length > 0 };
}

function useFavorites(customerId) {
  const [favorites, setFavorites] = useState({});

  // Carga inicial + migración localStorage→Supabase
  useEffect(() => {
    const LOCAL_KEY = "vh_fav_products";

    if (!customerId) {
      // Sin sesión → usar solo localStorage
      try {
        const s = localStorage.getItem(LOCAL_KEY);
        if (s) setFavorites(JSON.parse(s));
      } catch {}
      return;
    }

    // Con sesión → cargar desde Supabase
    fetch("/api/favoritos")
      .then(r => r.json())
      .then(async d => {
        if (!d.ok) throw new Error(d.error);

        // Construir mapa product_id → product_data
        const remote = {};
        for (const f of d.favorites || []) remote[f.product_id] = f.product_data;

        // Migrar favoritos que estaban en localStorage y no están en Supabase
        try {
          const local = JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}");
          const toMigrate = Object.entries(local).filter(([pid]) => !remote[pid]);
          if (toMigrate.length > 0) {
            const payload = toMigrate.map(([product_id, product_data]) => ({ product_id, product_data }));
            const res = await fetch("/api/favoritos", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
            if ((await res.json()).ok) {
              toMigrate.forEach(([pid, data]) => { remote[pid] = data; });
              localStorage.removeItem(LOCAL_KEY); // localStorage ya no necesario
            }
          } else if (Object.keys(local).length > 0) {
            localStorage.removeItem(LOCAL_KEY); // limpiar igual si todo ya estaba en remoto
          }
        } catch {}

        setFavorites(remote);
      })
      .catch(() => {
        // Supabase no disponible → caer en localStorage
        try {
          const s = localStorage.getItem(LOCAL_KEY);
          if (s) setFavorites(JSON.parse(s));
        } catch {}
      });
  }, [customerId]);

  const toggleFavorite = useCallback((product) => {
    const snapshot = {
      product_id: product.product_id, title: product.title,
      image_url: product.image_url || null, brand: product.brand || null,
      min_price: product.min_price || null, is_professional: product.is_professional || false,
      commission_percent: product.commission_percent || 0,
      componente: product.componente || null, variants: product.variants || [],
      all_out_of_stock: product.all_out_of_stock || false,
      level_1: product.level_1 || null, level_2: product.level_2 || null, level_3: product.level_3 || null,
    };

    setFavorites(prev => {
      const next = { ...prev };
      const isNowFav = !next[product.product_id];

      if (isNowFav) {
        next[product.product_id] = snapshot;
      } else {
        delete next[product.product_id];
      }

      // Persistir
      if (customerId) {
        if (isNowFav) {
          fetch("/api/favoritos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ product_id: product.product_id, product_data: snapshot }),
          }).catch(() => {});
        } else {
          fetch(`/api/favoritos?product_id=${product.product_id}`, { method: "DELETE" }).catch(() => {});
        }
      } else {
        try { localStorage.setItem("vh_fav_products", JSON.stringify(next)); } catch {}
      }

      return next;
    });
  }, [customerId]);

  const isFavorite   = useCallback((id) => !!favorites[id], [favorites]);
  const favoriteList = Object.values(favorites);
  return { favoriteList, toggleFavorite, isFavorite };
}

// ── Protocol Indicator ────────────────────────────────────────────────────────
function ProtocolIndicator({ carrito, total, patientData, onPatientChange, onGoToDraft, onClear, onRemoveItem }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  if (carrito.length === 0) {
    return (
      <button onClick={onGoToDraft}
        className="flex items-center gap-2 bg-white border border-[#D0E4EC] text-[#5B7A8C] px-4 py-2 rounded-lg text-sm font-semibold hover:bg-[#F7F9FB] hover:border-[#2BB9B8] hover:text-[#1b3f7a] transition-all">
        <ShoppingBag size={14} /> Crear protocolo
      </button>
    );
  }
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 bg-[#1b3f7a] text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-[#162d60] transition-all shadow-sm">
        <ShoppingBag size={14} />
        <span className="hidden sm:inline">Protocolo</span>
        <span className="bg-[#2BB9B8] text-[#0D2133] text-xs font-bold px-1.5 py-0.5 rounded min-w-[20px] text-center tabular-nums">{carrito.length}</span>
        <span className="hidden sm:inline tabular-nums font-bold">{fmtMXN(total)}</span>
        <ChevronDown size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-[304px] bg-white rounded-xl shadow-2xl border border-[#D0E4EC] z-50 overflow-hidden">
          {/* Paciente */}
          <div className="px-4 pt-3 pb-3 border-b border-[#EEF3F7] bg-[#F7F9FB] space-y-2">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">Datos del paciente</p>
            <input type="text" placeholder="Nombre del paciente"
              value={patientData.nombre}
              onChange={e => onPatientChange({ ...patientData, nombre: e.target.value })}
              className="w-full border border-[#D0E4EC] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#2BB9B8] bg-white" />
            <div className="flex gap-1.5">
              <span className="text-[11px] font-bold text-[#1F8383] bg-[#E6F4F8] border border-[#C2DFE8] rounded-lg px-2 py-2 shrink-0 self-center">+521</span>
              <input type="tel" placeholder="Teléfono (opcional)" maxLength={10}
                value={patientData.telefono}
                onChange={e => onPatientChange({ ...patientData, telefono: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                className="flex-1 border border-[#D0E4EC] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#2BB9B8] bg-white" />
            </div>
          </div>
          {/* Productos */}
          <div className="max-h-48 overflow-y-auto divide-y divide-[#EEF3F7]">
            {carrito.map((item) => {
              const dos = item.dosage || {};
              const dTx        = dos.tomas
                ? (totalTomas(dos.tomas) ? `${totalTomas(dos.tomas)} ${pluralUnit(dos.meta?.tipo_dosis || dos.unit, totalTomas(dos.tomas))}/día` : null)
                : (dos.amount ? `${dos.amount} ${pluralUnit(dos.unit, dos.amount)}` : null);
              const momentoTxt = Array.isArray(dos.momentos) && dos.momentos.length ? dos.momentos.join(", ") : (dos.momento || "");
              return (
                <div key={item.variant_id} className="flex items-start gap-2.5 px-4 py-2.5">
                  {item.image
                    ? <img src={item.image} alt="" className="w-8 h-8 rounded object-contain shrink-0 bg-[#F7F9FB] border border-[#D0E4EC]" />
                    : <div className="w-8 h-8 rounded bg-[#F7F9FB] shrink-0 flex items-center justify-center text-[#B0C8D4]"><Package size={12} /></div>}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-[#1b3f7a] line-clamp-1">{item.title}</p>
                    {item.variant_title && <p className="text-[10px] text-[#5B7A8C]">{item.variant_title}</p>}
                    {dTx && <p className="text-[10px] text-[#1F8383] mt-0.5">{dTx}{momentoTxt ? ` · ${momentoTxt}` : ""}</p>}
                    <p className="text-[10px] font-extrabold text-[#1b3f7a] tabular-nums mt-0.5">{fmtMXN(item.price)}</p>
                  </div>
                  <button onClick={() => onRemoveItem(item.variant_id)} className="text-[#B0C8D4] hover:text-red-400 transition-colors shrink-0 mt-0.5"><X size={12} /></button>
                </div>
              );
            })}
          </div>
          {/* Footer */}
          <div className="border-t border-[#EEF3F7] p-3 space-y-2 bg-[#F7F9FB]">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#5B7A8C] font-semibold">Total</span>
              <span className="text-sm font-extrabold text-[#1b3f7a] tabular-nums">{fmtMXN(total)}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={() => { onClear(); setOpen(false); }} className="flex items-center gap-1 px-3 py-2 border border-[#D0E4EC] text-[#5B7A8C] text-xs rounded-lg hover:text-red-400 hover:border-red-200 transition-colors font-semibold">
                <Trash2 size={11} /> Limpiar
              </button>
              <button onClick={() => { onGoToDraft(); setOpen(false); }} className="flex-1 bg-[#1b3f7a] text-white text-xs py-2 rounded-lg font-semibold hover:bg-[#162d60] transition-colors">
                Ir al borrador →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Pauta por momento del día ────────────────────────────────────────────────
// Cada momento lleva su propia cantidad (en unidades): tocar suma una, el "−"
// resta. El total del día es la suma, sin multiplicar nada.
const ICONOS_MOMENTO = { "Mañana": Sunrise, "Mediodía": Sun, "Tarde": Sunset, "Noche": Moon, "Antes de dormir": BedDouble };

function TomasPicker({ tomas, onChange, unidad }) {
  const claves = [...MOMENTOS_TOMA, ...Object.keys(tomas).filter(k => !MOMENTOS_TOMA.includes(k))];
  const corta  = abreviarUnidad(unidad);
  const cambiar = (k, delta) => {
    const n = (Number(tomas[k]) || 0) + delta;
    const sig = { ...tomas };
    if (n > 0) sig[k] = Math.min(99, n); else delete sig[k];
    onChange(sig);
  };
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {claves.map(k => {
        const n = Number(tomas[k]) || 0;
        const on = n > 0;
        const Icono = ICONOS_MOMENTO[k] || Clock;
        const nombre = ETIQUETA_MOMENTO[k] || k;
        return (
          <div key={k} role="button" tabIndex={0}
            aria-label={`${nombre}: ${n} ${n === 1 ? "unidad" : "unidades"}. Tocar para sumar una`}
            onClick={() => cambiar(k, 1)}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cambiar(k, 1); }
              if (e.key === "Backspace" || e.key === "-") { e.preventDefault(); cambiar(k, -1); }
            }}
            className={`relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 px-0.5 rounded-xl border cursor-pointer select-none transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB9B8] ${
              on ? "bg-[#1b3f7a] border-[#1b3f7a] text-white shadow-md" : "bg-white border-[#D0E4EC] text-[#5B7A8C] hover:border-[#2BB9B8]"}`}>
            <Icono size={20} strokeWidth={1.8} />
            <span className="text-[11px] sm:text-xs font-bold whitespace-nowrap">{nombre}</span>
            <span className={`h-4 text-xs font-bold whitespace-nowrap ${on ? "text-[#7FE3DF]" : "text-[#A9BBC6]"}`}>{on ? `${n} ${corta}`.trim() : "+"}</span>
            {on && (
              <button type="button" aria-label={`Quitar una de ${nombre}`}
                onClick={e => { e.stopPropagation(); cambiar(k, -1); }}
                className="absolute -top-2 -right-1.5 w-6 h-6 rounded-full bg-white border border-[#D0E4EC] text-[#1b3f7a] text-base leading-none flex items-center justify-center shadow pb-0.5">−</button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// "Paciente: Tomar 2 cápsulas por la mañana…" + total del día
function ResumenToma({ tomas, unidad, meta, acomp, nota }) {
  const total = totalTomas(tomas);
  if (!total) {
    return (
      <div className="mt-3 rounded-lg border border-dashed border-orange-300 bg-orange-50 text-orange-700 text-sm font-bold px-3 py-2">
        Toca un momento del día para indicar la toma
      </div>
    );
  }
  const texto = buildInstruccion(null, unidad, [], acomp, meta, tomas);
  const notaTxt = (nota || "").trim();
  const dosis = total / unidadesPorDosis(meta);
  return (
    <div className="mt-3 rounded-lg border border-dashed border-[#BFDDE0] bg-white px-3 py-2 text-[13.5px] leading-snug text-[#0D2133]">
      <span className="text-[11px] text-[#5B7A8C]">Paciente: </span>{texto}
      {notaTxt && <span> {notaTxt}{/[.!?]$/.test(notaTxt) ? "" : "."}</span>}
      <span className="block mt-0.5 text-xs font-bold text-[#1F8383]">
        {total} {pluralUnit(unidad, total)} al día
        {meta?.dosis ? ` · ${Number.isInteger(dosis) ? dosis : dosis.toFixed(1)} ${dosis === 1 ? "dosis" : "dosis"} del fabricante` : ""}
      </span>
    </div>
  );
}

// ── DraftItem — card editable dentro del borrador ────────────────────────────
function DraftItem({ item, idx, onRemove, onUpdateDosage, onUpdateQuantity, onAbrirProducto, enConsultorio }) {
  const dos   = item.dosage || {};
  const smart = detectUnit(item.title, item.variant_title || "");
  const meta  = item.dosage?.meta;

  const [open,     setOpen]     = useState(false);
  const [unit,     setUnit]     = useState(dos.unit ?? smart);
  // Pauta por momento: { Mañana: 2, Noche: 1 } en unidades. Los protocolos viejos
  // (cantidad por toma + lista de momentos) se leen y se muestran ya convertidos.
  const [tomas,    setTomas]    = useState(() => tomasDeDosage(dos, meta));
  const [acomp,    setAcomp]    = useState(dos.acompanamiento ?? "");
  const [nota,     setNota]     = useState(dos.nota ?? "");
  const [qty,      setQty]      = useState(item.quantity ?? 1);

  // useRef garantiza que save() siempre lee los valores más recientes sin closure stale
  const latest = useRef({});
  latest.current = { unit, tomas, acomp, nota };

  const save = useCallback((overrides = {}) => {
    const { unit, tomas, acomp, nota } = { ...latest.current, ...overrides };
    // meta se preserva del dosage original — no se edita en el borrador
    onUpdateDosage(item.variant_id, dosageDesdeTomas({ tomas, unit, meta: item.dosage?.meta ?? null, acompanamiento: acomp, nota }));
  }, [item.variant_id, onUpdateDosage, item.dosage?.meta]); // eslint-disable-line

  const handleField = (setter, key, val) => { setter(val); save({ [key]: val }); };

  const cambiarTomas = (next) => {
    setTomas(next);        // actualiza UI
    save({ tomas: next }); // persiste en carrito
  };

  const unidadLbl   = meta?.tipo_dosis || unit;
  const momentos    = momentosOrdenados(tomas);
  const totalDia    = totalTomas(tomas);
  const bundlePlan  = item.bundlePlan || null;
  const activeTier  = getBundleTier(bundlePlan?.rules, qty);
  const dTx = totalDia ? `${totalDia} ${pluralUnit(unidadLbl, totalDia)}/día` : null;
  const dur = duracionDias({ meta, tomas, quantity: qty });
  // stock viene solo en protocolos recuperados; null = no se consultó
  // Unidades de este producto que el profesional ya tiene en su consultorio
  const enStock = enConsultorio ? enConsultorio(item.variant_id) : 0;
  // Agotado en la tienda: solo cuenta si su consultorio tampoco alcanza para lo que pide
  const sinStock = item.stock !== null && item.stock !== undefined && item.stock <= 0 && enStock < qty;
  // Un péptido no se toma por momentos del día: su pauta es la que quedó en la ficha
  // (dosis, unidades en la jeringa, frecuencia) y se cambia volviendo ahí.
  const pep = item.peptido || null;
  return (
    <div className="bg-white border border-[#D0E4EC] rounded-xl overflow-hidden">
      {/* Fila principal */}
      <div className="p-4 flex gap-3 items-start">
        <span className="text-[10px] font-extrabold text-[#5B7A8C] bg-[#F7F9FB] border border-[#D0E4EC] rounded-full w-6 h-6 flex items-center justify-center shrink-0 mt-0.5">{idx + 1}</span>
        {item.image
          ? <img src={item.image} alt="" className="w-14 h-14 rounded-lg object-contain shrink-0 bg-[#F7F9FB] border border-[#D0E4EC]" />
          : <div className="w-14 h-14 rounded-lg bg-[#F7F9FB] shrink-0 flex items-center justify-center text-[#B0C8D4] border border-[#D0E4EC]"><Package size={20} /></div>}
        <div className="flex-1 min-w-0">
          {/* El nombre vuelve a la ficha del producto: desde el borrador se
              necesita releer la descripción o la tabla nutricional. */}
          {onAbrirProducto && item.product_id ? (
            <button onClick={() => onAbrirProducto(item)}
              className="text-left text-sm font-bold text-[#1b3f7a] leading-snug hover:text-[#1F8383] hover:underline transition-colors">
              {item.title}
            </button>
          ) : (
            <p className="text-sm font-bold text-[#1b3f7a] leading-snug">{item.title}</p>
          )}
          {item.variant_title && <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#1F8383] mt-0.5">{item.variant_title}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {pep ? (
              <>
                <span className="bg-[#1b3f7a] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                  {pep.dosis != null ? `${pep.dosis} ${pep.unidad || "mg"} por aplicación` : "Sin dosis indicada"}
                </span>
                {pep.unidades != null && (
                  <span className="bg-[#E6F4F8] text-[#1F8383] text-[10px] font-bold px-2 py-0.5 rounded-full border border-[#C2DFE8]">
                    {pep.unidades} U en jeringa{pep.jeringa ? ` de ${pep.jeringa}` : ""}
                  </span>
                )}
                {pep.frecuencia && <span className="bg-[#F7F9FB] text-[#5B7A8C] text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[#D0E4EC]">{pep.frecuencia}</span>}
                {pep.agua_ml != null && <span className="bg-[#F7F9FB] text-[#5B7A8C] text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[#D0E4EC]">{pep.agua_ml} mL de agua</span>}
              </>
            ) : (
              <>
                {dTx && <span className="bg-[#1b3f7a] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">{dTx}</span>}
                {momentos.length > 0 && <span className="bg-[#F7F9FB] text-[#5B7A8C] text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[#D0E4EC]">{momentos.map(m => (ETIQUETA_MOMENTO[m] || m)).join(", ")}</span>}
                {acomp && <span className="bg-[#F7F9FB] text-[#5B7A8C] text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[#D0E4EC]">{acomp}</span>}
              </>
            )}
            {dur && (
              <span className="bg-[#E6F4F8] text-[#1F8383] text-[10px] font-bold px-2 py-0.5 rounded-full border border-[#C2DFE8] flex items-center gap-1">
                <CalendarDays size={9} /> {textoDuracion(dur.dias)}
              </span>
            )}
            {sinStock && (
              <span className="bg-red-50 text-red-500 border border-red-200 text-[10px] font-bold px-2 py-0.5 rounded-full">
                Sin stock
              </span>
            )}
            {enStock > 0 && (
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                enStock >= qty
                  ? "bg-[#2BB9B8] text-[#0D2133]"
                  : "bg-amber-50 text-amber-700 border border-amber-200"
              }`}>
                <Package size={9} />
                {enStock >= qty
                  ? "En tu consultorio"
                  : `Solo ${enStock} en tu consultorio`}
              </span>
            )}
          </div>
          {/* En un péptido la nota es la instrucción, que ya está arriba en los chips */}
          {nota && !pep && <p className="text-[10px] text-[#5B7A8C] mt-1.5 italic">📋 {nota}</p>}
          <div className="mt-2 space-y-1">
            <div className="flex items-center gap-3 flex-wrap">
              {/* Precio */}
              <p className="text-sm font-extrabold tabular-nums flex items-baseline gap-1.5">
                {activeTier ? (
                  <>
                    <span className="text-[#B0C8D4] line-through text-xs font-normal">{fmtMXN(item.price * qty)}</span>
                    <span className="text-emerald-600">{fmtMXN(item.price * qty * (1 - activeTier.pct / 100))}</span>
                    <span className="text-[10px] font-bold text-emerald-600">−{activeTier.pct}%</span>
                  </>
                ) : (
                  <>
                    <span className="text-[#1b3f7a]">{fmtMXN(item.price * qty)}</span>
                    {qty > 1 && <span className="text-[10px] font-normal text-[#5B7A8C]">({qty} × {fmtMXN(item.price)})</span>}
                  </>
                )}
              </p>
              {/* Selector de cantidad de frascos */}
              <div className="flex items-center bg-[#F7F9FB] border border-[#D0E4EC] rounded-lg">
                <button onClick={() => { const n = Math.max(1, qty - 1); setQty(n); onUpdateQuantity(item.variant_id, n); }}
                  className="w-7 h-7 flex items-center justify-center text-[#5B7A8C] hover:text-[#1b3f7a] font-bold transition-colors text-base">−</button>
                <span className="w-6 text-center text-xs font-extrabold text-[#1b3f7a] tabular-nums select-none">{qty}</span>
                <button onClick={() => { const n = qty + 1; setQty(n); onUpdateQuantity(item.variant_id, n); }}
                  className="w-7 h-7 flex items-center justify-center text-[#5B7A8C] hover:text-[#1b3f7a] font-bold transition-colors text-base">+</button>
              </div>
              <span className="text-[10px] text-[#B0C8D4]">{qty === 1 ? "frasco" : "frascos"}</span>
              {pep ? (
                // La pauta de un péptido se arma en su ficha, con la calculadora de reconstitución
                // al lado: ahí se ve cuántas unidades caen en la jeringa al cambiar la dosis.
                <button onClick={() => onAbrirProducto?.(item)}
                  className="flex items-center gap-1 text-[10px] font-bold text-[#1F8383] hover:text-[#1b3f7a] transition-colors ml-auto">
                  <Pencil size={10} /> Cambiar pauta
                </button>
              ) : (
                <button onClick={() => setOpen(o => !o)}
                  className="flex items-center gap-1 text-[10px] font-bold text-[#1F8383] hover:text-[#1b3f7a] transition-colors ml-auto">
                  <Pencil size={10} /> {open ? "Cerrar" : "Editar dosis"}
                </button>
              )}
            </div>
            {/* Hint bundle */}
            {bundlePlan?.rules?.length > 0 && (
              <p className="text-[10px] text-[#8AAAB8]">
                {bundlePlan.rules.map(r => `${r.qty}u = −${r.pct}%`).join(" · ")}
              </p>
            )}
          </div>
        </div>
        <button onClick={() => onRemove(item.variant_id)} className="text-[#B0C8D4] hover:text-red-400 transition-colors shrink-0 mt-0.5"><X size={14} /></button>
      </div>

      {/* Panel de edición inline */}
      {open && (
        <div className="border-t border-[#EEF3F7] bg-[#F7F9FB] px-4 py-4 space-y-4">
          {/* Cuándo y cuánto: cada momento lleva su cantidad */}
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-2">
              Cuándo y cuánto tomar <span className="normal-case font-normal text-[#B0C8D4]">(toca un momento para sumar)</span>
            </p>
            <TomasPicker tomas={tomas} onChange={cambiarTomas} unidad={unidadLbl} />
            {!meta?.tipo_dosis && (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[11px] text-[#8AAAB8]">Unidad</span>
                <select value={unit} onChange={e => handleField(setUnit, "unit", e.target.value)}
                  className="w-auto min-w-[90px] max-w-[140px] border border-[#D0E4EC] rounded-lg px-2.5 py-1.5 text-sm text-[#1b3f7a] focus:outline-none focus:border-[#2BB9B8] bg-white">
                  {DOSE_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            )}
            <ResumenToma tomas={tomas} unidad={unidadLbl} meta={meta} acomp={acomp} nota={nota} />
            {meta?.tipo_dosis && meta?.dosis != null && (
              <p className="text-[11px] text-[#8AAAB8] mt-1.5">
                Porción del fabricante: <span className="font-semibold">{meta.dosis} {meta.tipo_dosis}</span>
                {meta.total_dosis && <span className="text-[#B0C8D4]"> · {meta.total_dosis} dosis por frasco</span>}
              </p>
            )}
            {dur && (
              <div className="mt-2 bg-[#F4FAFB] border border-[#C2DFE8] rounded-lg px-3 py-2 flex items-start gap-2">
                <CalendarDays size={13} className="text-[#1F8383] mt-0.5 shrink-0" />
                <p className="text-[11px] text-[#5B7A8C] leading-relaxed">
                  <span className="font-bold text-[#1b3f7a]">Alcanza para {textoDuracion(dur.dias)}</span>
                  {" · "}{dur.porDia} dosis al día
                  {dur.frascos > 1 ? ` con ${dur.frascos} frascos` : ""}
                </p>
              </div>
            )}
          </div>
          {/* Acompañamiento */}
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-1.5">Acompañamiento</p>
            <div className="flex flex-wrap gap-1.5">
              {ACOMP.map(a => (
                <button key={a} onClick={() => handleField(setAcomp, "acompanamiento", acomp === a ? "" : a)}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-colors ${acomp === a ? "bg-[#2BB9B8] text-[#0D2133] border-[#2BB9B8]" : "bg-white text-[#5B7A8C] border-[#D0E4EC] hover:border-[#2BB9B8]"}`}>
                  {a}
                </button>
              ))}
            </div>
          </div>
          {/* Nota */}
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-1.5">Nota <span className="normal-case font-normal text-[#B0C8D4]">(opcional)</span></p>
            <input type="text" placeholder="ej. Tomar durante 3 meses" value={nota}
              onChange={e => handleField(setNota, "nota", e.target.value)}
              className="w-full border border-[#D0E4EC] rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#2BB9B8] bg-white" />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Draft View ────────────────────────────────────────────────────────────────
function DraftView({ carrito, patientData, onPatientChange, customerId, protocoloOrigen, onGuardar, guardando, onBack, onRemoveItem, onClear, onUpdateDosage, onUpdateQuantity, onAbrirProducto, enConsultorio, puedeCobrar, efectivo }) {
  const [loading, setLoading]         = useState(false);
  const [modalEfectivo, setModalEfectivo] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState(null);
  const [whatsappUrl, setWhatsappUrl] = useState(null);
  const [enviadoVambe, setEnviadoVambe] = useState(false); // el mensaje salió por Vambe, no por wa.me
  // En qué va el WhatsApp de Vambe: { fase: pendiente|enviado|entregado|leido|fallo, motivo? }
  const [estadoEnvio, setEstadoEnvio] = useState(null);
  const [modoLink, setModoLink] = useState(false); // true = solo se está armando el link (sin teléfono)
  const sondeo = useRef(0);
  // Pregunta cada pocos segundos cómo va el mensaje, hasta que se lea, falle o pasen ~50 s
  // Avisa que el protocolo salió hacia el paciente por la vía del profesional (queda en sharecarts.compartido_*)
  const tokenEnvio = useRef(null);
  const marcarCompartido = (via) => {
    if (!tokenEnvio.current) return;
    fetch("/api/protocolo/compartido", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: tokenEnvio.current, via }) }).catch(() => {});
  };
  const sondearEstado = async (tokenCarrito) => {
    const id = ++sondeo.current;
    for (let n = 0; n < 20; n++) {
      await new Promise(r => setTimeout(r, n === 0 ? 1500 : 2500));
      if (sondeo.current !== id) return;
      try {
        const r = await fetch(`/api/protocolo/estado-envio?token=${encodeURIComponent(tokenCarrito)}`, { cache: "no-store" });
        const d = await r.json();
        if (sondeo.current !== id) return;
        if (d.ok && d.estado !== "desconocido") {
          setEstadoEnvio({ fase: d.estado, motivo: d.motivo });
          if (d.final) return;
        }
      } catch { /* se vuelve a intentar */ }
    }
    // Pasó casi un minuto sin respuesta de Vambe: se deja de esperar y se ofrece mandarlo a mano
    if (sondeo.current === id) setEstadoEnvio(e => (e?.fase === "pendiente" ? { fase: "tardando" } : e));
  };
  const [error, setError]             = useState(null);
  const [errorEnvio, setErrorEnvio]   = useState(null); // avisos del botón "Enviar por WhatsApp", se muestran debajo de él
  const [copied, setCopied]           = useState(false);
  const [avisoGuardado, setAvisoGuardado] = useState("");
  const [nombrePlantilla, setNombrePlantilla] = useState("");
  const [plantillaLista, setPlantillaLista]   = useState(false);
  const [modalBorrador, setModalBorrador]     = useState(false);
  const [nombreBorrador, setNombreBorrador]   = useState("");
  // Aviso previo al envío: "¿lo guardas como plantilla?"
  const [modalPlantilla, setModalPlantilla]   = useState(false);
  const [pasoPlantilla, setPasoPlantilla]     = useState("pregunta");   // pregunta | nombre
  const [nombreAviso, setNombreAviso]         = useState("");
  const [noPreguntar, setNoPreguntar]         = useState(false);
  const [errorPlantilla, setErrorPlantilla]   = useState("");
  const total = carrito.reduce((acc, p) => acc + (p.price || 0) * (p.quantity || 1), 0);
  // Un protocolo con péptidos se cobra distinto: con pedido borrador de Shopify en vez del
  // link de carrito, porque los péptidos no existen en Shopify. Ver protocoloBorrador.js.
  const hayPeptidos = carrito.some(p => esClavePeptido(p.variant_id));

  // Duración del protocolo: el producto que se termina primero marca cuándo
  // vuelve la paciente. Solo cuentan los que tienen dosis por frasco cargada.
  const duraciones = carrito
    .map(p => {
      const d = duracionDias({
        meta:     p.dosage?.meta,
        amount:   p.dosage?.amount,
        momentos: p.dosage?.momentos,
        tomas:    p.dosage?.tomas,
        quantity: p.quantity,
      });
      return d ? { dias: d.dias, title: p.title } : null;
    })
    .filter(Boolean);
  const corto   = duraciones.length ? duraciones.reduce((a, b) => (b.dias < a.dias ? b : a)) : null;
  const largo   = duraciones.length ? duraciones.reduce((a, b) => (b.dias > a.dias ? b : a)) : null;
  const sinDato = carrito.length - duraciones.length;

  // Agotados: solo se sabe en protocolos recuperados, donde se consultó el stock
  const agotados = carrito.filter(p => p.stock !== null && p.stock !== undefined && p.stock <= 0
    && !(enConsultorio && enConsultorio(p.variant_id) >= (p.quantity || 1)));

  // Qué parte del protocolo puede entregar hoy mismo en la consulta y qué
  // parte hay que enviar. Con el cobro local todavía sin construir, por ahora
  // solo se informa.
  const enConsulta = enConsultorio
    ? carrito.filter(p => enConsultorio(p.variant_id) >= (p.quantity || 1))
    : [];
  const parciales = enConsultorio
    ? carrito.filter(p => {
        const hay = enConsultorio(p.variant_id);
        return hay > 0 && hay < (p.quantity || 1);
      })
    : [];

  // ── Cobro de la parte que entrega en mano ───────────────────────────────
  const [venta, setVenta]         = useState(null);   // la venta en curso

  // Mientras el cobro está pendiente, preguntamos si ya pagó. Cuando entre
  // Stripe esto sigue sirviendo: el webhook marca la venta y acá se ve.
  useEffect(() => {
    if (!venta?.id || venta.estado !== "pendiente") return;
    const t = setInterval(async () => {
      try {
        const r = await fetch(`/api/consignment/sale/${venta.id}`);
        const d = await r.json();
        if (d.ok && d.venta.estado !== "pendiente") {
          setVenta(v => ({ ...v, ...d.venta }));
        }
      } catch {}
    }, 3000);
    return () => clearInterval(t);
  }, [venta?.id, venta?.estado]);

  const guardarBorrador = async () => {
    const nombre = nombreBorrador.trim();
    if (!nombre) return;
    const r = await onGuardar({ status: "borrador", nombre });
    setModalBorrador(false);
    setAvisoGuardado(r.ok
      ? `Borrador "${nombre}" guardado. Lo puedes retomar desde el inicio del armador.`
      : `No se pudo guardar: ${r.error}`);
    setTimeout(() => setAvisoGuardado(""), 6000);
  };

  const guardarPlantilla = async () => {
    const nombre = nombrePlantilla.trim();
    if (!nombre) return;
    const r = await onGuardar({ status: "plantilla", nombre });
    if (r.ok) {
      setPlantillaLista(true);
      setNombrePlantilla("");
    } else {
      setAvisoGuardado(`No se pudo guardar: ${r.error}`);
    }
  };

  // ── Aviso "¿guardar como plantilla?" antes de abrir WhatsApp ─────────
  const CLAVE_NO_PREGUNTAR = "vh_no_preguntar_plantilla";
  const yaNoPregunta = () => {
    try { return localStorage.getItem(CLAVE_NO_PREGUNTAR) === "1"; } catch { return false; }
  };

  // Se pregunta solo si es un protocolo de verdad (2 productos o más), no vino ya de una
  // plantilla, no se guardó como plantilla hace un momento y no pidió que no se le vuelva a preguntar.
  const iniciarEnvio = () => {
    const faltaDato = !customerId || !patientData.telefono || patientData.telefono.replace(/\D/g, "").length < 10;
    const preguntar = carrito.length >= 2 && protocoloOrigen?.status !== "plantilla" && !plantillaLista && !yaNoPregunta();
    // Si falta la sesión o el teléfono, el envío mismo explica qué falta: no tiene sentido preguntar antes
    if (faltaDato || !preguntar) return handleCheckout();
    setPasoPlantilla("pregunta"); setNombreAviso(""); setErrorPlantilla(""); setNoPreguntar(false);
    setModalPlantilla(true);
  };

  const seguirSinGuardar = () => {
    if (noPreguntar) { try { localStorage.setItem(CLAVE_NO_PREGUNTAR, "1"); } catch {} }
    setModalPlantilla(false);
    handleCheckout();
  };

  const guardarPlantillaYEnviar = async () => {
    const nombre = nombreAviso.trim();
    if (!nombre) return;
    setErrorPlantilla("");
    const r = await onGuardar({ status: "plantilla", nombre });
    if (!r.ok) { setErrorPlantilla(`No se pudo guardar: ${r.error}`); return; }
    setPlantillaLista(true);
    setModalPlantilla(false);
    setAvisoGuardado(`Plantilla "${nombre}" guardada. La encuentras en el inicio del armador.`);
    setTimeout(() => setAvisoGuardado(""), 6000);
    handleCheckout();
  };

  // Compra personal: el profesional se compra a sí mismo lo que armó. Se crea el carrito de Shopify y se
  // abre para que lo pague; no se pide paciente ni teléfono, no se manda por WhatsApp y no sale correo de
  // protocolo (el correo solo sale en carritos con origen "protocolo"). La venta queda a su nombre, igual
  // que cualquier compra de un especialista.
  const [compraPersonalUrl, setCompraPersonalUrl] = useState(null);
  const comprarPersonal = async () => {
    if (!customerId) {
      setError("Tu sesión expiró. Vuelve a iniciar sesión para hacer tu compra.");
      return;
    }
    setLoading(true); setError(null);
    try {
      const res  = await fetch("/api/sharecart/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner_id: customerId, name: null, phone: null,
          items: carrito.map(p => ({ variant_id: p.variant_id, quantity: p.quantity || 1 })),
          extra: { compra_personal: true },
        }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "No se pudo armar tu compra");
      setCompraPersonalUrl(data.checkoutUrl);
      window.open(data.checkoutUrl, "_blank");
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  };

  // ¿Hay un teléfono completo? Con él se envía directo por WhatsApp; sin él solo se genera el link para copiar.
  const telefonoOk = patientData.telefono.replace(/\D/g, "").length === 10;
  const generarLink = () => handleCheckout({ soloLink: true });

  // { soloLink: true }: arma el protocolo y deja el link listo para copiar, sin teléfono y sin abrir ni mandar WhatsApp.
  const handleCheckout = async (opciones) => {
    const soloLink = opciones?.soloLink === true;
    setModoLink(soloLink);
    // Sin especialista identificado no se genera el protocolo: un carrito sin
    // owner_id no se puede atribuir y la venta queda sin comisión (caso #ORDVHMX17451).
    if (!customerId) {
      setErrorEnvio("Tu sesión expiró. Vuelve a iniciar sesión para enviar el protocolo — sin esto la venta no queda registrada a tu nombre.");
      return;
    }
    // Teléfono requerido solo para enviar por WhatsApp
    if (!soloLink && !telefonoOk) {
      setErrorEnvio("Ingresa el teléfono del paciente (10 dígitos) para enviar por WhatsApp");
      return;
    }
    setLoading(true); setError(null); setErrorEnvio(null); setEstadoEnvio(null); sondeo.current++;
    // Formato canónico de paciente — el mismo que usan los sharecarts de Shopify:
    // claves name/phone, teléfono siempre con prefijo +521 (si no está completo no se guarda)
    const patientName  = patientData.nombre?.trim() || "";
    const patientPhone = telefonoOk ? `+521${patientData.telefono}` : "";
    try {
      const res  = await fetch("/api/sharecart/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner_id: customerId, name: patientName, phone: patientPhone,
          items: carrito.map(p => ({ variant_id: p.variant_id, quantity: p.quantity || 1 })),
          extra: {
            patient_info: { name: patientName, phone: patientPhone },
            origen: "protocolo",
            // Si el protocolo salió de una plantilla o un borrador guardado,
            // queda registrado para poder medir cuánto se usan y cuánto venden.
            ...(protocoloOrigen?.id ? {
              protocol_id:     protocoloOrigen.id,
              protocol_name:   protocoloOrigen.name,
              protocol_status: protocoloOrigen.status,
            } : {}),
            dosis_map: Object.fromEntries(
              carrito.map(p => {
                const d = p.dosage || {};
                return [String(p.variant_id), {
                  // El péptido no se toma por horarios: su indicación es la pauta de aplicación
                  // que quedó en la ficha (dosis, unidades en la jeringa, frecuencia y vía).
                  instruccion:    p.peptido
                    ? (p.peptido.instruccion || d.nota || "")
                    : buildInstruccion(d.amount, d.unit, d.momentos || [], d.acompanamiento || "", d.meta || null, d.tomas || null),
                  ...(p.peptido ? { peptido: p.peptido } : {}),
                  dosis_amount:   d.amount   ?? null,
                  dosis_unit:     d.unit     ?? null,
                  momentos:       d.momentos ?? [],
                  ...(d.tomas ? { tomas: d.tomas } : {}),
                  acompanamiento: d.acompanamiento ?? null,
                  nota:           d.nota     ?? null,
                }];
              })
            ),
          },
        }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Error generando checkout");

      // Con cobro propio habilitado, el paciente paga en nuestra página y no en
      // Shopify: un solo pago por el protocolo completo, con el envío incluido.
      // El sharecart se crea igual, porque es lo que registra el protocolo y
      // sostiene la atribución.
      let url = data.checkoutUrl;
      // Solo cuando el protocolo lleva algo que se entrega en el consultorio. Un
      // protocolo que se envía todo sigue el flujo de siempre (carrito de Shopify).
      // Con péptidos no: el protocolo ya se cobró con un borrador de Shopify (un solo pago, con
      // su envío), y la venta de consultorio no entiende líneas que no son variantes de Shopify.
      if (puedeCobrar && enConsulta.length > 0 && !hayPeptidos) {
        const rv = await fetch("/api/consignment/sale", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sharecart_token: data.token,
            patient_name:  patientName || null,
            patient_phone: patientPhone || null,
            items: carrito.map(p => ({
              variant_id: p.variant_id,
              quantity:   p.quantity || 1,
              entrega:    enConsulta.some(e => e.variant_id === p.variant_id) ? "mano" : "envio",
            })),
          }),
        });
        const dv = await rv.json();
        if (!dv.ok) throw new Error(dv.error || "No se pudo generar el cobro");
        url = `${window.location.origin}${dv.payment_url}`;
        setVenta({ ...dv.venta, payment_url: dv.payment_url });
      }

      // Plan del paciente: el link que recibe es la página pro.vitahub.mx/cart/<slug>, donde él
      // ajusta su pedido; al comprar se genera el sharecart de ese momento. Apagado por defecto:
      // solo con NEXT_PUBLIC_PLAN_PACIENTE=1. Si falla se manda el link directo de siempre.
      // Con péptidos no: esa página arma un carrito de Shopify con las variantes del protocolo,
      // y un péptido no tiene variante. El paciente recibe el link del borrador.
      if (process.env.NEXT_PUBLIC_PLAN_PACIENTE === "1" && url === data.checkoutUrl && !hayPeptidos) {
        try {
          const rp = await fetch("/api/protocolo-paciente", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: data.token }),
          });
          const dp = await rp.json();
          if (dp.ok && dp.url) url = dp.url;
        } catch { /* se queda el link directo */ }
      }

      tokenEnvio.current = data.token;
      setCheckoutUrl(url);
      if (soloLink) { setWhatsappUrl(null); setEnviadoVambe(false); return; }
      // Componer y abrir WhatsApp automáticamente
      const saludo  = patientName ? `¡Hola ${patientName}!` : "¡Hola!";
      const mensaje = `${saludo} 🌿 Te comparto tu protocolo de suplementación personalizado:\n\n${url}\n\nCualquier duda, con gusto te ayudo.`;
      const wa = `https://wa.me/521${patientData.telefono}?text=${encodeURIComponent(mensaje)}`;
      setWhatsappUrl(wa);
      setEnviadoVambe(false);

      // Envío automático por Vambe (plantilla aprobada). Apagado por defecto: solo con
      // NEXT_PUBLIC_VAMBE_ENVIO=1 (y VAMBE_ENVIO_PROTOCOLO=1 en el servidor). No aplica al cobro propio
      // de consultorio. Si Vambe falla o está apagado, se abre WhatsApp con el link como siempre.
      let salioPorVambe = false;
      let fallo = null; // si se intentó por Vambe y no salió: el motivo para el profesional
      if (process.env.NEXT_PUBLIC_VAMBE_ENVIO === "1" && !(puedeCobrar && enConsulta.length > 0)) {
        try {
          const rv = await fetch("/api/protocolo/enviar-whatsapp", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: data.token }),
          });
          const dv = await rv.json();
          salioPorVambe = !!(dv.ok && dv.enviado);
          // 503 = el envío automático está apagado: se abre WhatsApp como siempre, sin aviso
          if (!salioPorVambe && rv.status !== 503) fallo = dv.motivoTexto || dv.error || "No se pudo enviar el mensaje.";
        } catch { fallo = "No pudimos conectar para enviar el mensaje. Revisa tu internet."; }
      }
      if (salioPorVambe) {
        setEnviadoVambe(true);
        setEstadoEnvio({ fase: "pendiente" });
        sondearEstado(data.token);
      } else if (fallo) {
        // Se avisa y se deja el botón de WhatsApp para que lo mande el profesional (no se abre solo)
        setEstadoEnvio({ fase: "fallo", motivo: fallo });
      } else { window.open(wa, "_blank"); marcarCompartido("whatsapp_personal"); }
    } catch (e) { setErrorEnvio(e.message); } finally { setLoading(false); }
  };
  const copy =() => { marcarCompartido("copiar_link"); navigator.clipboard.writeText(checkoutUrl); setCopied(true); setTimeout(() => setCopied(false), 2200); };

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-6">
      <button onClick={onBack} className="flex items-center gap-3 text-[#1b3f7a] text-sm font-bold mb-6 group">
        <span className="w-10 h-10 shrink-0 rounded-full border border-[#D0E4EC] bg-white flex items-center justify-center transition-all group-hover:border-[#2BB9B8] group-hover:shadow-[0_2px_8px_rgba(38,169,165,.18)]">
          <ArrowLeft size={18} strokeWidth={2.5} />
        </span>
        Volver al catálogo
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-6">
        {/* Lista de productos */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-extrabold text-[#1b3f7a]">Borrador del Protocolo</h2>
              {protocoloOrigen && (
                <p className="text-[11px] text-[#5B7A8C] mt-0.5">
                  {protocoloOrigen.status === "borrador" ? "Borrador guardado:" : "Desde la plantilla:"}{" "}
                  <span className="font-semibold text-[#1F8383]">{protocoloOrigen.name}</span>
                </p>
              )}
            </div>
            <button onClick={onClear} className="flex items-center gap-1 text-xs text-[#5B7A8C] hover:text-red-400 transition-colors font-semibold">
              <Trash2 size={11} /> Limpiar todo
            </button>
          </div>
          {avisoGuardado && (
            <p className="text-xs font-semibold text-[#1F8383] bg-[#E6F4F8] border border-[#C2DFE8] rounded-lg px-3 py-2">
              {avisoGuardado}
            </p>
          )}
          {hayPeptidos && (
            <div className="bg-[#F4FAFB] border border-[#C2DFE8] rounded-xl px-3.5 py-3 flex items-start gap-2.5">
              <FlaskConical size={14} className="text-[#1F8383] mt-0.5 shrink-0" />
              <p className="text-[11px] text-[#5B7A8C] leading-relaxed">
                <span className="font-bold text-[#1b3f7a]">Este protocolo lleva péptidos.</span>{" "}
                Se cobra con un pedido de Shopify a nombre del paciente, en un solo pago con su envío.
                El link no permite cambiar cantidades y no aplica descuentos por volumen.
              </p>
            </div>
          )}
          {carrito.length === 0 ? (
            <div className="bg-white border border-[#D0E4EC] rounded-xl p-8 text-center text-[#B0C8D4]">
              <Package size={32} className="mx-auto mb-2" />
              <p className="text-sm">Sin productos en el protocolo</p>
            </div>
          ) : carrito.map((item, idx) => (
            // La key incluye si ya tiene meta: cuando llega, el ítem se vuelve
            // a montar y el editor lee la dosis ya convertida a "número de dosis".
            <DraftItem key={`${item.variant_id}-${item.dosage?.meta ? 1 : 0}`} item={item} idx={idx}
              onRemove={onRemoveItem} onUpdateDosage={onUpdateDosage} onUpdateQuantity={onUpdateQuantity}
              onAbrirProducto={onAbrirProducto} enConsultorio={enConsultorio} />
          ))}
        </div>

        {/* Panel derecho */}
        <div className="space-y-4">
          {/* Datos paciente */}
          <div className="bg-white border border-[#D0E4EC] rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#F7F9FB] border-b border-[#EEF3F7]">
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">Datos del Paciente</p>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-1.5 block">Nombre</label>
                <input type="text" placeholder="Nombre del paciente"
                  value={patientData.nombre} onChange={e => onPatientChange({ ...patientData, nombre: e.target.value })}
                  className="w-full border border-[#D0E4EC] rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#2BB9B8]" />
              </div>
              <div>
                <label className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-1.5 block">
                  Teléfono <span className="normal-case font-normal text-[#1F8383]">para WhatsApp</span>
                </label>
                <div className="flex gap-2">
                  <span className="text-xs font-bold text-[#1F8383] bg-[#E6F4F8] border border-[#C2DFE8] rounded-lg px-2.5 py-2.5 shrink-0">+521</span>
                  <input type="tel" placeholder="5512345678" maxLength={10}
                    value={patientData.telefono} onChange={e => { setErrorEnvio(null); onPatientChange({ ...patientData, telefono: e.target.value.replace(/\D/g, "").slice(0, 10) }); }}
                    className={`flex-1 border rounded-lg px-3 py-2.5 text-sm focus:outline-none transition-colors
                      ${patientData.telefono.length === 10 ? "border-[#2BB9B8] bg-[#F4FAFB]" : "border-[#D0E4EC] focus:border-[#2BB9B8]"}`} />
                </div>
              </div>

              {/* Envío por WhatsApp (tarjeta): justo debajo del teléfono para no recorrer el panel.
                  Hoy abre un link de wa.me; el envío automático por Vambe se conecta después. */}
              {/* Envío: todo en el mismo lugar. Espera (spinner) → Enviado → Entregado → Leído, o falla y se ofrece mandarlo a mano */}
              {loading && (
                <div role="status" className="flex items-center gap-2.5 bg-[#F4FAFB] border border-[#C2DFE8] rounded-lg px-3 py-3 text-xs font-semibold text-[#1b3f7a]">
                  <span className="w-4 h-4 shrink-0 border-2 border-[#C2DFE8] border-t-[#2BB9B8] rounded-full animate-spin" />
                  {modoLink ? "Generando el link…" : "Preparando y enviando el protocolo…"}
                </div>
              )}
              {checkoutUrl && !loading && (
                <div className="space-y-2.5">
                  {!estadoEnvio && <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#1F8383]">Protocolo listo para enviar</p>}
                {estadoEnvio && (() => {
                  const quien = patientData.nombre?.trim() || "tu paciente";
                  const f = estadoEnvio.fase;
                  if (f === "fallo") return (
                    <div role="alert" className="text-xs bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 space-y-0.5">
                      <p className="font-bold text-amber-800">No se pudo enviar por WhatsApp</p>
                      <p className="text-amber-800 leading-snug">{estadoEnvio.motivo} Puedes mandárselo tú desde tu WhatsApp.</p>
                    </div>
                  );
                  const texto = f === "tardando" ? "Sigue en proceso. Si tarda, puedes mandárselo tú desde tu WhatsApp."
                    : f === "leido" ? `${quien} ya lo leyó`
                    : f === "entregado" ? `Entregado a ${quien}`
                    : f === "enviado" ? `Enviado a ${quien}`
                    : `Enviando a ${quien}…`;
                  const marca = f === "leido" ? "✓✓" : f === "entregado" ? "✓✓" : f === "enviado" ? "✓" : "";
                  return (
                    <p role="status" className={`text-xs font-semibold rounded-lg px-3 py-2.5 border ${f === "pendiente" || f === "tardando" ? "text-[#1b3f7a] bg-white border-[#C2DFE8]" : "text-emerald-700 bg-emerald-50 border-emerald-200"}`}>
                      {f === "pendiente" && <span className="inline-block w-3.5 h-3.5 mr-2 align-[-2px] border-2 border-[#C2DFE8] border-t-[#2BB9B8] rounded-full animate-spin" />}{marca && <span className={`mr-1.5 font-extrabold ${f === "leido" ? "text-sky-500" : ""}`}>{marca}</span>}{texto}
                    </p>
                  );
                })()}

                  {estadoEnvio?.fase !== "pendiente" && (
                    <div className="space-y-2.5">
                {/* Acción principal: WhatsApp (si ya salió por Vambe, queda para reenviar por tu cuenta) */}
                {whatsappUrl ? (
                <>
                <button onClick={() => { window.open(whatsappUrl, "_blank"); marcarCompartido("whatsapp_personal"); }}
                className={enviadoVambe && estadoEnvio?.fase !== "fallo"
                ? "w-full border border-[#25D366] text-[#128C7E] bg-white text-sm py-2.5 rounded-lg font-semibold hover:bg-[#F0FBF4] transition-colors flex items-center justify-center gap-2"
                : "w-full bg-[#25D366] text-white text-sm py-2.5 rounded-lg font-semibold hover:bg-[#1ebe5b] transition-colors flex items-center justify-center gap-2"}>
                <MessageCircle size={15} /> {estadoEnvio?.fase === "fallo" ? "Enviarlo desde mi WhatsApp" : enviadoVambe ? "Abrir WhatsApp por mi cuenta" : "Abrir WhatsApp"}
                </button>
                {/* Salida de emergencia, a propósito discreta: el camino bueno es
                WhatsApp. Esto queda para cuando no se abre — pasa en laptops
                sin la sesión de WhatsApp Web vinculada. Sin PDF: la receta le
                llega a la paciente por mail cuando compra. */}
                <button onClick={copy} className="w-full text-[#1F8383] text-xs font-medium hover:underline transition-colors">
                {copied ? "¡Copiado!" : "¿No se abrió? Copiar link"}
                </button>
                </>
                ) : (
                /* Sin teléfono: el link es la acción principal, para pegarlo donde el profesional quiera */
                <button onClick={copy}
                className="w-full bg-[#1b3f7a] text-white text-sm py-2.5 rounded-lg font-semibold hover:bg-[#162d60] transition-colors flex items-center justify-center gap-2">
                {copied ? <Check size={15} /> : <LinkIcon size={15} />} {copied ? "¡Copiado!" : "Copiar link"}
                </button>
                )}
                    </div>
                  )}
                </div>
              )}

              {!checkoutUrl && !loading && (telefonoOk ? (
                <button onClick={iniciarEnvio} disabled={loading || carrito.length === 0}
                  className="w-full bg-[#1b3f7a] text-white py-2.5 rounded-lg font-semibold text-xs disabled:opacity-50 hover:bg-[#162d60] transition-colors flex items-center justify-center gap-1.5">
                  <MessageCircle size={13} /> {loading ? "Generando…" : "Enviar por WhatsApp"}
                </button>
              ) : (
                <>
                  {/* El aviso va entre el teléfono y el botón, donde se lee antes de decidir */}
                  {patientData.telefono.length > 0 ? (
                    <p role="alert" className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 leading-snug">
                      El teléfono debe tener 10 dígitos (te faltan {10 - patientData.telefono.length}) para enviarlo directo por WhatsApp. Si no, genera el link y cópialo.
                    </p>
                  ) : (
                    <p className="text-xs font-medium text-[#1F8383] bg-[#E6F4F8] border border-[#C2DFE8] rounded-lg px-3 py-2 leading-snug">
                      Escribe el teléfono del paciente para enviarlo directo por WhatsApp, o genera el link y cópialo.
                    </p>
                  )}
                  <button onClick={generarLink} disabled={loading || carrito.length === 0}
                    className="w-full bg-[#1b3f7a] text-white py-2.5 rounded-lg font-semibold text-xs disabled:opacity-50 hover:bg-[#162d60] transition-colors flex items-center justify-center gap-1.5">
                    <LinkIcon size={13} /> {loading ? "Generando…" : "Generar link para copiar"}
                  </button>
                </>
              ))}
              {errorEnvio && <p role="alert" className="text-red-500 text-xs leading-snug">{errorEnvio}</p>}
            </div>
          </div>

          {/* Guardar como plantilla: aparte del envío, una vez que el protocolo ya salió */}
          {checkoutUrl && !loading && carrito.length >= 3 && protocoloOrigen?.status !== "plantilla" && (
            <div className="bg-[#E6F4F8] border border-[#C2DFE8] rounded-xl p-4 space-y-3">
              {/* Guardar como plantilla — solo si el protocolo tiene cuerpo y
                  no vino ya de una plantilla */}
              {(
                plantillaLista ? (
                  <div className="bg-white border border-[#C2DFE8] rounded-lg p-3">
                    <p className="text-xs font-semibold text-[#1F8383]">
                      Plantilla guardada. La vas a encontrar en el inicio del armador.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-[#C2DFE8] rounded-lg p-3 space-y-2">
                    <p className="text-xs text-[#5B7A8C] leading-snug">
                      Armaste un protocolo de {carrito.length} productos.
                      <span className="font-semibold text-[#1b3f7a]"> ¿Lo guardas como plantilla</span> para reutilizarlo?
                    </p>
                    <div className="flex gap-2">
                      <input type="text" value={nombrePlantilla} maxLength={60}
                        onChange={e => setNombrePlantilla(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") guardarPlantilla(); }}
                        placeholder="Ej: Protocolo tiroides"
                        className="flex-1 min-w-0 border border-[#D0E4EC] rounded-lg px-2.5 py-1.5 text-xs text-[#1b3f7a] placeholder:text-[#B0C8D4] focus:outline-none focus:border-[#2BB9B8]" />
                      <button onClick={guardarPlantilla} disabled={!nombrePlantilla.trim() || guardando}
                        className="bg-[#2BB9B8] text-[#0D2133] text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-[#26A3A2] transition-colors disabled:opacity-40 shrink-0">
                        Guardar
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}

          {/* Productos agotados — el checkout los va a rechazar, mejor avisar acá */}
          {agotados.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3.5">
              <p className="text-xs font-bold text-red-600">
                {agotados.length === 1 ? "Un producto sin stock" : `${agotados.length} productos sin stock`}
              </p>
              <p className="text-[11px] text-red-500 mt-1 leading-snug">
                {agotados.map(p => p.title).join(" · ")}
              </p>
              <p className="text-[11px] text-[#5B7A8C] mt-1.5 leading-snug">
                Quítalos o cámbialos: el protocolo no se puede enviar con productos agotados.
              </p>
            </div>
          )}

          {/* Resumen */}
          <div className="bg-white border border-[#D0E4EC] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-[#5B7A8C]">{carrito.length} producto{carrito.length !== 1 ? "s" : ""}</span>
              <span className="text-lg font-extrabold text-[#1b3f7a] tabular-nums">{fmtMXN(total)}</span>
            </div>

            {(enConsulta.length > 0 || parciales.length > 0) && (
              <div className="pt-3 border-t border-[#EEF3F7]">
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-1.5">
                  En tu consultorio
                </p>
                <p className="text-sm text-[#1b3f7a] leading-snug flex items-start gap-1.5">
                  <Package size={14} className="text-[#1F8383] mt-0.5 shrink-0" />
                  <span>
                    <span className="font-extrabold">{enConsulta.length}</span> de {carrito.length}{" "}
                    {carrito.length === 1 ? "producto" : "productos"} se los puedes entregar hoy
                  </span>
                </p>
                {parciales.length > 0 && (
                  <p className="text-[11px] text-[#5B7A8C] mt-1.5 leading-snug">
                    {parciales.length === 1 ? "De uno" : `De ${parciales.length}`} tienes menos unidades
                    de las que pusiste: el resto va por envío.
                  </p>
                )}
                {carrito.length > enConsulta.length && (
                  <p className="text-[10px] text-[#B0C8D4] mt-1.5">
                    Los demás se envían como siempre
                  </p>
                )}


              </div>
            )}

            {corto && (
              <div className="pt-3 border-t border-[#EEF3F7]">
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-1.5">
                  Duración estimada
                </p>
                <p className="text-sm text-[#1b3f7a] leading-snug flex items-start gap-1.5">
                  <CalendarDays size={14} className="text-[#1F8383] mt-0.5 shrink-0" />
                  {corto.dias === largo.dias ? (
                    <span>El protocolo alcanza para <span className="font-extrabold">{textoDuracion(corto.dias)}</span></span>
                  ) : (
                    <span>
                      Entre <span className="font-extrabold">{textoDuracion(corto.dias)}</span> y{" "}
                      <span className="font-extrabold">{textoDuracion(largo.dias)}</span>
                    </span>
                  )}
                </p>
                {corto.dias !== largo.dias && (
                  <p className="text-[11px] text-[#5B7A8C] mt-1.5 leading-snug">
                    Se termina primero <span className="font-semibold text-[#1b3f7a]">{corto.title}</span>,
                    a los {corto.dias} días. Súbele los frascos si quieres emparejar el protocolo.
                  </p>
                )}
                {sinDato > 0 && (
                  <p className="text-[10px] text-[#B0C8D4] mt-1.5">
                    {sinDato} producto{sinDato !== 1 ? "s" : ""} sin dosis por frasco cargada: no entra{sinDato !== 1 ? "n" : ""} en la cuenta
                  </p>
                )}
              </div>
            )}

            {/* Método de cobro: cómo se le cobra al paciente, o si la compra es del propio profesional */}
            {/* Con el protocolo ya listo y sin un cobro en curso que mostrar, la sección queda vacía: se oculta */}
            <div className={`pt-3 border-t border-[#EEF3F7] space-y-3.5 ${checkoutUrl && !(enConsulta.length > 0 && puedeCobrar && venta) ? "hidden" : ""}`}>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">
                Método de cobro
              </p>

              {/* Estado del cobro del paciente (esperando el pago, pagado o rechazado) */}
              {enConsulta.length > 0 && puedeCobrar && venta && (
                <div>
                  {venta.estado === "pagado" ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                      <p className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                        <Check size={13} /> Pagado · {fmtMXN(venta.total)}
                      </p>
                      <p className="text-[11px] text-emerald-600 mt-0.5">
                        Ya le puedes entregar los productos
                      </p>
                    </div>
                  ) : venta.estado === "cancelado" ? (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                      <p className="text-xs font-bold text-red-600">Pago rechazado</p>
                      <p className="text-[11px] text-red-500 mt-0.5 leading-snug">Para cobrar de nuevo, envía el protocolo otra vez.</p>
                      <button onClick={() => setVenta(null)}
                        className="text-[11px] font-semibold text-[#1F8383] hover:underline mt-1">
                        Entendido
                      </button>
                    </div>
                  ) : (
                    <div className="bg-[#F4FAFB] border border-[#C2DFE8] rounded-lg p-3 space-y-2">
                      <p className="text-xs text-[#5B7A8C] leading-snug">
                        Esperando el pago de <span className="font-bold text-[#1b3f7a]">{fmtMXN(venta.total)}</span>.
                        Muéstrale esta pantalla o mándale el link.
                      </p>
                      <div className="flex gap-2">
                        <a href={venta.payment_url} target="_blank" rel="noopener noreferrer"
                          className="flex-1 bg-[#1b3f7a] text-white text-xs font-semibold py-2 rounded-lg text-center hover:bg-[#162d60] transition-colors">
                          Abrir cobro
                        </a>
                        <button
                          onClick={() => navigator.clipboard?.writeText(`${window.location.origin}${venta.payment_url}`)}
                          className="px-3 border border-[#C2DFE8] text-[#1b3f7a] text-xs font-semibold rounded-lg hover:bg-white transition-colors">
                          Copiar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!checkoutUrl && (
                <>
                  {/* Efectivo: el profesional cobra en mano y la venta se le acumula para pagarla al cerrar el día */}
                  {enConsulta.length > 0 && efectivo?.habilitado && !venta && (
                    <div>
                      <p className="text-[11px] font-bold text-[#1b3f7a] mb-1.5">Efectivo</p>
                      {enConsulta.length > 0 && efectivo?.habilitado && !venta && (
                        <button
                          onClick={() => setModalEfectivo(true)}
                          className="w-full flex items-center justify-center gap-2 border border-[#2BB9B8] text-[#1F8383] bg-white text-sm font-semibold py-2.5 rounded-xl hover:bg-[#EAF8F8] transition-colors">
                          <Banknote size={15} />
                          Cobré por efectivo · {enConsulta.length} {enConsulta.length === 1 ? "producto" : "productos"}
                        </button>
                      )}
                      {enConsulta.length > 0 && efectivo?.habilitado && !venta && carrito.length > enConsulta.length && (
                        <p className="text-[10px] text-[#8AAAB8] mt-1.5 leading-snug">
                          El efectivo es solo para lo que tienes en tu consultorio. Lo demás se cobra con tarjeta.
                        </p>
                      )}
                    </div>
                  )}

                  {/* La tarjeta (enviar por WhatsApp) vive ahora bajo el teléfono, en "Datos del paciente" */}

                  {/* Compra personal: el profesional se la paga a sí mismo, no se manda a ningún paciente */}
                  <div>
                    <button onClick={comprarPersonal} disabled={loading || carrito.length === 0}
                      className="w-full flex items-center justify-center gap-1.5 border border-[#D0E4EC] text-[#5B7A8C] bg-white py-2 rounded-lg font-semibold text-xs hover:border-[#2BB9B8] hover:text-[#1F8383] transition-colors disabled:opacity-50">
                      <ShoppingBag size={13} /> Compra personal
                    </button>
                    <p className="text-[10px] text-[#B0C8D4] mt-1.5 leading-tight">
                      Para cuando tú pagas tu compra: no se envía a ningún paciente.
                    </p>
                    {compraPersonalUrl && (
                      <a href={compraPersonalUrl} target="_blank" rel="noopener noreferrer"
                        className="block mt-1.5 text-[11px] font-semibold text-[#1F8383] hover:underline">
                        ¿No se abrió? Abrir mi compra
                      </a>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Acciones */}
          {error && <p className="text-red-500 text-xs">{error}</p>}
          {!checkoutUrl && (
            <div className="space-y-2">
              {/* Guardar como plantilla: a la vista, sin esperar a enviar. Una plantilla se reusa
                  con otro paciente; el borrador de abajo es para seguir después con este. */}
              {carrito.length > 0 && protocoloOrigen?.status !== "plantilla" && (
                plantillaLista ? (
                  <div className="bg-[#F4FAFB] border border-[#C2DFE8] rounded-xl p-3.5">
                    <p className="text-xs font-semibold text-[#1F8383]">
                      Plantilla guardada. La encuentras en el inicio del armador.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-[#C2DFE8] rounded-xl p-3.5 space-y-2.5">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">Guardar como plantilla</p>
                      <p className="text-[11px] text-[#8AAAB8] leading-snug mt-0.5">
                        Para usar este protocolo de nuevo con otro paciente. No guarda los datos del paciente.
                      </p>
                    </div>
                    <input type="text" value={nombrePlantilla} maxLength={60}
                      onChange={e => setNombrePlantilla(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter") guardarPlantilla(); }}
                      placeholder="Nombre. Ej: Protocolo tiroides"
                      className="w-full border border-[#D0E4EC] rounded-lg px-3 py-2 text-sm text-[#1b3f7a] placeholder:text-[#B0C8D4] focus:outline-none focus:border-[#2BB9B8]" />
                    <button onClick={guardarPlantilla} disabled={!nombrePlantilla.trim() || guardando}
                      className="w-full bg-[#2BB9B8] text-[#0D2133] text-sm py-2.5 rounded-lg font-semibold hover:bg-[#26A3A2] transition-colors disabled:opacity-40">
                      {guardando ? "Guardando…" : "Guardar plantilla"}
                    </button>
                  </div>
                )
              )}
              {/* Guardar para seguir después: no envía nada al paciente */}
              {carrito.length > 0 && (
                <button onClick={() => { setNombreBorrador(protocoloOrigen?.status === "borrador" ? protocoloOrigen.name : ""); setModalBorrador(true); }}
                  disabled={guardando}
                  className="w-full flex items-center justify-center gap-2 border border-[#C2DFE8] text-[#1F8383] text-sm py-2.5 rounded-xl font-semibold hover:bg-[#F4FAFB] transition-colors disabled:opacity-50">
                  <Save size={14} />
                  {protocoloOrigen?.status === "borrador" ? "Actualizar borrador" : "Guardar borrador"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal: cobro en efectivo de lo que se entrega hoy en el consultorio */}
      {modalEfectivo && (
        <CobroEfectivoModal
          items={enConsulta.map(p => ({ variant_id: p.variant_id, title: p.title, variant_title: p.variant_title, price: p.price, quantity: p.quantity || 1 }))}
          patientName={patientData.nombre?.trim() || ""}
          patientPhone={patientData.telefono ? `+521${patientData.telefono}` : ""}
          extra={{
            dosis_map: Object.fromEntries(
              enConsulta.map(p => {
                const d = p.dosage || {};
                return [String(p.variant_id), {
                  instruccion:    buildInstruccion(d.amount, d.unit, d.momentos || [], d.acompanamiento || "", d.meta || null, d.tomas || null),
                  dosis_amount:   d.amount   ?? null,
                  dosis_unit:     d.unit     ?? null,
                  momentos:       d.momentos ?? [],
                  ...(d.tomas ? { tomas: d.tomas } : {}),
                  acompanamiento: d.acompanamiento ?? null,
                  nota:           d.nota     ?? null,
                }];
              })
            ),
            ...(protocoloOrigen?.id ? { protocolo: {
              protocol_id: protocoloOrigen.id, protocol_name: protocoloOrigen.name, protocol_status: protocoloOrigen.status,
            } } : {}),
          }}
          onRegistrar={efectivo.registrar}
          onClose={(registrado) => {
            setModalEfectivo(false);
            // Lo que ya se cobró y se entregó sale del protocolo; lo demás sigue para enviarse
            if (registrado) enConsulta.forEach(p => onRemoveItem(p.variant_id));
          }}
        />
      )}

      {/* Modal: antes de abrir WhatsApp, ofrecer guardar el protocolo como plantilla */}
      {modalPlantilla && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(13,33,51,0.72)]"
          onClick={() => setModalPlantilla(false)}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-xl" onClick={e => e.stopPropagation()}>
            {pasoPlantilla === "pregunta" ? (
              <>
                <h3 className="text-base font-extrabold text-[#1b3f7a]">¿Guardamos este protocolo como plantilla?</h3>
                <p className="text-xs text-[#5B7A8C] mt-1.5 leading-snug">
                  Así lo puedes usar de nuevo con otro paciente, sin armarlo desde cero. No se guardan los datos de este paciente.
                </p>
                <div className="flex gap-2 mt-4">
                  <button onClick={seguirSinGuardar}
                    className="flex-1 border border-[#D0E4EC] text-[#5B7A8C] text-sm py-2.5 rounded-lg font-semibold hover:bg-[#F7F9FB] transition-colors">
                    No, enviar
                  </button>
                  <button onClick={() => setPasoPlantilla("nombre")}
                    className="flex-1 bg-[#1b3f7a] text-white text-sm py-2.5 rounded-lg font-semibold hover:bg-[#162d60] transition-colors">
                    Sí, guardar
                  </button>
                </div>
                <label className="flex items-center gap-2 mt-4 text-xs text-[#5B7A8C] cursor-pointer select-none">
                  <input type="checkbox" checked={noPreguntar} onChange={e => setNoPreguntar(e.target.checked)}
                    className="accent-[#2BB9B8] w-3.5 h-3.5" />
                  No volver a preguntar
                </label>
              </>
            ) : (
              <>
                <h3 className="text-base font-extrabold text-[#1b3f7a]">Nombre de la plantilla</h3>
                <p className="text-xs text-[#5B7A8C] mt-1.5 leading-snug">
                  Al guardarla, se abre WhatsApp para enviar el protocolo.
                </p>
                <input autoFocus type="text" value={nombreAviso} maxLength={60}
                  onChange={e => setNombreAviso(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") guardarPlantillaYEnviar(); if (e.key === "Escape") setModalPlantilla(false); }}
                  placeholder="Ej: Protocolo tiroides"
                  className="w-full mt-3 border border-[#D0E4EC] rounded-lg px-3 py-2.5 text-sm text-[#1b3f7a] placeholder:text-[#B0C8D4] focus:outline-none focus:border-[#2BB9B8]" />
                {errorPlantilla && <p className="text-xs text-red-500 mt-2 leading-snug">{errorPlantilla}</p>}
                <div className="flex gap-2 mt-4">
                  <button onClick={() => setPasoPlantilla("pregunta")}
                    className="flex-1 border border-[#D0E4EC] text-[#5B7A8C] text-sm py-2.5 rounded-lg font-semibold hover:bg-[#F7F9FB] transition-colors">
                    Atrás
                  </button>
                  <button onClick={guardarPlantillaYEnviar} disabled={!nombreAviso.trim() || guardando}
                    className="flex-1 bg-[#2BB9B8] text-[#0D2133] text-sm py-2.5 rounded-lg font-semibold hover:bg-[#26A3A2] transition-colors disabled:opacity-40">
                    {guardando ? "Guardando…" : "Guardar y enviar"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: nombre del borrador */}
      {modalBorrador && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(13,33,51,0.72)]"
          onClick={() => setModalBorrador(false)}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-xl" onClick={e => e.stopPropagation()}>
            <h3 className="text-base font-extrabold text-[#1b3f7a]">
              {protocoloOrigen?.status === "borrador" ? "Actualizar borrador" : "Guardar borrador"}
            </h3>
            <p className="text-xs text-[#5B7A8C] mt-1 leading-snug">
              Ponle un nombre para reconocerlo después. No se guardan los datos del paciente.
            </p>
            <input autoFocus type="text" value={nombreBorrador} maxLength={60}
              onChange={e => setNombreBorrador(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") guardarBorrador(); if (e.key === "Escape") setModalBorrador(false); }}
              placeholder="Ej: Caso tiroides, faltan omegas"
              className="w-full mt-3 border border-[#D0E4EC] rounded-lg px-3 py-2.5 text-sm text-[#1b3f7a] placeholder:text-[#B0C8D4] focus:outline-none focus:border-[#2BB9B8]" />
            <div className="flex gap-2 mt-4">
              <button onClick={() => setModalBorrador(false)}
                className="flex-1 border border-[#D0E4EC] text-[#5B7A8C] text-sm py-2.5 rounded-lg font-semibold hover:bg-[#F7F9FB] transition-colors">
                Cancelar
              </button>
              <button onClick={guardarBorrador} disabled={!nombreBorrador.trim() || guardando}
                className="flex-1 bg-[#1b3f7a] text-white text-sm py-2.5 rounded-lg font-semibold hover:bg-[#162d60] transition-colors disabled:opacity-40">
                {guardando ? "Guardando…" : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tarjeta de borrador o plantilla guardada ─────────────────────────────────
function GuardadoCard({ protocolo, onAbrir, onBorrar }) {
  const [confirmando, setConfirmando] = useState(false);
  const productos = (protocolo.components || []).length;
  const fecha = new Date(protocolo.updated_at || protocolo.created_at)
    .toLocaleDateString("es-MX", { day: "numeric", month: "short" });

  return (
    <div className="bg-white border border-[#D0E4EC] rounded-xl p-4 flex items-start justify-between gap-3 hover:border-[#2BB9B8] transition-colors">
      <button onClick={() => onAbrir(protocolo)} className="text-left flex-1 min-w-0">
        <p className="text-sm font-bold text-[#1b3f7a] leading-snug line-clamp-2">
          {protocolo.name}
          {protocolo.es_ejemplo && (
            <span className="ml-2 align-middle text-[9px] font-extrabold uppercase tracking-widest text-[#1F8383] bg-[#E6F4F8] border border-[#C2DFE8] px-1.5 py-0.5 rounded">
              Ejemplo
            </span>
          )}
        </p>
        <p className="text-[11px] text-[#5B7A8C] mt-1">
          {protocolo.es_ejemplo
            ? `${productos} producto${productos !== 1 ? "s" : ""} · armado por Vitahub`
            : `${productos} producto${productos !== 1 ? "s" : ""} · ${fecha}`}
        </p>
      </button>
      {confirmando ? (
        <div className="flex items-center gap-1 shrink-0">
          <button onClick={() => onBorrar(protocolo.id)}
            className="text-[11px] font-semibold text-red-500 hover:underline">
            {protocolo.es_ejemplo ? "Ocultar" : "Borrar"}
          </button>
          <button onClick={() => setConfirmando(false)}
            className="text-[11px] text-[#8AAAB8] hover:text-[#1b3f7a]">No</button>
        </div>
      ) : (
        <button onClick={() => setConfirmando(true)} aria-label="Borrar"
          className="text-[#B0C8D4] hover:text-red-400 transition-colors shrink-0">
          <Trash2 size={13} />
        </button>
      )}
    </div>
  );
}

// ── Collection Card ───────────────────────────────────────────────────────────
function CollectionCard({ item, onClick, loading, imageUrl }) {
  return (
    <button onClick={() => onClick(item)} disabled={loading}
      className="group relative overflow-hidden rounded-xl border border-[#D0E4EC] flex h-[120px] sm:h-[132px] hover:shadow-md hover:border-[#2BB9B8]/40 transition-all disabled:opacity-60 text-left w-full">
      <div className="w-[38%] relative shrink-0 overflow-hidden">
        {imageUrl
          ? <img src={imageUrl} alt={item.label} className="absolute inset-0 w-full h-full object-cover" />
          : <div className={`absolute inset-0 bg-gradient-to-br ${item.from} ${item.to} flex items-center justify-center`}>
              {item.icon
                ? <item.icon size={44} className="text-white/90 drop-shadow" strokeWidth={1.5} />
                : <span className="text-4xl sm:text-5xl drop-shadow">{item.emoji}</span>
              }
            </div>}
      </div>
      <div className="flex-1 bg-[#F7F9FB] group-hover:bg-[#EEF3F7] transition-colors flex flex-col justify-center px-4 py-3">
        <p className="text-sm font-bold text-[#1b3f7a] leading-snug">{item.label}</p>
        <p className="text-xs text-[#5B7A8C] mt-1 leading-relaxed line-clamp-2">{item.desc}</p>
        <p className="text-xs font-semibold text-[#1F8383] mt-2.5 flex items-center gap-1">
          Explorar <ChevronRight size={11} className="group-hover:translate-x-0.5 transition-transform" />
        </p>
      </div>
    </button>
  );
}

// ── Solicitud de reposición ───────────────────────────────────────────────────
// Los productos sin stock se listan igual, al final. Desde acá el especialista
// le avisa al equipo que hay demanda; el endpoint resuelve quién lo pide por
// sesión, así que no hace falta pedirle ningún dato.
function RestockButton({ product, variant = null, size = "sm", seccion = "listado" }) {
  const [state, setState] = useState("idle"); // idle | sending | done | error

  // El SKU es lo que usa el equipo para reponer, así que tiene que viajar
  // siempre. Desde la ficha del producto hay una variante elegida; desde la
  // tarjeta del listado no hay ninguna, y entonces tomamos las del producto
  // —que al estar sin stock están todas—. Si hay varias presentaciones van
  // las dos, separadas por coma.
  const variantes = variant ? [variant] : (product.variants || []);
  const skus      = variantes.map(v => v?.sku).filter(Boolean);
  const sku       = skus.length ? [...new Set(skus)].join(", ") : null;
  const variantId = variant?.variant_id
    ?? (variantes.length === 1 ? variantes[0]?.variant_id : null);

  const solicitar = async (e) => {
    e.stopPropagation();
    if (state !== "idle" && state !== "error") return;
    setState("sending");
    try {
      const res = await fetch("/api/restock-request", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          product_id:    product.product_id,
          product_title: product.title,
          variant_id:    variantId,
          sku,
          seccion,
        }),
      });
      const data = await res.json();
      setState(data.ok ? "done" : "error");
    } catch {
      setState("error");
    }
  };

  const base = size === "lg"
    ? "w-full py-3.5 rounded-xl text-sm font-bold"
    : "w-full text-[11px] font-bold py-1.5 rounded-lg";

  if (state === "done") {
    return (
      <div className={`${base} border border-emerald-200 bg-emerald-50 text-emerald-600 text-center`}>
        ✓ Reposición solicitada
      </div>
    );
  }

  return (
    <button onClick={solicitar} disabled={state === "sending"}
      className={`${base} border text-center transition-all ${state === "error"
        ? "border-red-200 bg-red-50 text-red-500 hover:bg-red-100"
        : "border-[#D0E4EC] bg-white text-[#5B7A8C] hover:border-[#2BB9B8] hover:text-[#1b3f7a] disabled:opacity-60"}`}>
      {state === "sending" ? "Enviando…" : state === "error" ? "Reintentar" : "Solicitar reposición"}
    </button>
  );
}

// ── Product Card ──────────────────────────────────────────────────────────────
function ProductCard({ product, onClick, inProtocol, isFavorite, onFavorite, onQuickAdd, tourCard, tourComision, enConsultorio = 0 }) {
  // Agotado en la tienda pero con unidades en SU consultorio: para ella sigue disponible
  const soloConsultorio = product.all_out_of_stock && enConsultorio > 0;
  const outOfStock = product.all_out_of_stock && !soloConsultorio;
  return (
    <div data-tour={tourCard ? "producto-card" : undefined}
      className="bg-white rounded-xl border border-[#D0E4EC] overflow-hidden flex flex-col hover:shadow-md hover:border-[#2BB9B8]/40 transition-all group">
      {/* Imagen — click abre detalle */}
      <div onClick={() => onClick(product)} className="cursor-pointer">
        <div className="relative bg-[#F7F9FB] p-3 flex items-center justify-center" style={{ height: "148px" }}>
          {product.image_url
            ? <img src={product.image_url} alt={product.title} className={`h-full w-full object-contain ${outOfStock ? "opacity-40" : ""}`} />
            : <div className="flex items-center justify-center w-full h-full text-[#B0C8D4]"><Package size={32} /></div>}
          <div className="absolute top-2 left-2 flex flex-col gap-1">
            {product.is_professional && <span className="bg-[#1b3f7a] text-white text-[9px] font-extrabold px-2 py-0.5 rounded uppercase tracking-widest">PRO</span>}
            {outOfStock && <span className="bg-red-50 text-red-500 border border-red-200 text-[9px] font-extrabold px-2 py-0.5 rounded uppercase tracking-widest">Sin stock</span>}
            {/* Lo tiene en su consultorio: se lo puede entregar en la consulta */}
            {enConsultorio > 0 && (
              <span className="bg-[#2BB9B8] text-[#0D2133] text-[9px] font-extrabold px-2 py-0.5 rounded uppercase tracking-widest">
                {soloConsultorio ? "Solo en consultorio" : "En consultorio"} · {verUnidades(enConsultorio)}
              </span>
            )}
          </div>
          <button
            onClick={(e) => { e.stopPropagation(); onFavorite(product); }}
            className={`absolute top-2 right-2 w-7 h-7 flex items-center justify-center rounded-full border transition-all shadow-sm ${isFavorite(product.product_id) ? "bg-red-50 border-red-200 text-red-500" : "bg-white/90 border-[#D0E4EC] text-[#B0C8D4] hover:text-red-400 hover:border-red-200"}`}
          >
            <Heart size={12} fill={isFavorite(product.product_id) ? "currentColor" : "none"} />
          </button>
        </div>
      </div>
      {/* Info — click abre detalle */}
      <div onClick={() => onClick(product)} className="px-3 pt-2.5 pb-2 flex flex-col flex-1 gap-1 cursor-pointer">
        <p className="text-xs font-bold text-[#1b3f7a] leading-snug line-clamp-2">{product.title}</p>
        {product.commission_percent > 0 && (
          <p data-tour={tourComision ? "comision-badge" : undefined}
            className="text-[10px] font-extrabold text-[#1F8383]">+{product.commission_percent}% comisión</p>
        )}
        {/* La marca sale de Supabase, no del vendor de Shopify: ese trae
            distribuidores. Mismo cuerpo que la comisión pero sin negrita, para
            que informe sin competirle al precio. */}
        {product.brand && (
          <p className="text-[10px] text-[#5B7A8C] truncate">{product.brand}</p>
        )}
        <p className="text-sm font-extrabold text-[#1b3f7a] tabular-nums mt-auto pt-1">
          {product.min_price ? (product.variants?.length > 1 ? `desde ${fmtMXN(product.min_price)}` : fmtMXN(product.min_price)) : "—"}
        </p>
      </div>
      {/* Acción — agregar al protocolo, o estado sin stock */}
      {onQuickAdd && (
        <div className="px-3 pb-3 pt-1.5">
          {outOfStock ? (
            <RestockButton product={product} />
          ) : (
            <button
              onClick={(e) => { e.stopPropagation(); onQuickAdd(product); }}
              className={`w-full text-[11px] font-bold py-1.5 rounded-lg border transition-all ${inProtocol ? "bg-[#E6F4F8] text-[#1F8383] border-[#C2DFE8] hover:bg-[#C2DFE8]" : "bg-[#F7F9FB] text-[#1b3f7a] border-[#D0E4EC] hover:bg-[#1b3f7a] hover:text-white hover:border-[#1b3f7a]"}`}>
              {inProtocol ? "✓ En protocolo" : "+ Agregar"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ── Smart Suggestions ─────────────────────────────────────────────────────────
function SmartSuggestions({ componente, excludeId, onProductClick, isFavorite, onFavorite }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!componente) return;
    fetch(`/api/product-catalog?componente=${encodeURIComponent(componente)}`)
      .then(r => r.json())
      .then(d => setItems((d.items || []).filter(p => p.product_id !== excludeId && !p.all_out_of_stock).slice(0, 3)))
      .catch(() => {});
  }, [componente, excludeId]);
  if (!items.length) return null;
  return (
    <div className="border-t border-[#EEF3F7] pt-6 mt-6">
      <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-1">Sugerencias inteligentes</p>
      <p className="text-xs text-[#5B7A8C] mb-4">Productos con el mismo componente principal</p>
      <div className="grid grid-cols-3 gap-3">
        {items.map(p => (
          <ProductCard key={p.product_id} product={p} onClick={onProductClick}
            inProtocol={false} isFavorite={isFavorite} onFavorite={onFavorite} />
        ))}
      </div>
    </div>
  );
}

// ── Product Detail View ───────────────────────────────────────────────────────
function ProductDetailView({ product, onBack, backLabel, onAdd, onUpdate, onRemove, cartItem, isFavorite, onFavorite, onProductClick, onBreadcrumb, enConsultorio }) {
  const { customer: clienteActual } = useCustomer() || {};
  const esVitahuber = (clienteActual?.tags || "").split(",").some(t => t.trim().toLowerCase() === "vitahuber");
  const inCart = !!cartItem;
  // Unidades de una variante en el consultorio de ESTE profesional
  const enCons = (v) => (enConsultorio && v ? Number(enConsultorio(v.variant_id) || 0) : 0);
  const inStockVariants = (product.variants || []).filter(v => v.stock === null || v.stock > 0 || enCons(v) > 0);
  // La presentación que más unidades tiene en su consultorio, si tiene alguna
  const conUnidades = [...(product.variants || [])].filter(v => enCons(v) > 0).sort((a, b) => enCons(b) - enCons(a))[0];
  const [selectedVariant, setSelectedVariant] = useState(
    cartItem
      ? product.variants?.find(v => v.variant_id === cartItem.variant_id) || inStockVariants[0] || product.variants?.[0]
      : conUnidades || inStockVariants[0] || product.variants?.[0]
  );
  const smartUnit = detectUnit(product.title, selectedVariant?.variant_title || "");
  const [unit,     setUnit]     = useState(cartItem?.dosage?.unit ?? smartUnit);
  // Pauta por momento { Mañana: 2, Noche: 1 } (unidades). Mientras el profesional no
  // la toca, es la de lo guardado en el protocolo o, si el producto es nuevo, una
  // dosis del fabricante por la mañana: la gran mayoría usa la dosis por defecto.
  const [tomasEd,  setTomasEd]  = useState(cartItem?.dosage?.tomas ?? null);
  const [acomp,    setAcomp]    = useState(cartItem?.dosage?.acompanamiento ?? "");
  const [nota,     setNota]     = useState(cartItem?.dosage?.nota ?? "");
  const [notaAbierta, setNotaAbierta] = useState(!!(cartItem?.dosage?.nota));
  const [quantity, setQuantity] = useState(cartItem?.quantity ?? 1);
  // Cambió algo desde el último "agregar/actualizar"; para decidir qué dice el botón
  const [tocado,   setTocado]   = useState(false);
  const [descHtml,      setDescHtml]      = useState("");
  const [descLoading,   setDescLoading]   = useState(false);
  const [modoDeUso,     setModoDeUso]     = useState(null);
  const [tab,           setTab]           = useState("nutri");
  const [images,      setImages]      = useState([]);
  const [mainImg,     setMainImg]     = useState(product.image_url || null);
  const [zoomOpen,    setZoomOpen]    = useState(false);

  // Cerrar zoom con ESC
  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e) => { if (e.key === "Escape") setZoomOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomOpen]);
  const [variantMeta, setVariantMeta] = useState({}); // { variant_id: { tipo_dosis, dosis, total_unidades, total_dosis } }
  const [bundlePlan,  setBundlePlan]  = useState(null); // { label, rules: [{qty, pct}] } | null
  const [pautaSinMomento, setPautaSinMomento] = useState(false);
  const [pautaFab,    setPautaFab]    = useState(null); // pauta por momento que recomienda el fabricante

  // Cargar descripción + imágenes + metafields de variante + bundle plan
  useEffect(() => {
    setDescLoading(true);
    fetch(`/api/product-catalog?description=${product.product_id}`)
      .then(r => r.json())
      .then(d => {
        setDescHtml(d.descriptionHtml || "<p>Sin descripción disponible.</p>");
        setModoDeUso(d.modoDeUso || null);
        if (d.images?.length > 1) { setImages(d.images); setMainImg(d.images[0]); }
        if (d.variantMeta) setVariantMeta(d.variantMeta);
        if (d.bundlePlan)  setBundlePlan(d.bundlePlan);
        if (d.pautaFabricante) setPautaFab(d.pautaFabricante);
        setPautaSinMomento(!!d.pautaSinMomento);
      })
      .catch(() => {})
      .finally(() => setDescLoading(false));
  }, [product.product_id]);

  const meta      = variantMeta[String(selectedVariant?.variant_id)] || cartItem?.dosage?.meta || null;
  const unidadLbl = meta?.tipo_dosis || unit;

  // La unidad sigue a los metafields cuando cambia la presentación (si no hay nada guardado)
  useEffect(() => {
    if (!selectedVariant || cartItem) return;
    const m = variantMeta[String(selectedVariant.variant_id)];
    if (m?.tipo_dosis) setUnit(m.tipo_dosis);
  }, [selectedVariant?.variant_id, variantMeta]); // eslint-disable-line

  // Por defecto: lo que recomienda el fabricante (si está cargado); si no, una dosis por la mañana
  const tomasFabricante = pautaFab ?? tomasPorDefecto(meta);
  const tomas    = tomasEd ?? (cartItem ? tomasDeDosage(cartItem.dosage, meta) : tomasFabricante);
  const totalDia = totalTomas(tomas);
  const cambiarTomas = (t) => { setTomasEd(t); setTocado(true); };

  const sinStockTienda  = selectedVariant?.stock !== null && selectedVariant?.stock <= 0;
  const consultorioSel  = enCons(selectedVariant);
  // Agotado en la tienda pero con unidades en su consultorio: se puede agregar, hasta esas unidades
  const soloConsultorio = sinStockTienda && consultorioSel > 0;
  const outOfStock      = sinStockTienda && !soloConsultorio;
  const maxCantidad     = soloConsultorio ? consultorioSel : Infinity;
  const price      = selectedVariant?.price ?? product.min_price;

  // Precio y ganancia con los frascos que se llevan. La comisión se calcula sobre
  // lo que paga el paciente (ya con el descuento por cantidad), igual que al
  // acreditarla en la venta.
  const activeTier = getBundleTier(bundlePlan?.rules, quantity);
  const totalBase  = (price || 0) * quantity;
  const totalDsc   = activeTier ? totalBase * (1 - activeTier.pct / 100) : totalBase;
  const pctCom     = Number(product.commission_percent) || 0;
  const ganancia   = totalDsc * pctCom / 100;

  const dur = duracionDias({ meta, tomas, quantity });

  const handleAdd = () => {
    if (!selectedVariant || outOfStock || totalDia <= 0) return;
    const dosage = dosageDesdeTomas({ tomas, unit: unidadLbl, meta, acompanamiento: acomp, nota });
    // Con stock solo en el consultorio no se puede pedir más de lo que hay allí
    const cantidad = Math.min(quantity, maxCantidad);
    inCart ? onUpdate(cartItem.variant_id, selectedVariant, dosage, cantidad, bundlePlan)
           : onAdd(product, selectedVariant, dosage, cantidad, bundlePlan);
    setTocado(false);
  };

  const [linkCopiado, setLinkCopiado] = useState(false);
  const copiarLink = () => {
    const url = `${window.location.origin}/armador-carritos?producto=${product.product_id}`;
    navigator.clipboard?.writeText(url);
    setLinkCopiado(true);
    setTimeout(() => setLinkCopiado(false), 2200);
  };

  // Separar tabla HTML del resto de la descripción
  const tableRegex = /<table[\s\S]*?<\/table>/gi;
  const tableHtml = (descHtml.match(tableRegex) || []).join("");
  const textHtml  = descHtml.replace(tableRegex, "")
    .replace(/(<p>\s*<\/p>\s*)+/gi, "")
    .replace(/^\s*(<br\s*\/?>\s*)+/i, "")
    .trim();
  const porcionLabel = [
    meta?.dosis != null && meta?.tipo_dosis ? `${meta.dosis} ${meta.tipo_dosis}` : null,
    meta?.total_dosis != null ? `${meta.total_dosis} dosis por frasco` : null,
  ].filter(Boolean).join(" · ");

  const nutrients = product.nutrients || [];
  const hasMeta   = !!(meta?.tipo_dosis && meta?.dosis != null);
  const servingSize = hasMeta ? Number(meta.dosis) : (Number(product.serving_size) || meta?.dosis || 1);
  const porcionesDia = totalDia / servingSize;

  const pestanas = [
    (descLoading || tableHtml || nutrients.length || porcionLabel) && { id: "nutri", label: "Información nutricional" },
    (descLoading || textHtml) && { id: "sirve", label: "Para qué sirve" },
    modoDeUso && { id: "uso", label: "Modo de uso del fabricante" },
  ].filter(Boolean);
  const pestanaActiva = pestanas.find(p => p.id === tab)?.id ?? pestanas[0]?.id;

  const cargando = <p className="text-xs text-[#B0C8D4] text-center py-4">Cargando…</p>;

  // Texto y estado del botón principal
  const hayCambios = !inCart || tocado;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-4 pb-44 sm:pb-8">
      <div className="flex items-center justify-between gap-3 mb-3">
        <button onClick={onBack} aria-label={`Volver a ${backLabel || "la pantalla anterior"}`} className="flex items-center gap-3 text-[#1b3f7a] text-sm font-bold group min-w-0">
          <span className="w-10 h-10 shrink-0 rounded-full border border-[#D0E4EC] bg-white flex items-center justify-center transition-all group-hover:border-[#2BB9B8] group-hover:shadow-[0_2px_8px_rgba(38,169,165,.18)]">
            <ArrowLeft size={18} strokeWidth={2.5} />
          </span>
          <span className="truncate">{backLabel || "Volver"}</span>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          {/* Link a esta misma ficha dentro de PRO. Es una herramienta interna del
              equipo (solo abre con sesión de especialista), por eso solo lo ven
              los vitahubers. */}
          {esVitahuber && <button
            onClick={copiarLink}
            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border border-[#D0E4EC] bg-white text-[#1b3f7a] hover:text-[#1F8383] hover:border-[#2BB9B8] transition-all"
          >
            {linkCopiado ? <Check size={12} /> : <LinkIcon size={12} />}
            {linkCopiado ? "¡Copiado!" : "Copiar link"}
          </button>}
          <button
            onClick={() => onFavorite(product)}
            className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border transition-all ${isFavorite(product.product_id) ? "bg-red-50 border-red-200 text-red-500" : "border-[#D0E4EC] bg-white text-[#1b3f7a] hover:text-red-400 hover:border-red-200"}`}
          >
            <Heart size={12} fill={isFavorite(product.product_id) ? "currentColor" : "none"} />
            {isFavorite(product.product_id) ? "En favoritos" : "Favorito"}
          </button>
        </div>
      </div>

      {/* Breadcrumb de categorías — solo si el producto tiene niveles (en celular se omite: ocupa dos renglones) */}
      {onBreadcrumb && (product.level_1 || product.level_2 || product.level_3) && (
        <nav className="hidden sm:flex items-center gap-1 flex-wrap mb-3">
          <button onClick={() => onBreadcrumb(null, null, null)}
            className="text-[11px] text-[#8AAAB8] hover:text-[#1b3f7a] transition-colors font-medium">
            Inicio
          </button>
          {product.level_1 && (
            <>
              <span className="text-[#C2DFE8] text-[11px]">›</span>
              <button onClick={() => onBreadcrumb('l1', product.level_1, product)}
                className="text-[11px] text-[#8AAAB8] hover:text-[#1F8383] transition-colors font-medium">
                {product.level_1}
              </button>
            </>
          )}
          {product.level_2 && (
            <>
              <span className="text-[#C2DFE8] text-[11px]">›</span>
              <button onClick={() => onBreadcrumb('l2', product.level_2, product)}
                className="text-[11px] text-[#8AAAB8] hover:text-[#1F8383] transition-colors font-medium">
                {product.level_2}
              </button>
            </>
          )}
          {product.level_3 && (
            <>
              <span className="text-[#C2DFE8] text-[11px]">›</span>
              <button onClick={() => onBreadcrumb('l3', product.level_3, product)}
                className="text-[11px] text-[#8AAAB8] hover:text-[#1F8383] transition-colors font-medium">
                {product.level_3}
              </button>
            </>
          )}
          <span className="text-[#C2DFE8] text-[11px]">›</span>
          <span className="text-[11px] text-[#5B7A8C] font-semibold truncate max-w-[220px]">{product.title}</span>
        </nav>
      )}

      {/* Dos columnas: foto + información a la izquierda, panel de receta fijo a la derecha.
          En celular se apila: foto → receta → información. */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-6 lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-4">

          {/* Foto + miniaturas */}
          <div className="order-1 lg:order-none bg-white border border-[#D0E4EC] rounded-2xl p-3.5 flex flex-col-reverse sm:flex-row gap-3">
            {images.length > 1 && (
              <div className="flex sm:flex-col gap-2 justify-center sm:justify-start overflow-x-auto sm:overflow-visible [&::-webkit-scrollbar]:hidden">
                {images.map((img, i) => (
                  <button key={i} onClick={() => setMainImg(img)} aria-label={`Foto ${i + 1}`}
                    className={`shrink-0 w-12 h-12 sm:w-16 sm:h-16 rounded-lg overflow-hidden bg-white p-1 transition-all ${mainImg === img ? "border-2 border-[#2BB9B8]" : "border border-[#D0E4EC] hover:border-[#8AAAB8]"}`}>
                    <img src={img} alt="" className="w-full h-full object-contain" />
                  </button>
                ))}
              </div>
            )}
            <div
              onClick={() => mainImg && setZoomOpen(true)}
              className={`group relative flex-1 h-[200px] sm:h-[300px] flex items-center justify-center overflow-hidden ${mainImg ? "cursor-zoom-in" : ""}`}
            >
              {mainImg
                ? <>
                    <img src={mainImg} alt={product.title} className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-[1.03]" />
                    <div className="absolute bottom-1 right-1 w-7 h-7 bg-white/80 backdrop-blur-sm border border-[#D0E4EC] rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm">
                      <Search size={13} className="text-[#5B7A8C]" />
                    </div>
                  </>
                : <div className="text-[#B0C8D4]"><Package size={64} /></div>}
            </div>
          </div>

          {/* Información en pestañas */}
          {pestanas.length > 0 && (
            <div className="order-3 lg:order-none bg-white border border-[#D0E4EC] rounded-2xl overflow-hidden min-w-0">
              <FilaDeslizable role="tablist" etiqueta="las solapas"
                claseExterna="border-b border-[#D0E4EC]" className="flex px-2">
                {pestanas.map(p => (
                  <button key={p.id} role="tab" aria-selected={pestanaActiva === p.id} onClick={() => setTab(p.id)}
                    className={`whitespace-nowrap px-3 pt-3.5 pb-3 text-[13px] sm:text-sm font-bold border-b-[3px] transition-colors ${pestanaActiva === p.id ? "text-[#1b3f7a] border-[#2BB9B8]" : "text-[#5B7A8C] border-transparent hover:text-[#1b3f7a]"}`}>
                    {p.label}
                  </button>
                ))}
              </FilaDeslizable>
              <div className="p-4 sm:p-5 text-sm leading-relaxed text-[#1b3f7a]">
                {pestanaActiva === "nutri" && (
                  descLoading ? cargando : <>
                    {porcionLabel && (
                      <p className="text-[13px] text-[#5B7A8C] mb-2">Porción del fabricante: <span className="font-bold text-[#1b3f7a]">{porcionLabel}</span></p>
                    )}
                    {tableHtml && (
                      <div className="overflow-x-auto [&_table]:w-full [&_table]:text-sm [&_table]:border-collapse [&_td]:border-b [&_td]:border-[#EEF3F7] [&_td]:px-3 [&_td]:py-2 [&_th]:border-b [&_th]:border-[#EEF3F7] [&_th]:px-3 [&_th]:py-2 [&_th]:bg-[#F6F9FB] [&_th]:text-left [&_th]:text-xs [&_th]:font-bold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-[#5B7A8C] [&_td]:text-[#1b3f7a]"
                        dangerouslySetInnerHTML={{ __html: sanitizarHtml(tableHtml) }} />
                    )}
                    {/* Ingesta con la pauta que se está armando */}
                    {nutrients.length > 0 && totalDia > 0 && (
                      <div className="mt-4 bg-[#F7F9FB] border border-[#D0E4EC] rounded-xl px-4 py-3">
                        <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-2">Ingesta diaria estimada con tu indicación</p>
                        <div className="space-y-1">
                          {nutrients.map(n => (
                            <div key={n.name} className="flex justify-between items-baseline text-xs gap-2">
                              <span className="text-[#5B7A8C] truncate">{n.name}</span>
                              <span className="font-extrabold tabular-nums text-[#1b3f7a] shrink-0">
                                {Number((n.amount * porcionesDia).toFixed(1)).toLocaleString("es-MX")} {n.unit}
                              </span>
                            </div>
                          ))}
                        </div>
                        <p className="text-[10px] text-[#B0C8D4] mt-2">
                          {totalDia} {pluralUnit(unidadLbl, totalDia)} al día
                          {servingSize !== 1 ? ` · porción del fabricante: ${servingSize} ${pluralUnit(unidadLbl, servingSize)}` : ""}
                        </p>
                      </div>
                    )}
                  </>
                )}
                {pestanaActiva === "sirve" && (
                  descLoading ? cargando : (
                    <div className="max-w-none text-[#5B7A8C] [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-4 [&_li]:mb-1"
                      dangerouslySetInnerHTML={{ __html: sanitizarHtml(textHtml || descHtml) }} />
                  )
                )}
                {pestanaActiva === "uso" && (
                  /* Lo que dice el fabricante, tal cual: no es la posología que prescribe el profesional */
                  <p>{modoDeUso}</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Panel de receta ─────────────────────────────────────────────── */}
        <aside className="order-2 lg:order-none bg-white border border-[#D0E4EC] rounded-2xl shadow-[0_4px_12px_rgba(13,33,51,.06)] lg:sticky lg:top-3 min-w-0">
          <div className="px-4 sm:px-5 pt-4 pb-3">
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {product.is_professional && <span className="bg-[#1b3f7a] text-white text-xs font-black px-2 py-1 rounded">PRO</span>}
              {inCart && <span className="bg-emerald-50 text-emerald-600 text-xs font-black px-2 py-1 rounded">✓ En protocolo · {cartItem.quantity} {cartItem.quantity === 1 ? "frasco" : "frascos"}</span>}
            </div>
            {product.brand && <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#5B7A8C]">{product.brand}</p>}
            <h1 className="text-[17px] sm:text-[19px] font-bold text-[#1b3f7a] leading-snug mt-1">{product.title}</h1>
            {product.primary_ingredient && (
              <p className="text-[13px] text-[#0D2133] mt-1.5">
                <span className="font-bold text-[#1F8383]">{product.primary_ingredient}{product.primary_amount ? ` ${product.primary_amount} ${product.primary_unit || "mg"}` : ""}</span>
                {" "}· componente principal
              </p>
            )}

            {product.variants?.length > 1 && (
              <div className="mt-3">
                <label className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] mb-1.5 block">Presentación</label>
                <select value={selectedVariant?.variant_id}
                  onChange={e => { setSelectedVariant(product.variants.find(v => v.variant_id === Number(e.target.value))); setTocado(true); }}
                  className="w-full border border-[#D0E4EC] rounded-lg px-3 py-2.5 text-sm bg-white outline-none focus:border-[#2BB9B8] text-[#1b3f7a]">
                  {product.variants.map(v => (
                    <option key={v.variant_id} value={v.variant_id} disabled={v.stock !== null && v.stock <= 0 && enCons(v) === 0}>
                      {v.variant_title || "Único"}{v.stock !== null && v.stock <= 0 ? (enCons(v) > 0 ? " · solo en consultorio" : " · sin stock") : ""}{v.price ? ` · ${fmtMXN(v.price)}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Precio y ganancia: con varios frascos la ganancia va sumando */}
            <div className="flex items-center gap-2.5 mt-3">
              <div className="flex-1 min-w-0 flex flex-col justify-center">
                <span className="text-[28px] sm:text-3xl font-black text-[#1b3f7a] tabular-nums leading-none">{price ? fmtMXN(price) : "—"}</span>
                {quantity > 1 && price && (
                  <span className="text-[12px] text-[#5B7A8C] tabular-nums mt-1">
                    {quantity} frascos:{" "}
                    {activeTier && <span className="line-through text-[#B0C8D4]">{fmtMXN(totalBase)}</span>}{" "}
                    <span className={`font-bold ${activeTier ? "text-emerald-600" : "text-[#1b3f7a]"}`}>{fmtMXN(totalDsc)}</span>
                    {activeTier && <span className="font-bold text-emerald-600"> −{activeTier.pct}%</span>}
                  </span>
                )}
              </div>
              {pctCom > 0 && (
                <div className="inline-flex items-baseline gap-1.5 bg-[#E8F6F6] rounded-full px-3 py-1.5 whitespace-nowrap" title={`${pctCom}% de comisión sobre lo que paga el paciente`}>
                  <small className="text-xs font-bold text-[#1F8383]">Tu ganancia {pctCom}%</small>
                  <b className="text-[15px] font-black text-[#1F8383] tabular-nums">{fmtMXN(ganancia)}</b>
                </div>
              )}
            </div>

            {/* Indicaciones de toma */}
            <div className="mt-3.5 border border-[#9ED9D7] rounded-2xl px-3 pt-3 pb-3 bg-gradient-to-b from-[#F7FCFC] to-white">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2 text-[14px] sm:text-[15px] font-black text-[#1b3f7a] whitespace-nowrap">
                  Indicaciones de toma
                  {totalDia > 0
                    ? <span className="text-xs font-bold text-emerald-600">✓ completas</span>
                    : <span className="text-[10px] font-extrabold bg-[#2BB9B8] text-white px-1.5 py-0.5 rounded tracking-wider">REQUERIDO</span>}
                </div>
                <button type="button" onClick={() => { setTomasEd({ ...tomasFabricante }); setTocado(true); }}
                  className="text-xs font-bold text-[#1F8383] underline underline-offset-2 whitespace-nowrap">
                  Usar la del fabricante
                </button>
              </div>

              {!cartItem && tomasEd === null && !descLoading && (!pautaFab || pautaSinMomento) && (
                <p className="mt-2 px-0.5 text-[12px] font-normal italic text-[#1F8383] leading-snug">
                  Este producto no indica el momento de toma. Dejamos la mañana por defecto: revísalo antes de agregarlo.
                </p>
              )}

              <div className="mt-2.5">
                <TomasPicker tomas={tomas} onChange={cambiarTomas} unidad={unidadLbl} />
              </div>

              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {ACOMP.map(a => (
                  <button key={a} type="button" onClick={() => { setAcomp(p => p === a ? "" : a); setTocado(true); }}
                    className={`px-3 py-1.5 rounded-full text-[13px] font-bold border transition-all ${acomp === a ? "bg-[#1b3f7a] border-[#1b3f7a] text-white" : "bg-white border-[#D0E4EC] text-[#1b3f7a] hover:border-[#2BB9B8]"}`}>
                    {a}
                  </button>
                ))}
                <button type="button" onClick={() => { if (notaAbierta) { setNota(""); setTocado(true); } setNotaAbierta(o => !o); }}
                  className={`px-3 py-1.5 rounded-full text-[13px] border border-dashed transition-all ${notaAbierta ? "border-solid border-[#1b3f7a] text-[#1b3f7a] font-bold" : "border-[#D0E4EC] text-[#5B7A8C]"}`}>
                  {notaAbierta ? "− Nota" : "+ Nota"}
                </button>
              </div>
              {notaAbierta && (
                <textarea value={nota} onChange={e => { setNota(e.target.value); setTocado(true); }} placeholder="ej. Tomar durante 3 meses" rows={2} autoFocus
                  className="w-full mt-2 border border-[#D0E4EC] rounded-lg px-3 py-2 text-base sm:text-sm bg-white outline-none focus:border-[#2BB9B8] resize-none text-[#1b3f7a] placeholder:text-[#B0C8D4]" />
              )}
              {!meta?.tipo_dosis && (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-[11px] text-[#8AAAB8]">Unidad</span>
                  <select value={unit} onChange={e => { setUnit(e.target.value); setTocado(true); }}
                    className="w-auto min-w-[90px] max-w-[140px] border border-[#D0E4EC] rounded-lg px-2.5 py-1.5 text-sm bg-white outline-none focus:border-[#2BB9B8] text-[#1b3f7a]">
                    {DOSE_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              )}
              <ResumenToma tomas={tomas} unidad={unidadLbl} meta={meta} acomp={acomp} nota={nota} />
            </div>
          </div>

          {/* Pie: duración, cantidad y botón. En celular queda fijo abajo. */}
          <div className="fixed inset-x-0 bottom-0 z-20 bg-white rounded-t-2xl shadow-[0_-6px_20px_rgba(13,33,51,.14)] px-3.5 pt-2.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]
            sm:static sm:z-auto sm:shadow-none sm:rounded-t-none sm:rounded-b-2xl sm:border-t sm:border-[#D0E4EC] sm:px-5 sm:pt-3 sm:pb-3">
            {outOfStock ? (
              <div className="space-y-2">
                <div className="w-full bg-[#F7F9FB] text-[#B0C8D4] text-sm font-semibold py-3 rounded-xl text-center border border-[#D0E4EC]">Sin stock disponible</div>
                <RestockButton product={product} variant={selectedVariant} size="lg" seccion="ficha de producto" />
              </div>
            ) : (
              <>
                <p className="text-[13px] text-[#5B7A8C] leading-tight">
                  {quantity} {quantity === 1 ? "frasco" : "frascos"}
                  {dur && <> · alcanza para <b className="text-[#1F8383]">{textoDuracion(dur.dias)}</b></>}
                  {soloConsultorio && <span className="ml-1.5 text-[10px] font-extrabold uppercase tracking-widest text-[#1F8383]">Solo en consultorio · máx. {verUnidades(consultorioSel)}</span>}
                </p>
                {bundlePlan?.rules?.length > 0 && (
                  <p className="text-[11px] text-[#8AAAB8] mt-0.5">
                    {bundlePlan.rules.map(r => `${r.qty} frascos = −${r.pct}%`).join(" · ")}
                  </p>
                )}
                <div className="flex gap-2.5 items-stretch mt-2">
                  <div className="flex items-center border border-[#D0E4EC] rounded-xl h-12 shrink-0">
                    <button type="button" aria-label="Menos" onClick={() => { setQuantity(q => Math.max(1, q - 1)); setTocado(true); }}
                      className="w-10 h-full text-xl text-[#1b3f7a]">−</button>
                    <span className="w-8 text-center text-base font-black text-[#1b3f7a] tabular-nums select-none">{quantity}</span>
                    <button type="button" aria-label="Más" onClick={() => { setQuantity(q => Math.min(q + 1, maxCantidad)); setTocado(true); }}
                      className="w-10 h-full text-xl text-[#1b3f7a]">+</button>
                  </div>
                  <button onClick={handleAdd} disabled={totalDia <= 0}
                    className={`flex-1 h-12 rounded-xl text-[15px] sm:text-base font-black transition-all active:scale-[0.98] ${
                      totalDia <= 0 ? "bg-orange-100 text-orange-700 cursor-not-allowed"
                      : inCart && !hayCambios ? "bg-green-600 text-white"
                      : inCart ? "bg-[#2BB9B8] text-[#0D2133] hover:bg-[#26A3A2]"
                      : "bg-[#1b3f7a] text-white hover:bg-[#162d60]"}`}>
                    {totalDia <= 0 ? "Falta indicar la toma"
                      : inCart ? (hayCambios ? "✓ Actualizar en protocolo" : "✓ En protocolo")
                      : `Agregar al protocolo${quantity > 1 ? ` (×${quantity})` : ""}`}
                  </button>
                </div>
              </>
            )}
            <div className="flex items-center justify-between mt-1.5 text-[11px] text-[#8AAAB8]">
              <span>{selectedVariant?.sku ? `SKU ${selectedVariant.sku}` : ""}</span>
              {inCart && onRemove && (
                <button type="button" onClick={() => onRemove(cartItem.variant_id)} className="underline text-[#5B7A8C] hover:text-red-500">Quitar del protocolo</button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* ── Lightbox zoom ───────────────────────────────────────────────────── */}
      {zoomOpen && mainImg && (
        <div
          onClick={() => setZoomOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <button
            onClick={() => setZoomOpen(false)}
            className="absolute top-4 right-4 w-9 h-9 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition-colors"
          >
            <X size={18} />
          </button>
          <img
            src={mainImg}
            alt={product.title}
            onClick={e => e.stopPropagation()}
            className="max-h-[90vh] max-w-[90vw] object-contain rounded-xl shadow-2xl"
          />
          {/* Navegación entre imágenes en el lightbox */}
          {images.length > 1 && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex gap-2">
              {images.map((img, i) => (
                <button key={i} onClick={e => { e.stopPropagation(); setMainImg(img); }}
                  className={`w-2 h-2 rounded-full transition-all ${mainImg === img ? "bg-white scale-125" : "bg-white/40 hover:bg-white/70"}`} />
              ))}
            </div>
          )}
        </div>
      )}

      {product.componente && (
        <SmartSuggestions componente={product.componente} excludeId={product.product_id}
          onProductClick={onProductClick} isFavorite={isFavorite} onFavorite={onFavorite} />
      )}
    </div>
  );
}

// ── Página principal (inner — necesita Suspense por useSearchParams) ──────────
function ArmadorCarritosInner() {
  const { customer } = useCustomer() || {};
  const customerId   = customer?.id;
  const searchParams = useSearchParams();
  const fromCartToken = searchParams?.get("fromCart") || null;
  const fromProtocol  = searchParams?.get("fromProtocol") || null;

  const { favoriteList, toggleFavorite, isFavorite } = useFavorites(customerId);
  const consigna = useConsignacion(customerId);
  const efectivo = useEfectivo(consigna.efectivoHabilitado);

  // Navegación
  const [view, setView]                 = useState("home");
  const [prevView, setPrevView]         = useState(null);
  const [activeTabKey, setActiveTabKey] = useState(null);
  const [collLabel, setCollLabel]       = useState("");
  const [levelCtx, setLevelCtx]         = useState(null); // { trail:[{label,field,value}], field, value }

  // Datos
  const [query, setQuery]           = useState("");
  const [aiMode, setAiMode]         = useState(false); // true = el buscador es el chat con Vita
  const [aiResult, setAiResult]     = useState(null); // { resumen, ingredientes }
  const vita = useVitaPro();
  const router = useRouter();
  // Péptidos: pestaña solo para la whitelist. Entra en el segundo lugar y empuja a las demás, quitando la última.
  const peptidos = usePeptidosAcceso("/armador-carritos");
  const inputBusqueda = useRef(null);

  // Vita acompaña al profesional en el armador: espera junto al buscador y, con el switch
  // en "Vita", se posa donde estaba la lupa.
  useEffect(() => {
    vita.setAnclaje(aiMode ? "lupa" : "buscador");
    return () => vita.setAnclaje(null);
  }, [aiMode]);
  // Al salir del armador, Vita deja de depender de esta pantalla
  useEffect(() => () => { vita.accionesRef.current = null; }, []); // eslint-disable-line react-hooks/exhaustive-deps // eslint-disable-line react-hooks/exhaustive-deps
  const [productos, setProductos]   = useState([]);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState(null);
  const [detailProduct, setDetailProduct] = useState(null);
  const [collectionImages, setCollectionImages] = useState({});
  // Péptidos dentro del armador: el catálogo (se pide una sola vez) y la ficha que está abierta.
  const [peptidoLista, setPeptidoLista]   = useState(null);  // null = sin pedir todavía
  const [peptidoFicha, setPeptidoFicha]   = useState(null);  // { slug, datos… } de la ficha abierta
  const [peptidoSlug,  setPeptidoSlug]    = useState(null);  // qué ficha se está abriendo

  // ── Historial del navegador ────────────────────────────────────────────────
  // El armador navega con estado interno (inicio → colección → producto →
  // borrador), así que para el navegador todo es una sola página: el botón
  // atrás sacaba al profesional afuera, en medio de armar un protocolo.
  //
  // Acá se espeja esa navegación en el historial. Cada vista guarda una foto de
  // su estado —incluida la lista de productos, para no volver a pedirla— y al
  // ir atrás se restaura la foto en vez de abandonar la página.
  const pila        = useRef([]);     // fotos de cada vista visitada
  const restaurando = useRef(false);  // evita re-apilar lo que acabamos de restaurar

  const fotoActual = () => ({
    view, activeTabKey, collLabel, levelCtx, productos, detailProduct, query, aiResult, peptidoSlug,
  });

  const restaurarFoto = (f) => {
    restaurando.current = true;
    setView(f.view);
    setActiveTabKey(f.activeTabKey);
    setCollLabel(f.collLabel);
    setLevelCtx(f.levelCtx);
    setProductos(f.productos || []);
    setDetailProduct(f.detailProduct);
    setQuery(f.query || "");
    setAiResult(f.aiResult || null);
    setPeptidoSlug(f.peptidoSlug || null);
    setPrevView(null);
    window.scrollTo({ top: 0 });
  };

  // Apila cada cambio de vista. Mira el contenido, no quién lo disparó, así
  // cubre también las navegaciones que no pasan por los handlers.
  useEffect(() => {
    if (restaurando.current) { restaurando.current = false; return; }
    const foto = fotoActual();
    const i    = pila.current.length;
    pila.current.push(foto);
    // La primera vista reemplaza la entrada actual: si se apilara, haría falta
    // tocar "atrás" dos veces para salir del armador.
    if (i === 0) window.history.replaceState({ vh: 0 }, "");
    else         window.history.pushState({ vh: i }, "");
  }, [view, activeTabKey, collLabel, levelCtx, detailProduct?.product_id, peptidoSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const alVolver = (e) => {
      const i = e.state?.vh;
      // Sin índice nuestro, la entrada es de otra página: que el navegador siga
      if (i == null || !pila.current[i]) return;
      restaurarFoto(pila.current[i]);
    };
    window.addEventListener("popstate", alVolver);
    return () => window.removeEventListener("popstate", alVolver);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Novedades: lo último que entró al catálogo, como tira en el inicio.
  // Se piden los con stock nada más: mostrar algo nuevo y agotado es peor que
  // no mostrarlo.
  const [novedades, setNovedades] = useState([]);
  useEffect(() => {
    fetch(`/api/product-catalog?collection=${NOVEDADES_COLLECTION.handle}`)
      .then(r => r.json())
      .then(d => {
        if (!d.ok) return;
        setNovedades((d.items || []).filter(p => !p.all_out_of_stock).slice(0, 12));
      })
      .catch(() => {});
  }, []);

  // Protocolo
  const [carrito, setCarrito]         = useState([]);
  const [patientData, setPatientData] = useState({ nombre: "", telefono: "" });
  // Hasta que no se leyó el localStorage, el carrito es [] por defecto y no porque esté vacío.
  // Sin esta distinción el efecto que guarda lo pisa con [] apenas monta la página, y lo que
  // se haya agregado desde afuera (un péptido desde su ficha) se pierde al volver.
  const [carritoHidratado, setCarritoHidratado] = useState(false);

  // Borradores y plantillas guardados
  const [guardados, setGuardados]         = useState([]);   // los del profesional
  const [protocoloOrigen, setProtocoloOrigen] = useState(null); // { id, name, status } si el carrito salió de uno
  const [guardando, setGuardando]         = useState(false);

  const cargarGuardados = useCallback(async () => {
    if (!customerId) return;
    try {
      const r = await fetch(`/api/protocols?owner_id=${customerId}`);
      const d = await r.json();
      if (d.ok) setGuardados(d.protocols || []);
    } catch {}
  }, [customerId]);

  useEffect(() => { cargarGuardados(); }, [cargarGuardados]);

  const borradores = useMemo(() => guardados.filter(p => p.status === "borrador"), [guardados]);
  const plantillas = useMemo(() => guardados.filter(p => p.status !== "borrador"), [guardados]);

  // ── Persistencia localStorage ────────────────────────────────────────────────
  useEffect(() => {
    // Si venimos de un carrito compartido, no cargamos el localStorage
    // para no pisarlos (el efecto de fromCartToken los carga después)
    if (fromCartToken) { setCarritoHidratado(true); return; }
    try {
      const saved = localStorage.getItem("vh_protocolo_carrito");
      if (saved) {
        const parsed = JSON.parse(saved);
        setCarrito(parsed.map(item => ({
          ...item,
          dosage: item.dosage ? {
            ...item.dosage,
            momentos: item.dosage.momentos ?? (item.dosage.momento ? [item.dosage.momento] : []),
          } : {},
        })));
      }
    } catch {}
    try {
      const savedPat = localStorage.getItem("vh_protocolo_paciente");
      if (savedPat) setPatientData(JSON.parse(savedPat));
    } catch {}
    setCarritoHidratado(true);
  }, [fromCartToken]);

  // ── Cargar desde token de sharecart (Regenerar protocolo) ────────────────────
  useEffect(() => {
    if (!fromCartToken) return;
    (async () => {
      try {
        const res  = await fetch(`/api/sharecart/restore?token=${fromCartToken}`);
        const data = await res.json();
        if (!data.ok) { console.warn("[fromCart] restore error:", data.error); return; }
        let items = data.items || [];
        // El sharecart no guarda los metafields de dosis: los reponemos para
        // que el carrito regenerado muestre la duración como cualquier otro.
        // Los péptidos no están en el catálogo de Shopify: quedan fuera de la consulta.
        const ids = items.map(i => i.variant_id).filter(v => v && !esClavePeptido(v));
        if (ids.length) {
          try {
            const rp = await fetch(`/api/product-catalog?variant_ids=${ids.join(",")}`);
            const dp = await rp.json();
            if (dp.ok && dp.variantMeta) {
              items = items.map(i => ({
                ...i,
                dosage: {
                  ...(i.dosage || {}),
                  meta: i.dosage?.meta || dp.variantMeta[String(i.variant_id)] || null,
                },
              }));
            }
          } catch {}
        }
        setCarrito(items);
        if (data.patientData) setPatientData(data.patientData);
        setView("draft");
      } catch (e) {
        console.error("[fromCart]", e);
      }
    })();
  }, [fromCartToken]);
  // ── Abrir un borrador o una plantilla guardada ───────────────────────────────
  // Los precios guardados pueden haber cambiado, así que se refrescan con el
  // catálogo antes de mostrar el borrador.
  const abrirGuardado = useCallback(async (protocolo) => {
    if (!protocolo?.id) return;
    setError(null);
    try {
      const r = await fetch(`/api/protocols/${protocolo.id}`);
      const d = await r.json();
      if (!d.ok) throw new Error(d.error || "No se pudo abrir");

      let items = componentesACarrito(d.protocol.components);
      // Los péptidos no están en el catálogo de Shopify: quedan fuera de la consulta.
      const ids = items.map(i => i.variant_id).filter(v => v && !esClavePeptido(v));
      if (ids.length) {
        try {
          const rp = await fetch(`/api/product-catalog?variant_ids=${ids.join(",")}`);
          const dp = await rp.json();
          if (dp.ok) {
            items = items.map(i => ({
              ...i,
              price: dp.prices?.[i.variant_id] ?? i.price,
              // El stock se guarda en el ítem para avisar en el borrador. Un
              // protocolo guardado hace meses puede tener productos agotados, y
              // antes eso recién aparecía al querer enviarlo, con el paciente
              // ya cargado.
              stock: dp.stock?.[i.variant_id] ?? null,
              // Si el guardado no traía los metafields de dosis, los reponemos:
              // sin ellos no se puede calcular la duración del protocolo.
              dosage: {
                ...(i.dosage || {}),
                meta: i.dosage?.meta || dp.variantMeta?.[String(i.variant_id)] || null,
              },
            }));
          }
        } catch {}
      }

      setCarrito(items);
      setProtocoloOrigen({ id: d.protocol.id, name: d.protocol.name, status: d.protocol.status });
      setDetailProduct(null);
      setView("draft");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    if (!fromProtocol) return;
    abrirGuardado({ id: fromProtocol });
  }, [fromProtocol, abrirGuardado]);

  // ── Guardar el carrito como borrador o plantilla ─────────────────────────────
  const guardarProtocolo = useCallback(async ({ status, nombre }) => {
    if (!carrito.length) return { ok: false, error: "El protocolo está vacío" };
    setGuardando(true);
    try {
      const components = carritoAComponentes(carrito);
      // Si ya veníamos de un borrador, se actualiza en vez de duplicarlo
      const actualizar = protocoloOrigen?.id && protocoloOrigen.status === "borrador" && status === "borrador";

      const res = await fetch(actualizar ? `/api/protocols/${protocoloOrigen.id}` : "/api/protocols", {
        method: actualizar ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, components, ...(nombre ? { name: nombre } : {}) }),
      });
      const d = await res.json();
      if (!d.ok) throw new Error(d.error || "No se pudo guardar");

      setProtocoloOrigen({ id: d.protocol.id, name: d.protocol.name, status: d.protocol.status });
      cargarGuardados();
      return { ok: true, protocolo: d.protocol };
    } catch (e) {
      return { ok: false, error: e.message };
    } finally {
      setGuardando(false);
    }
  }, [carrito, protocoloOrigen, cargarGuardados]);

  const borrarGuardado = useCallback(async (id) => {
    try {
      await fetch(`/api/protocols/${id}`, { method: "DELETE" });
      if (protocoloOrigen?.id === id) setProtocoloOrigen(null);
      cargarGuardados();
    } catch {}
  }, [protocoloOrigen, cargarGuardados]);

  useEffect(() => {
    if (!carritoHidratado) return;
    try { localStorage.setItem("vh_protocolo_carrito", JSON.stringify(carrito)); } catch {}
  }, [carrito, carritoHidratado]);
  useEffect(() => {
    if (!carritoHidratado) return;
    try { localStorage.setItem("vh_protocolo_paciente", JSON.stringify(patientData)); } catch {}
  }, [patientData, carritoHidratado]);

  const cartVariantIds  = new Set(carrito.map(p => p.variant_id));
  const totalProtocolo  = carrito.reduce((acc, p) => acc + (p.price || 0) * (p.quantity || 1), 0);

  // Imágenes de colecciones deshabilitadas — las fotos de Shopify no son adecuadas,
  // las cards muestran el gradiente + ícono Lucide como fallback intencional.
  // TODO: cuando se tengan imágenes editoriales apropiadas, re-habilitar con
  //   fetch(`/api/product-catalog?collectionsMetaHandles=${handles}`)
  useEffect(() => {
    // no-op — imágenes de colecciones deshabilitadas (fotos de Shopify no adecuadas)
    // TODO: re-habilitar con ?collectionsMetaHandles cuando haya imágenes editoriales
  }, []);

  // Handlers
  const handleSearch = async (e) => {
    e?.preventDefault();
    if (!query.trim()) return;
    if (aiMode) { vita.enviar(query); setQuery(""); return; }
    setLoading(true); setError(null); setActiveTabKey(null); setAiResult(null);
    try {
      if (aiMode) {
        // En modo IA los productos no tienen commission_percent → limpiar filtro
        setFilterMinComm(0);
        // Búsqueda IA — Claude interpreta y busca en Supabase
        const res  = await fetch("/api/product-catalog/ai-search", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ query: query.trim() }),
        });
        const data = await res.json();
        if (!data.ok) throw new Error(data.error || "Error en búsqueda IA");
        setProductos(data.items || []);
        setAiResult({ resumen: data.resumen, ingredientes: data.ingredientes });
        setCollLabel(`🔬 "${query.trim()}"`);
      } else {
        // Búsqueda normal — Shopify
        const res  = await fetch(`/api/product-catalog?search=${encodeURIComponent(query.trim())}`);
        const data = await res.json();
        if (!data.ok) throw new Error(data.error || "Error al buscar");
        setProductos(data.items || []);
        setCollLabel(`"${query.trim()}"`);
      }
      setView("collection");
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  };

  const handleCollection = async (tab) => {
    const key = tab.id || tab.handle;
    setLoading(true); setError(null); setActiveTabKey(key); setLevelCtx(null);
    try {
      const param = tab.id ? `collectionId=${tab.id}` : `collection=${tab.handle}`;
      const res   = await fetch(`/api/product-catalog?${param}`);
      const data  = await res.json();
      if (!data.ok) throw new Error(data.error || "Error cargando colección");
      setProductos(data.items || []);
      setCollLabel(data.collectionTitle || tab.label);
      setView("collection");
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  };

  // ?tab=<handle> abre una colección directo, sin pasar por la vista home.
  // Sirve para linkear una categoría desde afuera y es lo que usa el tour para
  // que sus pasos de producto tengan una grilla donde apoyarse.
  //
  // ?coleccion=<handle> hace lo mismo con CUALQUIER colección de la tienda, no solo
  // las de la barra (ej. ?coleccion=vitadeals, el handle de vitahub.mx/collections/vitadeals).
  // El título lo trae el catálogo; si la colección no existe se muestra vacía.
  const tabParam = searchParams?.get("tab") || searchParams?.get("coleccion") || null;
  useEffect(() => {
    if (!tabParam) return;
    const handle = tabParam.trim().toLowerCase();
    if (!/^[a-z0-9-]+$/.test(handle)) return;
    const tab = NAV_TABS.find(t => t.handle === handle);
    handleCollection(tab || { handle, label: handle });
  }, [tabParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleProductClick = (product) => {
    setPrevView({ view, label: collLabel, activeTabKey });
    setDetailProduct(product);
    setView("product");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ?producto=<product_id> abre la ficha directo. Es lo que se copia desde la
  // ficha para pasarle un producto a otro profesional por WhatsApp: cae acá
  // adentro de PRO, con su precio y su comisión, y no en la tienda pública.
  const productoParam = searchParams?.get("producto") || null;
  useEffect(() => {
    if (!productoParam) return;
    let cancelado = false;
    (async () => {
      try {
        const r = await fetch(`/api/product-catalog?product=${productoParam}`);
        const d = await r.json();
        if (!cancelado && d.ok && d.item) handleProductClick(d.item);
      } catch {}
    })();
    return () => { cancelado = true; };
  }, [productoParam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Abre la ficha de un producto que ya está en el carrito. El ítem guardado
  // solo tiene el ID, así que el producto completo se pide al catálogo.
  const abrirProductoDelCarrito = useCallback(async (item) => {
    // Un péptido no está en el catálogo de Shopify: su ficha es la de la pestaña Péptidos.
    if (item?.peptido?.slug) { abrirPeptido({ slug: item.peptido.slug }); return; }
    if (!item?.product_id) return;
    try {
      const r = await fetch(`/api/product-catalog?product=${item.product_id}`);
      const d = await r.json();
      if (!d.ok || !d.item) return;
      handleProductClick(d.item);
    } catch {}
  }, [handleProductClick]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Péptidos ────────────────────────────────────────────────────────────────
  // Son un catálogo propio (tabla `peptidos`, no Shopify) visible solo para la whitelist, pero se
  // prescriben en el mismo protocolo que los productos, así que viven acá adentro como una vista
  // más. La tarjeta y la ficha son las de `src/app/peptidos/`, compartidas con la página suelta.
  const abrirPeptidos = useCallback(() => {
    setView("peptidos");
    setActiveTabKey(null);
    setDetailProduct(null);
    setPeptidoSlug(null);
    window.scrollTo({ top: 0 });
  }, []);

  // El catálogo se pide la primera vez que se abre la pestaña, no al cargar el armador.
  useEffect(() => {
    if (view !== "peptidos" || peptidoLista !== null) return;
    fetch("/api/pro/peptidos")
      .then((r) => r.json())
      .then((d) => setPeptidoLista(d.peptidos ?? []))
      .catch(() => setPeptidoLista([]));
  }, [view, peptidoLista]);

  // La ficha completa (que trae toda la información del fabricante) se pide al abrirla.
  useEffect(() => {
    if (!peptidoSlug) { setPeptidoFicha(null); return; }
    if (peptidoFicha?.slug === peptidoSlug) return;
    // Se limpia antes de pedir la nueva: si no, mientras carga se vería la ficha anterior.
    setPeptidoFicha(null);
    let cancelado = false;
    fetch(`/api/pro/peptidos/${peptidoSlug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelado) setPeptidoFicha(d?.peptido ?? null); })
      .catch(() => { if (!cancelado) setPeptidoFicha(null); });
    return () => { cancelado = true; };
  }, [peptidoSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  const abrirPeptido = useCallback((p) => {
    setPeptidoSlug(p.slug);
    setView("peptido");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Agrega el péptido al protocolo, o reemplaza el que ya estaba si se cambió la pauta.
  const guardarPeptidoEnProtocolo = useCallback((item) => {
    setCarrito(prev => prev.some(x => x.variant_id === item.variant_id)
      ? prev.map(x => (x.variant_id === item.variant_id ? item : x))
      : [...prev, item]);
  }, []);

  const handleBack = () => {
    // Si hay historial propio, el "Volver" de la pantalla y el del navegador
    // hacen lo mismo. Si no se delegara, cada "Volver" apilaría una entrada
    // nueva y el botón del navegador terminaría yendo hacia adelante.
    if (window.history.state?.vh > 0) { window.history.back(); return; }

    if (prevView) {
      setView(prevView.view);
      setActiveTabKey(prevView.activeTabKey);
      setCollLabel(prevView.label);
    } else { handleHome(); }
    setDetailProduct(null);
    setPrevView(null);
  };

  const handleHome = () => {
    setView("home"); setProductos([]); setQuery("");
    setError(null); setActiveTabKey(null); setDetailProduct(null); setLevelCtx(null);
    setPeptidoSlug(null);
  };

  // ── Navegación por árbol de categorías (breadcrumb) ─────────────────────────
  const handleBreadcrumb = useCallback(async (field, value, product) => {
    if (!field) { handleHome(); return; }

    // Construir el trail hasta el nivel clickeado
    const trail = [];
    if (product?.level_1) trail.push({ label: product.level_1, field: 'l1', value: product.level_1 });
    if (product?.level_2 && (field === 'l2' || field === 'l3'))
      trail.push({ label: product.level_2, field: 'l2', value: product.level_2 });
    if (product?.level_3 && field === 'l3')
      trail.push({ label: product.level_3, field: 'l3', value: product.level_3 });

    setLevelCtx({ trail, field, value });
    setError(null); setProductos([]); setDetailProduct(null);
    setActiveTabKey(null); setView("collection"); setPrevView(null);
    setLoading(true);
    try {
      // Filtrar por todos los niveles hasta el clickeado (AND)
      const params = new URLSearchParams();
      if (product?.level_1 && (field === 'l1' || field === 'l2' || field === 'l3'))
        params.set('l1', product.level_1);
      if (product?.level_2 && (field === 'l2' || field === 'l3'))
        params.set('l2', product.level_2);
      if (product?.level_3 && field === 'l3')
        params.set('l3', product.level_3);
      // Sobreescribir el nivel clickeado con su valor
      params.set(field, value);

      const res  = await fetch(`/api/product-catalog?${params}`);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Error cargando categoría");
      setProductos(data.items || []);
      setCollLabel(value);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [handleHome]); // eslint-disable-line

  const agregarAlProtocolo = useCallback((product, variant, dosage, quantity = 1, bundlePlan = null) => {
    setCarrito(prev => {
      if (prev.find(p => p.variant_id === variant.variant_id)) return prev;
      return [...prev, {
        variant_id: variant.variant_id, product_id: product.product_id,
        title: product.title, variant_title: variant.variant_title || null,
        image: product.image_url || null,
        price: variant.price ?? product.min_price ?? 0, quantity,
        bundlePlan,
        dosage: dosage || { amount: 1, unit: detectUnit(product.title, variant.variant_title || ""), momentos: [], acompanamiento: "", nota: "" },
      }];
    });
  }, []);

  const actualizarEnProtocolo = useCallback((oldVid, newVariant, dosage, quantity, bundlePlan) => {
    setCarrito(prev => prev.map(p => p.variant_id === oldVid
      ? { ...p, variant_id: newVariant.variant_id, variant_title: newVariant.variant_title || null, price: newVariant.price ?? p.price, dosage,
          ...(quantity != null ? { quantity } : {}),
          ...(bundlePlan !== undefined ? { bundlePlan } : {}) }
      : p
    ));
  }, []);

  const agregarRapido = useCallback((product) => {
    // Primero la presentación que tiene en su consultorio (la que más unidades tenga): si el
    // producto tiene varias (sabores, tamaños) agregar la primera de la tienda le pondría una
    // que no tiene y la entrega en mano no se armaría.
    const variant = [...(product.variants || [])]
        .filter(v => consigna.enConsultorio(v.variant_id) > 0)
        .sort((a, b) => consigna.enConsultorio(b.variant_id) - consigna.enConsultorio(a.variant_id))[0]
      || (product.variants || []).find(v => v.stock === null || v.stock > 0)
      || product.variants?.[0];
    if (!variant) return;
    const unit = detectUnit(product.title, variant.variant_title || "");
    agregarAlProtocolo(product, variant, { amount: 1, unit, momentos: [], acompanamiento: "", nota: "" });
  }, [agregarAlProtocolo, consigna.enConsultorio]);

  // Lo que Vita puede hacer en esta pantalla (se lee al momento, por eso se asigna en cada render)
  vita.accionesRef.current = {
    agregar: agregarRapido,
    enProtocolo: (item) => (item.variants || []).some(v => carrito.some(c => c.variant_id === v.variant_id)),
    verLista: (items) => {
      setFilterMinComm(0); setActiveTabKey(null); setAiResult(null);
      setProductos(items); setCollLabel("Opciones de Vita"); setView("collection");
      setAiMode(false); setQuery(""); // se cierra el chat para dejar ver la lista
    },
    activarVita: () => { setAiMode(true); setTimeout(() => inputBusqueda.current?.focus(), 50); },
  };

  const quitarDelProtocolo  = useCallback(vid => setCarrito(p => p.filter(c => c.variant_id !== vid)), []);
  const limpiarProtocolo    = useCallback(() => setCarrito([]), []);
  const actualizarDosage    = useCallback((vid, dosage) => {
    setCarrito(prev => prev.map(p => p.variant_id === vid ? { ...p, dosage } : p));
  }, []);
  const actualizarCantidad  = useCallback((vid, qty) => {
    setCarrito(prev => prev.map(p => p.variant_id === vid ? { ...p, quantity: Math.max(1, qty) } : p));
  }, []);

  // ── Metafields de dosis faltantes ───────────────────────────────────────────
  // Solo el detalle del producto trae la `meta` (tipo de dosis, dosis por
  // frasco). Un producto agregado con el botón rápido, un carrito guardado en
  // el navegador o uno restaurado entran sin ella, y sin ella no hay duración
  // ni "número de dosis". Los completamos acá, una sola vez por variante.
  const metaPedida = useRef(new Set());
  useEffect(() => {
    const faltan = carrito
      // Los péptidos no están en el catálogo de Shopify: no tienen metafields que pedir.
      .filter(i => i.variant_id && !esClavePeptido(i.variant_id) && !i.dosage?.meta && !metaPedida.current.has(String(i.variant_id)))
      .map(i => i.variant_id);
    if (!faltan.length) return;
    faltan.forEach(v => metaPedida.current.add(String(v)));

    (async () => {
      try {
        const r = await fetch(`/api/product-catalog?variant_ids=${faltan.join(",")}`);
        const d = await r.json();
        if (!d.ok || !d.variantMeta) return;
        setCarrito(prev => prev.map(i => {
          const m = d.variantMeta[String(i.variant_id)];
          if (!m || i.dosage?.meta) return i;
          // Sin meta el stepper contaba unidades; con meta cuenta dosis. Si una
          // dosis son varias cápsulas, convertimos para no multiplicar por
          // error lo que el profesional ya había indicado.
          const previo = Number(i.dosage?.amount) || 1;
          const amount = m.tipo_dosis && m.dosis > 1
            ? Math.max(1, Math.round(previo / m.dosis))
            : previo;
          return { ...i, dosage: { ...(i.dosage || {}), amount, meta: m } };
        }));
      } catch {}
    })();
  }, [carrito]);

  // Los sin stock se muestran igual — el API ya los ordena al final del listado —
  // para que el especialista pueda verlos y solicitar reposición.
  const visibleProductos = productos;

  // ── Filtros ──────────────────────────────────────────────────────────────────
  const [filterBrand,    setFilterBrand]    = useState("");
  const [filterMinComm,  setFilterMinComm]  = useState(0);   // 0 = todas
  const [filterPriceMin, setFilterPriceMin] = useState("");
  const [filterPriceMax, setFilterPriceMax] = useState("");
  const [filterPro,      setFilterPro]      = useState(false); // solo is_professional

  // Reset filtros al cambiar de colección
  useEffect(() => {
    setFilterBrand(""); setFilterMinComm(0); setFilterPriceMin(""); setFilterPriceMax(""); setFilterPro(false);
  }, [activeTabKey]);

  // Marcas disponibles (sorted)
  const availableBrands = [...new Set(visibleProductos.map(p => p.brand).filter(Boolean))].sort();

  // Aplicar filtros
  const filteredProductos = visibleProductos.filter(p => {
    if (filterBrand && p.brand !== filterBrand) return false;
    if (filterPro && !p.is_professional) return false;
    if (filterMinComm > 0 && (p.commission_percent ?? 0) < filterMinComm) return false;
    const price = p.min_price ?? 0;
    if (filterPriceMin !== "" && price < Number(filterPriceMin)) return false;
    if (filterPriceMax !== "" && price > Number(filterPriceMax)) return false;
    return true;
  });

  const outOfStockCount = filteredProductos.filter(p => p.all_out_of_stock && !(consigna.productoEnConsultorio(p) > 0)).length;

  // Anclas del tour: van en la primera tarjeta, y la de comisión en la primera
  // que efectivamente tenga una — si no, el paso apuntaría a un elemento que
  // no se renderiza y el tour lo saltearía.
  const tourComisionIdx = filteredProductos.findIndex(p => (p.commission_percent ?? 0) > 0);

  const hasFilters = filterBrand || filterPro || filterMinComm > 0 || filterPriceMin !== "" || filterPriceMax !== "";
  const clearFilters = () => { setFilterBrand(""); setFilterMinComm(0); setFilterPriceMin(""); setFilterPriceMax(""); setFilterPro(false); };

  const isHome     = view === "home";
  const isProduct  = view === "product";
  const isDraft    = view === "draft";
  const isFavsView = view === "favorites";
  const isPeptidos = view === "peptidos";   // catálogo de péptidos
  const isPeptido  = view === "peptido";    // ficha de un péptido
  const otraVista  = isHome || isProduct || isDraft || isFavsView || isPeptidos || isPeptido;
  const showGrid   = !otraVista && !loading && visibleProductos.length > 0;
  const showEmpty  = !otraVista && !loading && !error && visibleProductos.length === 0;

  return (
    <div className="h-full flex flex-col bg-[#F7F9FB]">

      {/* ── HEADER STICKY ───────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-[#EEF3F7] shrink-0 z-30">
        <div className="max-w-[1280px] mx-auto">
          {/* Fila 1: título + protocolo */}
          <div className="flex items-center justify-between px-5 sm:px-6 pt-4 pb-3">
            <button onClick={handleHome} className="text-left">
              <h1 className="text-xl font-extrabold text-[#1b3f7a] tracking-tight leading-none">Protocolos Clínicos</h1>
              <p className="text-xs text-[#5B7A8C] mt-0.5 hidden sm:block">Prescripciones de suplementación para tus pacientes</p>
            </button>
            <div className="flex items-center gap-2.5">
              <EfectivoPill efectivo={efectivo} />
              <ProtocolIndicator
                carrito={carrito} total={totalProtocolo}
                patientData={patientData} onPatientChange={setPatientData}
                onGoToDraft={() => setView("draft")}
                onClear={limpiarProtocolo}
                onRemoveItem={quitarDelProtocolo}
              />
            </div>
          </div>
          {/* Fila 2: búsqueda */}
          <div className="px-5 sm:px-6 pb-3 space-y-2">
            {/* Switch: buscar normal o hablar con Vita (la lucecita espera a un lado) */}
            <div className="flex items-center gap-1">
              <VitaSwitch data-tour="buscador-ia" vita={aiMode} onChange={setAiMode} />
              {!aiMode && <span data-vita-anchor="buscador" className="w-9 h-9 inline-block shrink-0" aria-hidden="true" />}
            </div>

            <form onSubmit={handleSearch} data-tour="buscador" className="flex gap-2">
              <div className="relative flex-1">
                {aiMode
                  ? <span data-vita-anchor="lupa" className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5" aria-hidden="true" />
                  : <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#B0C8D4]" />}
                <input type="text" ref={inputBusqueda}
                  placeholder={aiMode
                    ? "Cuéntale el caso a Vita…"
                    : "Buscar por producto, componente o marca…"}
                  value={query} onChange={e => setQuery(e.target.value)}
                  className="w-full bg-[#F7F9FB] border border-[#D0E4EC] rounded-lg pl-10 pr-4 py-2 text-sm text-[#1b3f7a] placeholder:text-[#B0C8D4] focus:outline-none focus:border-[#2BB9B8] focus:bg-white transition-colors" />
              </div>
              <button type="submit" disabled={(aiMode ? vita.enviando : loading) || !query.trim()}
                className={`px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-30 transition-colors shrink-0 ${aiMode ? "bg-[#2BB9B8] text-[#0D2133] hover:bg-[#26A3A2]" : "bg-[#1b3f7a] text-white hover:bg-[#162d60]"}`}>
                {aiMode ? "Enviar" : "Buscar"}
              </button>
            </form>

            {/* Conversación con Vita */}
            {aiMode && (
              <div className="bg-white border border-[#B5E7E6] rounded-xl">
                <div className="flex items-center justify-between px-3.5 pt-2.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#1F8383]">Vita</p>
                  {vita.mensajes.length > 0 && (
                    <button type="button" onClick={vita.reiniciar} className="text-[11px] font-semibold text-[#8AAAB8] hover:text-[#5B7A8C]">
                      Nueva conversación
                    </button>
                  )}
                </div>
                <div className="max-h-[38vh] overflow-y-auto px-3.5 pb-3 pt-2">
                  <VitaHilo saludo={SALUDO_ARMADOR} />
                  {!vita.mensajes.length && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {["Mujer de 45 con fatiga y caída de cabello", "Opciones de magnesio", "Deportista que busca recuperación"].map(sug => (
                        <button key={sug} type="button" onClick={() => vita.enviar(sug)}
                          className="px-3 py-1.5 rounded-full text-[11px] font-semibold border border-[#D0E4EC] text-[#1b3f7a] bg-white hover:border-[#2BB9B8] hover:bg-[#EAF8F8] transition-colors">
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          {/* Fila 3: tabs */}
          <FilaDeslizable etiqueta="las secciones"
            claseExterna="border-t border-[#EEF3F7]" className="flex">
            <button onClick={handleHome}
              className={`px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors shrink-0 ${isHome ? "border-[#1b3f7a] text-[#1b3f7a]" : "border-transparent text-[#5B7A8C] hover:text-[#1b3f7a]"}`}>
              Inicio
            </button>
            {peptidos.acceso && (
              <button onClick={abrirPeptidos}
                className={`px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors shrink-0 flex items-center gap-1.5 ${isPeptidos || isPeptido ? "border-[#2BB9B8] text-[#1F8383]" : "border-transparent text-[#5B7A8C] hover:text-[#1b3f7a]"}`}>
                <FlaskConical size={13} /> Péptidos
              </button>
            )}
            {favoriteList.length > 0 && (
              <button onClick={() => setView("favorites")}
                className={`px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors shrink-0 flex items-center gap-1.5 ${isFavsView ? "border-red-400 text-red-500" : "border-transparent text-[#5B7A8C] hover:text-red-400"}`}>
                <Heart size={12} fill={isFavsView ? "currentColor" : "none"} />
                Favoritos <span className="text-[10px]">({favoriteList.length})</span>
              </button>
            )}
            {(peptidos.acceso ? NAV_TABS.slice(0, -1) : NAV_TABS).map(tab => {
              const key = tab.id || tab.handle;
              return (
                <button key={key} onClick={() => handleCollection(tab)} disabled={loading}
                  className={`px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors shrink-0 ${activeTabKey === key ? "border-[#2BB9B8] text-[#1F8383]" : "border-transparent text-[#5B7A8C] hover:text-[#1b3f7a]"}`}>
                  {tab.label}
                </button>
              );
            })}
          </FilaDeslizable>
        </div>
      </div>

      {/* ── ÁREA MUTABLE ─────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-[#D0E4EC] [&::-webkit-scrollbar-thumb]:rounded-full">

        {/* HOME */}
        {isHome && (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 space-y-8">
            {/* Slider favoritos */}
            {favoriteList.filter(p => !p.all_out_of_stock || consigna.productoEnConsultorio(p) > 0).length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Heart size={14} className="text-red-400" fill="currentColor" />
                    <h2 className="text-sm font-bold text-[#1b3f7a]">Mis Favoritos</h2>
                  </div>
                  <button onClick={() => setView("favorites")} className="text-xs font-semibold text-[#1F8383] hover:underline">
                    Ver todos ({favoriteList.length}) →
                  </button>
                </div>
                <div className="flex gap-3 overflow-x-auto pb-2 [&::-webkit-scrollbar]:hidden -mx-4 sm:-mx-6 px-4 sm:px-6">
                  {favoriteList.filter(p => !p.all_out_of_stock || consigna.productoEnConsultorio(p) > 0).map(p => (
                    <div key={p.product_id} className="w-40 shrink-0">
                      <ProductCard product={p} onClick={handleProductClick}
                        inProtocol={p.variants?.some(v => cartVariantIds.has(v.variant_id)) || false}
                        isFavorite={isFavorite} onFavorite={toggleFavorite} onQuickAdd={agregarRapido}
                        enConsultorio={consigna.productoEnConsultorio(p)} />
                    </div>
                  ))}
                </div>
              </section>
            )}
            {/* Borradores sin terminar */}
            {borradores.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-3">
                  <FileClock size={14} className="text-[#1F8383]" />
                  <h2 className="text-sm font-bold text-[#1b3f7a]">Continúa donde lo dejaste</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {borradores.map(p => (
                    <GuardadoCard key={p.id} protocolo={p} onAbrir={abrirGuardado} onBorrar={borrarGuardado} />
                  ))}
                </div>
              </section>
            )}

            {/* Plantillas propias */}
            {plantillas.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-3">
                  <Bookmark size={14} className="text-[#1F8383]" />
                  <h2 className="text-sm font-bold text-[#1b3f7a]">Mis plantillas</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {plantillas.map(p => (
                    <GuardadoCard key={p.id} protocolo={p} onAbrir={abrirGuardado} onBorrar={borrarGuardado} />
                  ))}
                </div>
              </section>
            )}

            {/* Colecciones */}
            <section>
              <h2 className="text-sm font-bold text-[#1b3f7a] mb-4">Colecciones destacadas</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {FEATURED.map(fc => (
                  <CollectionCard key={fc.handle || fc.id} item={fc} onClick={handleCollection}
                    loading={loading} imageUrl={collectionImages[fc.handle || fc.id] || null} />
                ))}
              </div>
            </section>
            {/* PRO banner */}
            <section>
              <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-[#1b3f7a] to-[#1b3f7a] px-6 py-5 flex items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <span className="shrink-0 bg-[#2BB9B8] text-[#0D2133] text-[10px] font-extrabold px-2 py-0.5 rounded uppercase tracking-widest mt-0.5">PRO</span>
                  <div>
                    <p className="text-white font-bold text-base leading-snug">Marcas Profesionales</p>
                    <p className="text-[#7EAEC0] text-xs mt-1 max-w-xs">Productos exclusivos de grado clínico que tus pacientes no pueden comprar directo.</p>
                  </div>
                </div>
                <button onClick={() => handleCollection(PRO_COLLECTION)}
                  className="shrink-0 flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold px-4 py-2.5 rounded-lg transition-colors whitespace-nowrap">
                  Explorar <ChevronRight size={12} />
                </button>
                <div className="absolute -right-8 -top-8 w-32 h-32 bg-[#2BB9B8]/10 rounded-full pointer-events-none" />
              </div>
            </section>

            {/* Novedades — lo último que entró al catálogo */}
            {novedades.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles size={14} className="text-[#1F8383]" />
                    <h2 className="text-sm font-bold text-[#1b3f7a]">Novedades</h2>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#1F8383] bg-[#E6F4F8] border border-[#C2DFE8] px-2 py-0.5 rounded-full">
                      Nuevo
                    </span>
                  </div>
                  <button onClick={() => handleCollection(NOVEDADES_COLLECTION)}
                    className="text-xs font-semibold text-[#1F8383] hover:underline">
                    Ver todos ({novedades.length}) →
                  </button>
                </div>
                <div className="flex gap-3 overflow-x-auto pb-2 [&::-webkit-scrollbar]:hidden -mx-4 sm:-mx-6 px-4 sm:px-6">
                  {novedades.map(p => (
                    <div key={p.product_id} className="w-40 shrink-0">
                      <ProductCard product={p} onClick={handleProductClick}
                        inProtocol={p.variants?.some(v => cartVariantIds.has(v.variant_id)) || false}
                        isFavorite={isFavorite} onFavorite={toggleFavorite} onQuickAdd={agregarRapido}
                        enConsultorio={consigna.productoEnConsultorio(p)} />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* BORRADOR */}
        {isDraft && (
          <DraftView
            carrito={carrito} patientData={patientData} onPatientChange={setPatientData}
            customerId={customerId}
            protocoloOrigen={protocoloOrigen} onGuardar={guardarProtocolo} guardando={guardando}
            onBack={handleHome} onRemoveItem={quitarDelProtocolo} onClear={limpiarProtocolo}
            onUpdateDosage={actualizarDosage} onUpdateQuantity={actualizarCantidad}
            onAbrirProducto={abrirProductoDelCarrito}
            enConsultorio={consigna.enConsultorio}
            puedeCobrar={consigna.puedeCobrar}
            efectivo={efectivo}
          />
        )}

        {/* FAVORITOS */}
        {isFavsView && (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6">
            <div className="flex items-center gap-2 mb-6">
              <Heart size={16} className="text-red-400" fill="currentColor" />
              <h2 className="text-lg font-extrabold text-[#1b3f7a]">Mis Favoritos</h2>
              <span className="text-sm text-[#5B7A8C]">({favoriteList.length})</span>
            </div>
            {favoriteList.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 gap-2 text-[#B0C8D4]">
                <Heart size={28} />
                <p className="text-sm font-medium">Aún no tienes favoritos</p>
                <p className="text-xs">Toca el ❤️ en cualquier producto para guardarlo aquí</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                {favoriteList.filter(p => !p.all_out_of_stock || consigna.productoEnConsultorio(p) > 0).map(p => (
                  <ProductCard key={p.product_id} product={p} onClick={handleProductClick}
                    inProtocol={p.variants?.some(v => cartVariantIds.has(v.variant_id)) || false}
                    isFavorite={isFavorite} onFavorite={toggleFavorite} onQuickAdd={agregarRapido}
                    enConsultorio={consigna.productoEnConsultorio(p)} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* PRODUCT DETAIL */}
        {isProduct && detailProduct && (
          <ProductDetailView
            product={detailProduct}
            onBack={handleBack}
            onRemove={quitarDelProtocolo}
            backLabel={
              prevView?.view === "home"      ? "Inicio"     :
              prevView?.view === "favorites" ? "Favoritos"  :
              prevView?.view === "draft"     ? "Borrador"   :
              collLabel || "Volver"
            }
            onAdd={agregarAlProtocolo}
            onUpdate={actualizarEnProtocolo}
            cartItem={carrito.find(c => detailProduct.variants?.some(v => v.variant_id === c.variant_id)) || null}
            isFavorite={isFavorite}
            onFavorite={toggleFavorite}
            onProductClick={handleProductClick}
            onBreadcrumb={handleBreadcrumb}
            enConsultorio={consigna.enConsultorio}
          />
        )}

        {/* PÉPTIDOS — catálogo */}
        {isPeptidos && (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold text-[#1b3f7a] leading-tight flex items-center gap-2">
                  <FlaskConical size={16} className="text-[#1F8383] shrink-0" /> Péptidos
                </h2>
                <p className="text-xs text-[#5B7A8C] font-medium mt-0.5">
                  Acceso restringido · catálogo en prueba
                  {peptidoLista?.length ? ` · ${peptidoLista.length} péptidos` : ""}
                </p>
              </div>
              <Link href="/peptidos/calculadora"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-[#D0E4EC] text-[#1b3f7a] hover:border-[#2BB9B8] transition-colors shrink-0">
                <Calculator size={14} /> Calculadora
              </Link>
            </div>

            {peptidoLista === null && (
              <div className="flex items-center justify-center h-48 text-[#5B7A8C] text-sm gap-2.5">
                <div className="w-4 h-4 border-2 border-[#D0E4EC] border-t-[#2BB9B8] rounded-full animate-spin" />
                Cargando…
              </div>
            )}
            {peptidoLista?.length === 0 && (
              <p className="text-sm text-[#5B7A8C]">Todavía no hay péptidos cargados.</p>
            )}
            <GridPeptidos
              lista={peptidoLista}
              enProtocolo={(p) => cartVariantIds.has(clavePeptido(p.slug))}
              onAbrir={abrirPeptido}
            />
          </div>
        )}

        {/* PÉPTIDOS — ficha */}
        {isPeptido && (
          peptidoFicha ? (
            <FichaPeptido
              // La ficha guarda la pauta en su propio estado: sin la key, abrir un segundo péptido
              // reusaría la instancia y se vería la dosis del anterior.
              key={peptidoFicha.slug}
              peptido={peptidoFicha}
              cartItem={carrito.find(c => c.variant_id === clavePeptido(peptidoFicha.slug)) || null}
              backLabel="Péptidos"
              onBack={handleBack}
              onAgregar={guardarPeptidoEnProtocolo}
              onQuitar={quitarDelProtocolo}
              onVerProtocolo={() => setView("draft")}
            />
          ) : (
            <div className="flex items-center justify-center h-48 text-[#5B7A8C] text-sm gap-2.5">
              <div className="w-4 h-4 border-2 border-[#D0E4EC] border-t-[#2BB9B8] rounded-full animate-spin" />
              Cargando…
            </div>
          )
        )}

        {/* LOADER */}
        {loading && (
          <div className="flex items-center justify-center h-48 text-[#5B7A8C] text-sm gap-2.5">
            <div className="w-4 h-4 border-2 border-[#D0E4EC] border-t-[#2BB9B8] rounded-full animate-spin" />
            Cargando…
          </div>
        )}

        {/* VACÍO */}
        {showEmpty && (
          <div className="flex flex-col items-center justify-center h-48 gap-1.5 text-[#5B7A8C]">
            <Package size={28} className="text-[#B0C8D4]" />
            <p className="font-semibold text-sm">Sin productos</p>
            <p className="text-xs text-[#B0C8D4]">No encontramos nada para esta búsqueda</p>
          </div>
        )}

        {/* GRID */}
        {showGrid && (
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4">
            {error && <p className="text-red-500 text-sm mb-4">{error}</p>}

            {/* ── Barra de filtros ─────────────────────────────────────────── */}
            <div className="bg-white border border-[#D0E4EC] rounded-xl px-4 py-3 mb-4 flex flex-wrap gap-3 items-center">
              {/* Marca */}
              {availableBrands.length > 1 && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] shrink-0">Marca</span>
                  <select value={filterBrand} onChange={e => setFilterBrand(e.target.value)}
                    className="border border-[#D0E4EC] rounded-lg px-2.5 py-1.5 text-xs text-[#1b3f7a] focus:outline-none focus:border-[#2BB9B8] bg-white max-w-[180px]">
                    <option value="">Todas</option>
                    {availableBrands.map(b => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              )}

              {/* Separador */}
              {availableBrands.length > 1 && <div className="h-5 w-px bg-[#D0E4EC] hidden sm:block" />}

              {/* Solo PRO — marcas de grado clínico (is_professional en Supabase) */}
              <button onClick={() => setFilterPro(v => !v)}
                title="Mostrar solo marcas profesionales"
                className={`text-[10px] font-extrabold uppercase tracking-widest px-2.5 py-1 rounded-full border transition-colors ${filterPro ? "bg-[#1b3f7a] text-white border-[#1b3f7a]" : "bg-white text-[#5B7A8C] border-[#D0E4EC] hover:border-[#1b3f7a]"}`}>
                Solo PRO
              </button>

              {/* Separador */}
              <div className="h-5 w-px bg-[#D0E4EC] hidden sm:block" />

              {/* Comisión */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] shrink-0">Comisión</span>
                <div className="flex gap-1">
                  {[["Todas", 0], ["5%+", 5], ["10%+", 10], ["15%+", 15]].map(([label, val]) => (
                    <button key={val} onClick={() => setFilterMinComm(val)}
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border transition-colors ${filterMinComm === val ? "bg-[#2BB9B8] text-[#0D2133] border-[#2BB9B8]" : "bg-white text-[#5B7A8C] border-[#D0E4EC] hover:border-[#2BB9B8]"}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Separador */}
              <div className="h-5 w-px bg-[#D0E4EC] hidden sm:block" />

              {/* Precio */}
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] shrink-0">Precio</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[#B0C8D4]">$</span>
                  <input type="number" placeholder="Desde" value={filterPriceMin}
                    onChange={e => setFilterPriceMin(e.target.value)}
                    className="w-20 border border-[#D0E4EC] rounded-lg px-2 py-1.5 text-xs text-[#1b3f7a] focus:outline-none focus:border-[#2BB9B8] tabular-nums" />
                  <span className="text-xs text-[#B0C8D4]">—</span>
                  <input type="number" placeholder="Hasta" value={filterPriceMax}
                    onChange={e => setFilterPriceMax(e.target.value)}
                    className="w-20 border border-[#D0E4EC] rounded-lg px-2 py-1.5 text-xs text-[#1b3f7a] focus:outline-none focus:border-[#2BB9B8] tabular-nums" />
                </div>
              </div>

              {/* Limpiar */}
              {hasFilters && (
                <>
                  <div className="h-5 w-px bg-[#D0E4EC] hidden sm:block" />
                  <button onClick={clearFilters}
                    className="flex items-center gap-1 text-xs font-semibold text-[#5B7A8C] hover:text-red-400 transition-colors">
                    <X size={12} /> Limpiar
                  </button>
                </>
              )}
            </div>

            {/* Breadcrumb trail de nivel — visible cuando venimos de clic en categoría */}
            {levelCtx?.trail?.length > 0 && (
              <nav className="flex items-center gap-1 flex-wrap mb-3 -mt-1">
                <button onClick={handleHome} className="text-[11px] text-[#8AAAB8] hover:text-[#1F8383] transition-colors font-medium">Inicio</button>
                {levelCtx.trail.map((step, i) => (
                  <span key={i} className="flex items-center gap-1">
                    <span className="text-[#C2DFE8] text-[11px]">›</span>
                    {i < levelCtx.trail.length - 1
                      ? <button onClick={() => handleBreadcrumb(step.field, step.value, { level_1: levelCtx.trail[0]?.value, level_2: levelCtx.trail[1]?.value, level_3: levelCtx.trail[2]?.value })}
                          className="text-[11px] text-[#8AAAB8] hover:text-[#1F8383] transition-colors font-medium">{step.label}</button>
                      : <span className="text-[11px] text-[#1b3f7a] font-semibold">{step.label}</span>
                    }
                  </span>
                ))}
              </nav>
            )}

            {/* Título de la colección (o de la búsqueda) que se está viendo */}
            {collLabel && !levelCtx?.trail?.length && (
              <h2 className="text-lg font-extrabold text-[#1b3f7a] leading-tight mb-1">{collLabel}</h2>
            )}

            {/* Conteo */}
            <p className="text-xs text-[#5B7A8C] font-medium mb-4">
              {filteredProductos.length} producto{filteredProductos.length !== 1 ? "s" : ""}
              {hasFilters && visibleProductos.length !== filteredProductos.length
                ? ` de ${visibleProductos.length}` : ""}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 pb-6">
              {filteredProductos.map((p, i) => (
                <ProductCard key={p.product_id} product={p}
                  onClick={handleProductClick}
                  inProtocol={p.variants?.some(v => cartVariantIds.has(v.variant_id)) || false}
                  isFavorite={isFavorite}
                  onFavorite={toggleFavorite}
                  onQuickAdd={agregarRapido}
                  enConsultorio={consigna.productoEnConsultorio(p)}
                  tourCard={i === 0}
                  tourComision={i === tourComisionIdx}
                />
              ))}
            </div>

            {/* Sin resultados */}
            {filteredProductos.length === 0 && hasFilters && (
              <div className="text-center py-12 text-[#B0C8D4]">
                <Package size={32} className="mx-auto mb-2" />
                <p className="text-sm font-medium">Sin productos con esos filtros</p>
                <button onClick={clearFilters} className="mt-3 text-xs text-[#1F8383] font-semibold hover:underline">
                  Limpiar filtros
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Wrapper con Suspense (requerido por useSearchParams en App Router) ─────────
export default function ArmadorCarritos() {
  return (
    <Suspense>
      <ArmadorCarritosInner />
    </Suspense>
  );
}
