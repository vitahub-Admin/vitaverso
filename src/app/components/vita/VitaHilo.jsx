"use client";

import { useEffect, useRef } from "react";
import { Package, Plus, Check, ArrowRight } from "lucide-react";
import { useVitaPro, ETIQUETA_ACCION } from "../../context/VitaProContext";

const corto = (t) => String(t ?? "").replace(/^[\s|]+/, "").split("|")[0].trim();
const pesos = (n) => (n ? `$${Number(n).toLocaleString("es-MX", { maximumFractionDigits: 0 })}` : null);

function Pensando() {
  return (
    <div className="flex items-center gap-1 px-3.5 py-3 rounded-2xl rounded-bl-md bg-[#EAF8F8] border border-[#B5E7E6] w-fit" aria-label="Vita está pensando">
      {[0, 1, 2].map((i) => (
        <span key={i} className="w-1.5 h-1.5 rounded-full bg-[#2BB9B8] animate-bounce" style={{ animationDelay: `${i * 140}ms` }} />
      ))}
    </div>
  );
}

function Tarjeta({ item }) {
  const { accionesRef, ejecutarAccion } = useVitaPro();
  const acc = accionesRef.current;
  const agregado = acc?.enProtocolo?.(item);
  const sinStock = item.all_out_of_stock;
  return (
    <div className="flex items-center gap-2.5 bg-white border border-[#D0E4EC] rounded-xl p-2">
      <div className="w-11 h-11 rounded-lg bg-[#F7F9FB] border border-[#EEF3F7] shrink-0 overflow-hidden flex items-center justify-center">
        {item.image_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={item.image_url} alt="" className="w-full h-full object-contain" />
          : <Package size={16} className="text-[#B0C8D4]" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-[#1b3f7a] leading-snug line-clamp-2">{corto(item.title)}</p>
        <p className="text-[11px] text-[#5B7A8C] truncate">
          {[item.brand, pesos(item.min_price)].filter(Boolean).join(" · ")}
        </p>
        <div className="flex flex-wrap gap-1 mt-0.5">
          {item.commission_percent > 0 && (
            <span className="text-[10px] font-bold text-[#1F8383] bg-[#EAF8F8] rounded px-1.5 py-px tabular-nums">{item.commission_percent}% comisión</span>
          )}
          {sinStock && <span className="text-[10px] font-bold text-red-500 bg-red-50 rounded px-1.5 py-px">Sin stock</span>}
          {item.is_favorite && <span className="text-[10px] font-bold text-red-400 bg-red-50 rounded px-1.5 py-px">Favorito</span>}
        </div>
      </div>
      {acc?.agregar ? (
        agregado ? (
          <span className="shrink-0 flex items-center gap-1 text-[11px] font-bold text-emerald-600"><Check size={13} /> En el protocolo</span>
        ) : (
          <button type="button" onClick={() => acc.agregar(item)} disabled={sinStock}
            className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#1b3f7a] text-white hover:bg-[#162d60] disabled:opacity-30 transition-colors">
            <Plus size={12} /> Agregar
          </button>
        )
      ) : (
        <button type="button" onClick={() => ejecutarAccion("ir_armador")}
          className="shrink-0 flex items-center gap-1 text-[11px] font-bold text-[#1F8383] hover:underline">
          Armador <ArrowRight size={12} />
        </button>
      )}
    </div>
  );
}

/** La conversación con Vita: burbujas, tarjetas de producto y botones de acción. */
export default function VitaHilo({ saludo = null, className = "" }) {
  const { mensajes, enviando, ejecutarAccion, accionesRef } = useVitaPro();
  const fin = useRef(null);

  useEffect(() => { fin.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [mensajes.length, enviando]);

  const lista = saludo && !mensajes.length ? [{ id: "saludo", rol: "vita", texto: saludo, local: true }] : mensajes;

  return (
    <div className={`flex flex-col gap-2.5 ${className}`}>
      {lista.map((m) => (
        <div key={m.id} className={`flex flex-col gap-1.5 ${m.rol === "pro" ? "items-end" : "items-start"}`}>
          <div className={`max-w-[88%] px-3.5 py-2.5 text-[13px] leading-snug rounded-2xl ${
            m.rol === "pro"
              ? "bg-[#1b3f7a] text-white rounded-br-md"
              : `bg-[#EAF8F8] border border-[#B5E7E6] text-[#0D2133] rounded-bl-md ${m.error ? "!bg-amber-50 !border-amber-200 !text-amber-800" : ""}`
          }`}>
            {m.texto}
          </div>
          {m.items?.length > 0 && (
            <div className="w-full flex flex-col gap-1.5">
              {m.items.map((it) => <Tarjeta key={it.product_id} item={it} />)}
              {accionesRef.current?.verLista && (m.items.length > 1 || m.mas?.length > 0) && (
                <button type="button" onClick={() => accionesRef.current.verLista([...m.items, ...(m.mas || [])])}
                  className="self-start text-[11px] font-bold text-[#1F8383] hover:underline">
                  Ver todos en la lista
                </button>
              )}
            </div>
          )}
          {m.acciones?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {m.acciones.map((a) => (
                <button key={a} type="button" onClick={() => ejecutarAccion(a)}
                  className="px-3 py-1.5 rounded-full text-[11px] font-bold border border-[#2BB9B8] text-[#1F8383] bg-white hover:bg-[#EAF8F8] transition-colors">
                  {ETIQUETA_ACCION[a] ?? a}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      {enviando && <Pensando />}
      <div ref={fin} />
    </div>
  );
}
