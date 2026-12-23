"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Fila que se desplaza de costado (solapas, navegación de colecciones).
 *
 * Sin una señal, una fila cortada parece terminada: la barra de scroll está oculta
 * y en una pantalla angosta la última solapa queda partida contra el borde sin que
 * nada invite a arrastrar. Esto deja un velo degradado del lado donde todavía hay
 * contenido y, encima, un botón para empujar la fila (en escritorio no hay dedo).
 *
 * El velo no recibe clics; el botón sí. Si todo entra, no se dibuja ninguno de los dos.
 *
 * El borde de la fila va en `claseExterna`, no en `className`: el velo se mide contra
 * el interior del contenedor, así que un borde puesto afuera no queda tapado.
 */
export default function FilaDeslizable({
  children,
  className = "",       // va al elemento que scrollea (el que lleva flex, padding, etc.)
  claseExterna = "",     // va al contenedor: bordes y fondo
  fondo = "#FFFFFF",     // color sobre el que se desvanece el velo
  etiqueta = "la fila",  // para el aria-label de los botones
  ...rest                // role="tablist" y demás, al elemento que scrollea
}) {
  const ref = useRef(null);
  const [bordes, setBordes] = useState({ izq: false, der: false });

  const medir = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const sobra = el.scrollWidth - el.clientWidth - el.scrollLeft;
    // 2px de tolerancia: con zoom o anchos fraccionarios el resto nunca llega a 0 exacto.
    setBordes({ izq: el.scrollLeft > 2, der: sobra > 2 });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    medir();
    // El ancho del contenido cambia sin que cambie el del contenedor (una solapa que
    // aparece, una fuente que termina de cargar), así que se observan los dos.
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    for (const hijo of el.children) ro.observe(hijo);
    return () => ro.disconnect();
  }, [medir, children]);

  const empujar = (signo) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: signo * Math.max(140, el.clientWidth * 0.6), behavior: "smooth" });
  };

  return (
    <div className={`relative min-w-0 ${claseExterna}`}>
      <div
        ref={ref}
        onScroll={medir}
        className={`overflow-x-auto overscroll-x-contain [&::-webkit-scrollbar]:hidden ${className}`}
        {...rest}
      >
        {children}
      </div>

      {["izq", "der"].map((lado) => {
        const visible = bordes[lado];
        const esIzq = lado === "izq";
        const Chevron = esIzq ? ChevronLeft : ChevronRight;
        return (
          <div
            key={lado}
            // El velo nunca recibe clics: tapa parte de la fila y robaría los de las
            // solapas que quedan debajo. Solo el botón es clickeable.
            className={`pointer-events-none absolute inset-y-0 ${esIzq ? "left-0" : "right-0"} flex items-center transition-opacity duration-200 ${visible ? "opacity-100" : "opacity-0"}`}
            style={{
              width: "52px",
              background: `linear-gradient(to ${esIzq ? "right" : "left"}, ${fondo} 38%, ${fondo}00)`,
              justifyContent: esIzq ? "flex-start" : "flex-end",
            }}
            aria-hidden={!visible}
          >
            <button
              type="button"
              tabIndex={visible ? 0 : -1}
              onClick={() => empujar(esIzq ? -1 : 1)}
              aria-label={`Ver más de ${etiqueta} hacia la ${esIzq ? "izquierda" : "derecha"}`}
              className={`${visible ? "pointer-events-auto" : "pointer-events-none"} ${esIzq ? "ml-1" : "mr-1"} w-6 h-6 rounded-full bg-white border border-[#D0E4EC] shadow-[0_1px_4px_rgba(27,63,122,.12)] flex items-center justify-center text-[#5B7A8C] transition-colors hover:text-[#1b3f7a] hover:border-[#2BB9B8]`}
            >
              <Chevron size={14} strokeWidth={2.5} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
