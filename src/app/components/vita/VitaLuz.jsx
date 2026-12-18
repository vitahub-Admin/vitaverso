"use client";

import "./vita.css";

/**
 * La lucecita de Vita. `lado` en px (64 = tamaño de la app); `estado`: calma | aviso | fiesta.
 * Es solo la luz: no recibe clics (lo hace quien la envuelva).
 */
export default function VitaLuz({ lado = 64, estado = "calma", className = "", style }) {
  return (
    <span
      className={`vita ${estado === "aviso" ? "vita--aviso" : estado === "fiesta" ? "vita--fiesta" : ""} ${className}`}
      style={{ "--vita-lado": `${lado}px`, ...style }}
      aria-hidden="true"
    >
      <span className="vita-flota">
        <span className="vita-cuerpo">
          <span className="vita-halo" />
          <span className="vita-glow" />
          <span className="vita-nucleo" />
        </span>
        <span className="vita-motas">
          <span className="vita-mota" />
          <span className="vita-mota" />
          <span className="vita-mota" />
        </span>
      </span>
    </span>
  );
}
