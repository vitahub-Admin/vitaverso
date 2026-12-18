"use client";

import { useState } from "react";
import { X, Send, EyeOff, RotateCcw } from "lucide-react";
import { useVitaPro } from "../../context/VitaProContext";
import VitaLuz from "./VitaLuz";
import VitaHilo from "./VitaHilo";

const SUGERENCIAS = [
  "¿Cómo armo y envío un protocolo?",
  "Mujer de 45 con fatiga y caída de cabello",
  "Muéstrame Vitahub PRO",
];

/** El panel de chat de Vita fuera del armador (en el armador el chat vive en el buscador). */
export default function VitaPanel() {
  const { mensajes, enviando, enviar, cerrar, ocultar, reiniciar } = useVitaPro();
  const [texto, setTexto] = useState("");

  const mandar = (e) => {
    e?.preventDefault();
    const t = texto;
    setTexto("");
    enviar(t);
  };

  return (
    <div
      role="dialog" aria-label="Vita"
      className="fixed z-[46] bottom-[88px] right-3 sm:right-5 w-[min(380px,calc(100vw-24px))] h-[min(540px,68vh)] bg-white rounded-2xl border border-[#D0E4EC] shadow-2xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#EEF3F7] shrink-0">
        <span className="w-9 h-9 flex items-center justify-center shrink-0 -ml-1"><VitaLuz lado={44} estado="calma" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#0D2133] leading-tight">Vita</p>
          <p className="text-[11px] text-[#5B7A8C] leading-tight">Tu guía en Vitahub PRO</p>
        </div>
        {mensajes.length > 0 && (
          <button type="button" onClick={reiniciar} title="Nueva conversación" aria-label="Nueva conversación"
            className="p-1.5 text-[#8AAAB8] hover:text-[#5B7A8C]"><RotateCcw size={15} /></button>
        )}
        <button type="button" onClick={ocultar} title="Ocultar a Vita (la vuelves a llamar desde el menú)" aria-label="Ocultar a Vita"
          className="p-1.5 text-[#8AAAB8] hover:text-[#5B7A8C]"><EyeOff size={15} /></button>
        <button type="button" onClick={cerrar} aria-label="Cerrar"
          className="p-1.5 text-[#8AAAB8] hover:text-[#5B7A8C]"><X size={16} /></button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3">
        <VitaHilo saludo="Hola, soy Vita. Pregúntame cómo usar Vitahub PRO o cuéntame el caso de un paciente y te busco opciones del catálogo." />
        {!mensajes.length && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {SUGERENCIAS.map((s) => (
              <button key={s} type="button" onClick={() => enviar(s)}
                className="px-3 py-1.5 rounded-full text-[11px] font-semibold border border-[#D0E4EC] text-[#1b3f7a] bg-white hover:border-[#2BB9B8] hover:bg-[#EAF8F8] transition-colors text-left">
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={mandar} className="flex items-center gap-2 px-3 py-3 border-t border-[#EEF3F7] shrink-0">
        <input
          value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={600}
          placeholder="Escríbele a Vita…"
          className="flex-1 bg-[#F7F9FB] border border-[#D0E4EC] rounded-lg px-3.5 py-2 text-sm text-[#1b3f7a] placeholder:text-[#B0C8D4] focus:outline-none focus:border-[#2BB9B8] focus:bg-white"
        />
        <button type="submit" disabled={enviando || !texto.trim()} aria-label="Enviar"
          className="p-2.5 rounded-lg bg-[#2BB9B8] text-[#0D2133] hover:bg-[#26A3A2] disabled:opacity-30 transition-colors">
          <Send size={15} />
        </button>
      </form>
    </div>
  );
}
