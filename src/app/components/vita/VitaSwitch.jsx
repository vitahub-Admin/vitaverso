"use client";
import "./vita.css";

import { useRef, useState } from "react";
import { Search } from "lucide-react";

/**
 * Switch del buscador: lupa a un lado, Vita al otro. La pastilla se desliza con un
 * pequeño rebote y se estira al moverse; también se puede arrastrar. Al elegir Vita,
 * la lucecita (que vive en VitaProContext) se posa donde estaba la lupa del buscador.
 */
export default function VitaSwitch({ vita, onChange, ...rest }) {
  const pista = useRef(null);
  const arrastre = useRef(null); // { x0, movido }
  const [dx, setDx] = useState(null); // px de la pastilla mientras se arrastra
  const [estira, setEstira] = useState(0); // cambia en cada giro para reiniciar la animación

  const mitad = () => (pista.current ? (pista.current.offsetWidth - 8) / 2 : 0);
  const elegir = (v) => { if (v !== vita) { setEstira((n) => n + 1); onChange(v); } };

  const abajo = (e) => {
    arrastre.current = { x0: e.clientX - (vita ? mitad() : 0), movido: false };
    pista.current?.setPointerCapture?.(e.pointerId);
  };
  const mueve = (e) => {
    const a = arrastre.current;
    if (!a) return;
    const x = Math.max(0, Math.min(mitad(), e.clientX - a.x0));
    if (Math.abs(x - (vita ? mitad() : 0)) > 4) a.movido = true;
    if (a.movido) setDx(x);
  };
  const arriba = (e) => {
    const a = arrastre.current;
    arrastre.current = null;
    pista.current?.releasePointerCapture?.(e.pointerId);
    if (a?.movido && dx != null) { setDx(null); elegir(dx > mitad() / 2); return; }
    setDx(null);
    // Un toque: lo decide el lado tocado
    const r = pista.current.getBoundingClientRect();
    elegir(e.clientX - r.left > r.width / 2);
  };

  const x = dx ?? (vita ? mitad() : 0);

  return (
    <div
      ref={pista} role="switch" aria-checked={vita} tabIndex={0}
      aria-label="Buscar normal o hablar con Vita"
      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter" || e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); elegir(e.key === "ArrowLeft" ? false : e.key === "ArrowRight" ? true : !vita); } }}
      onPointerDown={abajo} onPointerMove={mueve} onPointerUp={arriba} onPointerCancel={() => { arrastre.current = null; setDx(null); }}
      className="relative flex items-center w-[148px] h-9 p-1 rounded-full bg-[#F0F5F8] select-none cursor-pointer touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2BB9B8]"
      {...rest}
    >
      {/* Pastilla */}
      <span
        className="absolute top-1 bottom-1 left-1 rounded-full"
        style={{
          width: "calc(50% - 4px)",
          transform: `translateX(${x}px)`,
          transition: dx == null ? "transform 420ms cubic-bezier(.34,1.45,.5,1)" : "none",
        }}
      >
        <span
          key={estira}
          className={`block w-full h-full rounded-full shadow-sm transition-colors duration-300 ${vita ? "bg-[#2BB9B8]" : "bg-white"}`}
          style={estira ? { animation: "vita-pastilla-estira 420ms ease-out", transformOrigin: vita ? "left center" : "right center" } : undefined}
        />
      </span>

      <span className={`relative z-10 flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors duration-300 ${!vita ? "text-[#1b3f7a]" : "text-[#8AAAB8]"}`}>
        <Search size={13} /> Buscar
      </span>
      <span className={`relative z-10 flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors duration-300 ${vita ? "text-[#0D2133]" : "text-[#8AAAB8]"}`}>
        {/* Icono de Vita: su luz, en chiquito */}
        <span aria-hidden="true" className="relative w-3.5 h-3.5 inline-flex items-center justify-center">
          <span className="absolute inset-0 rounded-full" style={{ background: "radial-gradient(circle, #fff 0%, rgba(43,185,184,.95) 38%, transparent 100%)" }} />
          <span className="relative w-1.5 h-1.5 rounded-full bg-white" />
        </span>
        Vita
      </span>
    </div>
  );
}
