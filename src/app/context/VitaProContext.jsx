"use client";

/**
 * Vita en Vitahub Pro: la lucecita que acompaña al profesional en todas las vistas.
 *
 * Vive aquí, una sola vez, para que la conversación sea una sola aunque cambie de pantalla:
 *  · fuera del armador es una luz flotante en la esquina que abre un panel de chat;
 *  · en el armador (/armador-carritos) se va al lado del buscador y espera; si el profesional
 *    pasa el switch a "Vita", se posa donde estaba la lupa y el buscador se vuelve su chat.
 *
 * Los anclajes son elementos con `data-vita-anchor="buscador" | "lupa"`; la página que los
 * tiene llama a setAnclaje(nombre). Sin anclaje, o con el elemento fuera de pantalla, Vita
 * vuelve a la esquina. Las acciones que dependen de la página (agregar al protocolo) las
 * registra la página en `accionesRef`; sin ellas las tarjetas mandan al armador.
 *
 * Las conversaciones no se guardan: viven en memoria mientras la pestaña esté abierta.
 */

import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useCustomer } from "./CustomerContext";
import { useTour } from "./TourContext";
import VitaLuz from "../components/vita/VitaLuz";
import VitaPanel from "../components/vita/VitaPanel";

const VitaProContext = createContext(null);
export const useVitaPro = () => useContext(VitaProContext);

const OCULTA_KEY = "vh_vita_pro_oculta";
const LADO = 64;
const ESCALA = { esquina: 0.9, buscador: 0.62, lupa: 0.3 };
const MARGEN = 20;

const PAGINAS = {
  "/home": "Inicio",
  "/armador-carritos": "Protocolos Clínicos (armador)",
  "/protocolos-compartidos": "Mis Protocolos",
  "/mis-protocolos": "Mis Protocolos",
  "/contactos": "Mis Contactos",
  "/mi-tienda": "Mi Tienda",
  "/wallet": "Wallet",
  "/mis-datos": "Mis Datos",
  "/mis-carritos-merge": "Analytics",
  "/comunidad": "Comunidad",
  "/academia-vitahub": "Academia Vitahub",
  "/referral": "Invita y gana",
  "/booking-dashboard": "Mis Citas",
};

const RUTAS = {
  ir_armador: "/armador-carritos",
  ir_mis_protocolos: "/protocolos-compartidos",
  ir_mi_tienda: "/mi-tienda",
  ir_wallet: "/wallet",
  ir_mis_datos: "/mis-datos",
  ir_inicio: "/home",
};

export const ETIQUETA_ACCION = {
  ir_armador: "Abrir el armador",
  ir_mis_protocolos: "Mis protocolos",
  ir_mi_tienda: "Mi tienda",
  ir_wallet: "Mi wallet",
  ir_mis_datos: "Mis datos",
  ir_inicio: "Ir al inicio",
  iniciar_recorrido: "Muéstrame Vitahub PRO",
  soporte_whatsapp: "Escribir a soporte",
};

// Rutas sin sesión de profesional (las mismas que el layout trata como públicas)
const RUTAS_PUBLICAS = ["/", "/privacidad", "/soporte", "/terminos", "/registro"];
const esPublica = (p) => RUTAS_PUBLICAS.includes(p) || (p || "").startsWith("/cobro/");

const WHATSAPP = `https://wa.me/5215548592403?text=${encodeURIComponent("Soy profesional Vitahub y tengo una duda")}`;

export const SALUDO_ARMADOR =
  "Cuéntame el caso de tu paciente: edad, objetivo o lo que quieras resolver, y te traigo opciones del catálogo. También puedo darte opciones de un ingrediente.";

let idMensaje = 0;

