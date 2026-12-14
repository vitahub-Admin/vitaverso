"use client";

// Pacientes que usan Mi Vitahub (la app de clientes): constancia de los últimos 30 días y
// logros ganados. Si ningún paciente usa la app, no se muestra nada.
import { useEffect, useState } from "react";
import { Smartphone, Award } from "lucide-react";

const fechaCorta = (ymd) => {
  const [y, m, d] = String(ymd).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
};

export default function PacientesApp() {
  const [pacientes, setPacientes] = useState(null);

  useEffect(() => {
    fetch("/api/pro/pacientes-app")
      .then((r) => r.json())
      .then((d) => setPacientes(d.ok ? d.pacientes : []))
      .catch(() => setPacientes([]));
  }, []);

  if (!pacientes?.length) return null;

  return (
    <div className="bg-white border border-[#D0E4EC] rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-[#EEF3F7] flex items-center gap-2">
        <div className="w-8 h-8 rounded-xl bg-[#E6F4F8] flex items-center justify-center">
          <Smartphone size={16} className="text-[#1F8383]" />
        </div>
        <div>
          <p className="text-sm font-extrabold text-[#1b3f7a] leading-tight">Tus pacientes en Mi Vitahub</p>
          <p className="text-xs text-[#5B7A8C]">Cuántos días marcaron sus tomas en el último mes y las insignias que ganaron</p>
        </div>
      </div>
      <div className="divide-y divide-[#EEF3F7]">
        {pacientes.map((p) => (
          <div key={p.email} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <div className="sm:w-56 min-w-0">
              <p className="text-sm font-bold text-[#1b3f7a] truncate capitalize">{p.nombre || p.email}</p>
              {p.nombre ? <p className="text-xs text-[#8AAAB8] truncate">{p.email}</p> : null}
            </div>
            <div className="sm:w-44 shrink-0">
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-[#EEF3F7] overflow-hidden">
                  <div className="h-full bg-[#2BB9B8]" style={{ width: `${Math.round((p.diasActivos30 / 30) * 100)}%` }} />
                </div>
                <span className="text-xs font-bold text-[#1b3f7a] tabular-nums">{p.diasActivos30}/30</span>
              </div>
              <p className="text-[11px] text-[#8AAAB8] mt-0.5">
                {p.ultimaToma ? `Última toma: ${fechaCorta(p.ultimaToma)}` : "Sin tomas este mes"}
              </p>
            </div>
            <div className="flex-1 flex flex-wrap gap-1.5">
              {p.logros.length ? p.logros.map((l) => (
                <span
                  key={l.nombre}
                  title={l.detalle ?? ""}
                  className="inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-0.5 border"
                  style={{ color: l.color, borderColor: `${l.color}55`, backgroundColor: `${l.color}14` }}
                >
                  <Award size={11} /> {l.nombre}
                </span>
              )) : <span className="text-xs text-[#B0C8D4]">Sin insignias todavía</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
