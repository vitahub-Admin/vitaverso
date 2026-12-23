"use client";

import { FlaskConical } from "lucide-react";

const dinero = (n) => (n == null ? "" : Number(n).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }));

// Las 7 familias del catálogo, en el orden del fabricante. El nombre y el lema completos
// también viajan en `datos` de cada péptido, pero la lista no pide esa columna (pesa).
export const FAMILIAS = [
  ["SCULPT", "Sculpt", "Metabólico · Composición corporal"],
  ["PERFORMANCE", "Performance", "Recuperación · Regeneración"],
  ["BALANCE", "Balance", "Sueño · Inflamación"],
  ["BEAUTY", "Beauty", "Piel · Colágeno"],
  ["LONGEVITY", "Longevity", "Longevidad · Energía celular"],
  ["MIND", "Mind", "Cognición · Ánimo"],
  ["DRIVE", "Drive", "Bienestar sexual"],
];

/**
 * Agrupa el catálogo por familia, en el orden del fabricante. Lo que venga con una familia
 * desconocida (o sin familia) cae en un grupo final para que nunca desaparezca de la vista.
 */
export function agruparPorFamilia(lista) {
  const porFamilia = new Map(FAMILIAS.map(([clave, nombre, lema]) => [clave, { clave, nombre, lema, items: [] }]));
  const sueltos = { clave: "_otros", nombre: "Otros", lema: "", items: [] };
  for (const p of lista ?? []) (porFamilia.get(p.familia) ?? sueltos).items.push(p);
  return [...porFamilia.values(), sueltos].filter((g) => g.items.length > 0);
}

/**
 * La misma tarjeta que el armador usa para un producto (`ProductCard`), con los datos de un
 * péptido: mismo alto de foto, mismo orden de información y mismo botón abajo. Cambia solo lo que
 * tiene que cambiar: el botón no agrega al protocolo, lleva a la ficha, porque un péptido se
 * prepara (dosis, agua, jeringa) antes de prescribirse.
 *
 * Es una copia de la estructura, no una importación: `ProductCard` vive dentro del armador y
 * arrastra favoritos, consignación y pedido de reposición, que no aplican acá.
 */
export default function PeptidoCard({ p, enProtocolo, onClick }) {
  const agotado = !(p.stock > 0);
  return (
    <button
      type="button"
      onClick={() => onClick(p)}
      className="text-left bg-white rounded-xl border border-[#D0E4EC] overflow-hidden flex flex-col hover:shadow-md hover:border-[#2BB9B8]/40 transition-all group"
    >
      <div className="relative bg-[#F7F9FB] p-3 flex items-center justify-center" style={{ height: "148px" }}>
        {p.imagen_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={p.imagen_url} alt={p.nombre} className={`h-full w-full object-contain ${agotado ? "opacity-40" : ""}`} />
          : <div className="flex items-center justify-center w-full h-full text-[#B0C8D4]"><FlaskConical size={32} /></div>}
        <div className="absolute top-2 left-2 flex flex-col gap-1">
          {agotado && <span className="bg-red-50 text-red-500 border border-red-200 text-[9px] font-extrabold px-2 py-0.5 rounded uppercase tracking-widest">Agotado</span>}
          {!agotado && p.stock <= 5 && (
            <span className="bg-amber-50 text-amber-600 border border-amber-200 text-[9px] font-extrabold px-2 py-0.5 rounded uppercase tracking-widest">
              {p.stock === 1 ? "Último" : `Últimas ${p.stock}`}
            </span>
          )}
        </div>
      </div>

      <div className="px-3 pt-2.5 pb-2 flex flex-col flex-1 gap-1">
        <p className="text-xs font-bold text-[#1b3f7a] leading-snug line-clamp-2">{p.nombre}</p>
        {p.comision_pct > 0 && (
          <p className="text-[10px] font-extrabold text-[#1F8383]">+{p.comision_pct}% comisión</p>
        )}
        {p.subtitulo && <p className="text-[10px] text-[#5B7A8C] truncate">{p.subtitulo}</p>}
        <p className="text-sm font-extrabold text-[#1b3f7a] tabular-nums mt-auto pt-1">{dinero(p.precio) || "—"}</p>
      </div>

      <div className="px-3 pb-3 pt-1.5">
        <span className={`block w-full text-center text-[11px] font-bold py-1.5 rounded-lg border transition-all ${
          enProtocolo
            ? "bg-[#E6F4F8] text-[#1F8383] border-[#C2DFE8]"
            : "bg-[#F7F9FB] text-[#1b3f7a] border-[#D0E4EC] group-hover:bg-[#1b3f7a] group-hover:text-white group-hover:border-[#1b3f7a]"}`}>
          {enProtocolo ? "✓ En protocolo" : "Ver"}
        </span>
      </div>
    </button>
  );
}

/**
 * El catálogo entero: las tarjetas en el mismo grid que usa el armador para una colección, con un
 * separador por familia.
 */
export function GridPeptidos({ lista, enProtocolo, onAbrir }) {
  const grupos = agruparPorFamilia(lista);
  return (
    <>
      {grupos.map(({ clave, nombre, lema, items }) => (
        <section key={clave} className="mb-8 last:mb-0">
          <div className="flex items-baseline gap-2 mb-3">
            <h2 className="text-lg font-extrabold text-[#1b3f7a] leading-tight">{nombre}</h2>
            <span className="text-xs text-[#5B7A8C] font-medium">{lema}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {items.map((p) => (
              <PeptidoCard key={p.slug} p={p} enProtocolo={enProtocolo(p)} onClick={onAbrir} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
