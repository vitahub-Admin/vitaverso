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
 * Presencia viva: al abrir sesión en el navegador saluda con un globito, y en cada cambio de
 * página da una vueltita en círculo donde esté (esquina, buscador o lupa). Sus vuelos entre
 * posiciones van en arco (x e y con curvas distintas). No se mueve con el recorrido guiado, con
 * el panel abierto, si el profesional la ocultó o si su sistema pide menos movimiento.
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
const DIA_KEY = "vh_vita_pro_saludo_dia"; // localStorage: último día en que Vita saludó en un chat
const hoy = () => new Date().toLocaleDateString("en-CA"); // AAAA-MM-DD, hora local
const ETIQUETA_KEY = "vh_vita_etiqueta"; // evento/campaña a medir: llega en la URL como ?etiqueta=xxx y se recuerda en la sesión
const SALUDO_KEY = "vh_vita_pro_saludo"; // sessionStorage: una vez por sesión del navegador
const RADIO_VUELTA = 34;   // en px locales de Vita (se escala con ella)
const DURACION_VUELTA = 1400;

const dormirMs = (ms, timers) => new Promise((r) => timers.push(setTimeout(r, ms)));

// Vueltita en círculo que empieza y termina en el sitio de Vita (el centro del círculo queda arriba)
function fotogramasVuelta() {
  const N = 28;
  const suave = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2);
  return Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N;
    const a = suave(t) * Math.PI * 2;
    const x = RADIO_VUELTA * Math.sin(a);
    const y = -RADIO_VUELTA * (1 - Math.cos(a));
    const e = 1 + 0.14 * Math.sin(Math.PI * t);
    return { transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${e.toFixed(3)})`, offset: t };
  });
}

function saludoDelDia(nombre) {
  const h = new Date().getHours();
  const franja = h < 12 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
  const n = String(nombre || "").trim().split(/\s+/)[0];
  return `${franja}${n ? `, ${n}` : ""}. Soy Vita; aquí ando por si me necesitas.`;
}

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
  "/peptidos": "Péptidos",
  "/peptidos/calculadora": "Calculadora de péptidos",
};

const RUTAS = {
  ir_armador: "/armador-carritos",
  ir_mis_protocolos: "/protocolos-compartidos",
  ir_mi_tienda: "/mi-tienda",
  ir_wallet: "/wallet",
  ir_mis_datos: "/mis-datos",
  ir_inicio: "/home",
  ir_peptidos: "/peptidos",
  ir_calculadora_peptidos: "/peptidos/calculadora",
};

export const ETIQUETA_ACCION = {
  ir_armador: "Abrir el armador",
  ir_mis_protocolos: "Mis protocolos",
  ir_mi_tienda: "Mi tienda",
  ir_wallet: "Mi wallet",
  ir_mis_datos: "Mis datos",
  ir_inicio: "Ir al inicio",
  ir_peptidos: "Ver péptidos",
  ir_calculadora_peptidos: "Abrir la calculadora",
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
  const [saludo, setSaludo] = useState(null); // texto del globito de bienvenida
  const [avisoOculta, setAvisoOculta] = useState(false); // aviso tras ocultarla: cómo volver a verla
  const estadoRef = useRef({});
  const vueltaRef = useRef(null);
  const accionesRef = useRef(null);
  const mensajesRef = useRef([]);
  mensajesRef.current = mensajes;

  useEffect(() => {
    try { setOculta(localStorage.getItem(OCULTA_KEY) === "1"); } catch {}
    setHidratado(true);
  }, []);

  const ocultar = useCallback(() => {
    setOculta(true); setAbierto(false); setAvisoOculta(true);
    try { localStorage.setItem(OCULTA_KEY, "1"); } catch {}
  }, []);
  const mostrar = useCallback(() => {
    setOculta(false); setAvisoOculta(false);
    try { localStorage.removeItem(OCULTA_KEY); } catch {}
  }, []);

  useEffect(() => {
    if (!avisoOculta) return;
    const t = setTimeout(() => setAvisoOculta(false), 7000);
    return () => clearTimeout(t);
  }, [avisoOculta]);

  const tourCorriendo = !!tour?.isRunning;
  const habilitada = hidratado && !!customer && !esPublica(pathname);
  estadoRef.current = { tourCorriendo, oculta, abierto, nombre: customer?.first_name };

  // ── Presencia viva: saluda al abrir sesión y da una vueltita en cada página nueva ──
  useEffect(() => {
    if (!habilitada) return;
    const timers = [];
    let anim = null;
    const libre = () => {
      const e = estadoRef.current;
      return !e.tourCorriendo && !e.oculta && !e.abierto;
    };
    (async () => {
      await dormirMs(600, timers); // que la página termine de pintar
      if (!libre()) return;
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      let primera = false;
      try {
        primera = sessionStorage.getItem(SALUDO_KEY) !== "1";
        if (primera) sessionStorage.setItem(SALUDO_KEY, "1");
      } catch {}
      anim = vueltaRef.current?.animate?.(fotogramasVuelta(), { duration: DURACION_VUELTA, easing: "linear" }) ?? null;
      if (primera) {
        await dormirMs(DURACION_VUELTA + 300, timers);
        if (!libre()) return;
        setSaludo(saludoDelDia(estadoRef.current.nombre));
        await dormirMs(8000, timers);
        setSaludo(null);
      }
    })();
    return () => { timers.forEach(clearTimeout); anim?.cancel(); setSaludo(null); };
  }, [pathname, habilitada]);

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
    let saludar = false;
    try { saludar = localStorage.getItem(DIA_KEY) !== hoy(); } catch {}
    let etiqueta = null;
    try {
      const url = new URLSearchParams(window.location.search).get("etiqueta");
      if (url) sessionStorage.setItem(ETIQUETA_KEY, url);
      etiqueta = sessionStorage.getItem(ETIQUETA_KEY);
    } catch {}
    try {
      const res = await fetch("/api/pro/vita/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pregunta, historial, pagina, nombre: customer?.first_name || "", saludar, etiqueta }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Ahorita no puedo responderte. Intenta de nuevo en un momento.");
      if (saludar) { try { localStorage.setItem(DIA_KEY, hoy()); } catch {} }
      setMensajes((prev) => [...prev, {
        id: ++idMensaje, rol: "vita", texto: data.respuesta, items: data.items || [], mas: data.mas || [], acciones: data.acciones || [],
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
            // Eje x en esta capa, eje y en la de adentro, cada uno con su curva: el vuelo sale en arco
            transform: `translateX(${pos.x - LADO / 2}px)`,
            transition: "transform 1000ms cubic-bezier(.45,0,.2,1)",
            // La caja del botón queda arriba del todo: solo la lucecita recibe el clic
            pointerEvents: "none",
            background: "none", border: 0, padding: 0,
          }}
        >
          <span
            style={{
              display: "block", width: LADO, height: LADO,
              transform: `translateY(${pos.y - LADO / 2}px)`,
              transition: "transform 1000ms cubic-bezier(.15,.85,.3,1.12)",
            }}
          >
            <span
              style={{
                display: "block", width: LADO, height: LADO,
                transform: `scale(${pos.s})`,
                transition: "transform 1000ms cubic-bezier(.22,1,.36,1)",
              }}
            >
              <span
                ref={vueltaRef}
                style={{ display: "block", width: LADO, height: LADO, pointerEvents: alLado ? "none" : "auto", cursor: "pointer" }}
              >
                <VitaLuz lado={LADO} estado="calma" />
              </span>
            </span>
          </span>
        </button>
      )}
      {saludo && visible && !panelAbierto && (
        <button
          type="button"
          onClick={() => { setSaludo(null); abrir(); }}
          className="vita-burbuja"
          style={{
            position: "fixed", zIndex: 46, top: Math.max(12, pos.y - 26), maxWidth: 250,
            ...(pos.x > window.innerWidth / 2
              ? { right: window.innerWidth - pos.x + 38 }
              : { left: pos.x + 38 }),
          }}
        >
          {saludo}
        </button>
      )}
      {avisoOculta && habilitada && oculta && (
        <div
          role="status"
          className="vita-burbuja"
          style={{ position: "fixed", zIndex: 46, right: MARGEN, bottom: MARGEN, maxWidth: 290, cursor: "default" }}
        >
          Vita quedó oculta. Para volver a verla, toca «Hablar con Vita» en el menú lateral.
          <button
            type="button"
            onClick={mostrar}
            style={{ display: "block", marginTop: 6, padding: 0, border: 0, background: "none", color: "#1E8FA8", fontWeight: 800, fontSize: 12, cursor: "pointer" }}
          >
            Deshacer
          </button>
        </div>
      )}
      {panelAbierto && <VitaPanel />}
    </VitaProContext.Provider>
  );
}