export function VitaProProvider({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { customer } = useCustomer();
  const tour = useTour();

  const [mensajes, setMensajes] = useState([]); // { id, rol: "pro"|"vita", texto, items?, acciones?, error? }
  const [enviando, setEnviando] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [oculta, setOculta] = useState(false);
  const [anclaje, setAnclaje] = useState(null);
  const [pos, setPos] = useState(null); // { x, y, s } del centro de Vita en pantalla
  const [hidratado, setHidratado] = useState(false);
  const accionesRef = useRef(null);
  const mensajesRef = useRef([]);
  mensajesRef.current = mensajes;

  useEffect(() => {
    try { setOculta(localStorage.getItem(OCULTA_KEY) === "1"); } catch {}
    setHidratado(true);
  }, []);

  const ocultar = useCallback(() => {
    setOculta(true); setAbierto(false);
    try { localStorage.setItem(OCULTA_KEY, "1"); } catch {}
  }, []);
  const mostrar = useCallback(() => {
    setOculta(false);
    try { localStorage.removeItem(OCULTA_KEY); } catch {}
  }, []);

  const tourCorriendo = !!tour?.isRunning;

  // ── Dónde está Vita ─────────────────────────────────────────────────────────
  useEffect(() => {
    const medir = () => {
      const vw = window.innerWidth, vh = window.innerHeight;
      let p = { x: vw - MARGEN - 28, y: vh - MARGEN - 28, s: ESCALA.esquina };
      if (anclaje) {
        const el = document.querySelector(`[data-vita-anchor="${anclaje}"]`);
        const r = el?.getBoundingClientRect();
        if (r && r.width > 0 && r.bottom > 0 && r.top < vh) {
          p = { x: r.left + r.width / 2, y: r.top + r.height / 2, s: ESCALA[anclaje] ?? ESCALA.buscador };
        }
      }
      setPos((prev) => (prev && Math.abs(prev.x - p.x) < 1 && Math.abs(prev.y - p.y) < 1 && prev.s === p.s ? prev : p));
    };
    medir();
    const id = setInterval(medir, 250);
    window.addEventListener("resize", medir);
    window.addEventListener("scroll", medir, true);
    return () => {
      clearInterval(id);
      window.removeEventListener("resize", medir);
      window.removeEventListener("scroll", medir, true);
    };
  }, [anclaje, pathname]);

  // ── Conversación ────────────────────────────────────────────────────────────
  const pagina = PAGINAS[pathname] || (pathname || "").replace(/^\//, "") || "Inicio";

  const enviar = useCallback(async (texto) => {
    const pregunta = String(texto ?? "").trim();
    if (!pregunta || enviando) return;
    const historial = mensajesRef.current
      .filter((m) => !m.local && !m.error)
      .map((m) => ({
        rol: m.rol,
        texto: m.texto,
        productos: (m.items || []).map((i) => String(i.title ?? "").split("|")[0].trim()),
      }));
    setMensajes((prev) => [...prev, { id: ++idMensaje, rol: "pro", texto: pregunta }]);
    setEnviando(true);
    try {
      const res = await fetch("/api/pro/vita/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pregunta, historial, pagina, nombre: customer?.first_name || "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Ahorita no puedo responderte. Intenta de nuevo en un momento.");
      setMensajes((prev) => [...prev, {
        id: ++idMensaje, rol: "vita", texto: data.respuesta, items: data.items || [], acciones: data.acciones || [],
      }]);
    } catch (e) {
      setMensajes((prev) => [...prev, { id: ++idMensaje, rol: "vita", texto: e.message, error: true }]);
    } finally {
      setEnviando(false);
    }
  }, [enviando, pagina, customer]);

  const reiniciar = useCallback(() => setMensajes([]), []);

  // ── Acciones (botones que sugiere Vita) ─────────────────────────────────────
  const ejecutarAccion = useCallback((tipo) => {
    if (RUTAS[tipo]) { setAbierto(false); router.push(RUTAS[tipo]); return; }
    if (tipo === "iniciar_recorrido") { setAbierto(false); tour?.start?.(); return; }
    if (tipo === "soporte_whatsapp") window.open(WHATSAPP, "_blank", "noopener");
  }, [router, tour]);

  // Abrir a Vita: en el armador activa su modo en el buscador; en otra vista abre el panel
  const abrir = useCallback(() => {
    mostrar();
    if (anclaje && accionesRef.current?.activarVita) accionesRef.current.activarVita();
    else setAbierto(true);
  }, [mostrar, anclaje]);
  const cerrar = useCallback(() => setAbierto(false), []);

  const value = {
    mensajes, enviando, enviar, reiniciar,
    abierto, abrir, cerrar, oculta, ocultar, mostrar,
    anclaje, setAnclaje, accionesRef, ejecutarAccion,
  };

  const habilitada = hidratado && !!customer && !esPublica(pathname);
  const visible = habilitada && !tourCorriendo && pos && (!oculta || anclaje === "lupa");
  const panelAbierto = habilitada && abierto && !anclaje && !tourCorriendo;
  const alLado = anclaje === "lupa";

  const clic = () => {
    if (anclaje === "buscador") accionesRef.current?.activarVita?.();
    else if (!anclaje) setAbierto((a) => !a);
  };

  return (
    <VitaProContext.Provider value={value}>
      {children}
      {visible && (
        <button
          type="button"
          onClick={clic}
          aria-label="Hablar con Vita"
          title="Hablar con Vita"
          style={{
            position: "fixed", left: 0, top: 0, width: LADO, height: LADO, zIndex: 45,
            transform: `translate(${pos.x - LADO / 2}px, ${pos.y - LADO / 2}px) scale(${pos.s})`,
            transition: "transform 700ms cubic-bezier(.22,1,.36,1)",
            pointerEvents: alLado ? "none" : "auto",
            background: "none", border: 0, padding: 0, cursor: "pointer",
          }}
        >
          <VitaLuz lado={LADO} estado="calma" />
        </button>
      )}
      {panelAbierto && <VitaPanel />}
    </VitaProContext.Provider>
  );
}
