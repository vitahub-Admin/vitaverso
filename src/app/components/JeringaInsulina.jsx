"use client";

import { formatear } from "@/lib/peptidosCalc";

/**
 * Jeringa de insulina dibujada: el émbolo marca hasta dónde cargar.
 * La usan la calculadora de reconstitución y el panel de aplicación de la ficha.
 */
export default function JeringaInsulina({ unidades, capacidad, llenado }) {
  const marcas = capacidad <= 30 ? 5 : 10;
  const paso = capacidad / marcas;
  const x0 = 40, ancho = 300; // zona graduada del cilindro
  const xFill = x0 + ancho * llenado;
  return (
    <svg viewBox="0 0 400 90" className="w-full" role="img" aria-label={`Jeringa cargada hasta ${formatear(unidades)} unidades`}>
      <rect x={x0} y="22" width={ancho} height="36" rx="5" fill="#F4FAFB" stroke="#8AAAB8" strokeWidth="1.5" />
      <rect x={x0} y="23.5" width={Math.max(0, xFill - x0)} height="33" rx="4" fill="#2BB9B8" opacity=".35" />
      <line x1={xFill} y1="16" x2={xFill} y2="64" stroke="#1b3f7a" strokeWidth="3" strokeLinecap="round" />
      <rect x={xFill} y="30" width={Math.max(0, x0 + ancho + 22 - xFill)} height="20" fill="#C2DFE8" opacity=".6" />
      <rect x={x0 + ancho + 22} y="24" width="6" height="32" rx="2" fill="#8AAAB8" />
      <path d={`M${x0} 33 L${x0 - 22} 38 L${x0 - 22} 42 L${x0} 47 Z`} fill="#C2DFE8" stroke="#8AAAB8" strokeWidth="1.2" />
      <line x1={x0 - 22} y1="40" x2="6" y2="40" stroke="#8AAAB8" strokeWidth="1.5" strokeLinecap="round" />
      {Array.from({ length: marcas + 1 }, (_, i) => {
        const x = x0 + (ancho * i) / marcas;
        return (
          <g key={i}>
            <line x1={x} y1="58" x2={x} y2={i % 2 === 0 ? 70 : 66} stroke="#5B7A8C" strokeWidth="1.2" />
            {i % 2 === 0 && <text x={x} y="84" textAnchor="middle" fontSize="10" fill="#5B7A8C" className="tabular-nums">{Math.round(paso * i)}</text>}
          </g>
        );
      })}
    </svg>
  );
}
