"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Calculator, FileText, FlaskConical, Download, AlertTriangle, PlayCircle, SlidersHorizontal } from "lucide-react";
import JeringaInsulina from "../components/JeringaInsulina";
import FilaDeslizable from "../components/FilaDeslizable";
import { JERINGAS, calcularReconstitucion, formatear } from "@/lib/peptidosCalc";
import { itemPeptido, instruccionPeptido } from "@/lib/carritoLocal";
import { comisionPct } from "@/lib/peptidosClave";

const dinero = (n) => (n == null ? "" : Number(n).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }));
const fecha = (f) => (f ? new Date(`${String(f).slice(0, 10)}T12:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }) : "—");

function Vacio({ children }) { return <p className="text-sm text-[#8AAAB8] leading-relaxed">{children}</p>; }
function Rotulo({ children }) { return <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">{children}</p>; }
function Parrafo({ children }) { return <p className="text-sm text-[#0D2133] leading-relaxed">{children}</p>; }

function Seccion({ titulo, children }) {
  return <section className="flex flex-col gap-2">{titulo && <Rotulo>{titulo}</Rotulo>}{children}</section>;
}

function Items({ items, numerado }) {
  if (!items?.length) return null;
  const Etiqueta = numerado ? "ol" : "ul";
  return (
    <Etiqueta className="flex flex-col gap-1.5">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2.5 text-sm text-[#0D2133] leading-relaxed">
          {numerado
            ? <span className="shrink-0 w-5 h-5 mt-0.5 rounded-full bg-[#E6F4F8] text-[#1F8383] text-[11px] font-extrabold flex items-center justify-center tabular-nums">{i + 1}</span>
            : <span className="shrink-0 w-1.5 h-1.5 mt-[7px] rounded-full bg-[#2BB9B8]" />}
          <span>{t}</span>
        </li>
      ))}
    </Etiqueta>
  );
}

function Tabla({ columnas, filas }) {
  if (!filas?.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        {columnas?.length > 0 && (
          <thead>
            <tr className="text-left text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">
              {columnas.map((c, i) => <th key={i} className="pb-2 pr-3 font-extrabold">{c}</th>)}
            </tr>
          </thead>
        )}
        <tbody>
          {filas.map((f, i) => (
            <tr key={i} className="border-t border-[#EEF3F7] text-[#0D2133]">
              {f.map((c, j) => <td key={j} className={`py-2 pr-3 ${j > 0 ? "tabular-nums" : ""}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Pares etiqueta/valor: ficha técnica y datos técnicos. */
function Pares({ filas }) {
  if (!filas?.length) return null;
  return (
    <dl className="flex flex-col divide-y divide-[#EEF3F7]">
      {filas.map(([etiqueta, valor], i) => (
        <div key={i} className="py-2 grid gap-1 sm:grid-cols-[180px_1fr] sm:gap-4">
          <dt className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C] sm:pt-0.5">{etiqueta}</dt>
          <dd className="text-sm text-[#0D2133] leading-relaxed">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Un bloque de mecanismo o de protocolo: título chico, texto, viñetas, tabla y cierre. */
function BloqueTexto({ bloque }) {
  return (
    <div className="flex flex-col gap-2">
      {bloque.titulo && <p className="text-sm font-bold text-[#1b3f7a] leading-snug">{bloque.titulo}</p>}
      {bloque.texto && <Parrafo>{bloque.texto}</Parrafo>}
      <Items items={bloque.items} />
      {bloque.filas && <Tabla columnas={bloque.columnas} filas={bloque.filas} />}
      {bloque.cierre && <Parrafo>{bloque.cierre}</Parrafo>}
    </div>
  );
}

function Aviso({ children }) {
  return (
    <div className="flex gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200">
      <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
      <p className="text-xs text-amber-900 leading-relaxed">{children}</p>
    </div>
  );
}

const inputCls = "w-24 bg-[#F7F9FB] border border-[#D0E4EC] rounded-lg px-3 py-2 text-sm text-[#1b3f7a] tabular-nums focus:outline-none focus:border-[#2BB9B8] focus:bg-white";

/**
 * La ficha de un péptido, con el formato de la ficha de producto del armador: foto y pestañas a la
 * izquierda, panel de prescripción sticky a la derecha y el pie con los frascos y el botón.
 *
 * No sabe de rutas ni de carrito: recibe el péptido ya cargado y avisa hacia afuera. Así la usan
 * los dos caminos sin duplicarla — la pestaña Péptidos del armador (que la mete en su estado) y la
 * página suelta /peptidos/<slug> (que escribe en el localStorage y navega al armador).
 *
 * @param {object}   peptido      la ficha completa, como la devuelve /api/pro/peptidos/<slug>
 * @param {object}   cartItem     el ítem del protocolo si este péptido ya está, o null
 * @param {function} onBack       volver al catálogo
 * @param {string}   backLabel    qué dice el botón de volver
 * @param {function} onAgregar    recibe el ítem de carrito ya armado
 * @param {function} onQuitar     saca el péptido del protocolo (recibe el variant_id)
 * @param {function} onVerProtocolo  ir al borrador; sin esto, no se ofrece
 */
export default function FichaPeptido({ peptido, cartItem = null, onBack, backLabel = "Péptidos", onAgregar, onQuitar, onVerProtocolo }) {
  const p = peptido;
  const [tab, setTab] = useState("info");

  const d = p?.datos ?? {};
  const pauta = d.pauta ?? null;
  // Si ya está en el protocolo, la ficha abre con la pauta con la que se prescribió, no con la del
  // fabricante: es la misma idea que en la ficha de un producto, que muestra lo ya indicado.
  const guardada = cartItem?.peptido ?? null;

  // Panel de aplicación: arranca con lo que indica el fabricante y el profesional lo cambia.
  const [dosis, setDosis] = useState(() => {
    const v = guardada?.dosis ?? pauta?.dosis;
    return v == null ? "" : String(v);
  });
  const [unidadDosis, setUnidadDosis] = useState(guardada?.unidad || pauta?.unidad || "mg");
  const [agua, setAgua] = useState(() => {
    const v = guardada?.agua_ml ?? d.agua_ml;
    return v == null ? "" : String(v);
  });
  const [jeringa, setJeringa] = useState(
    () => JERINGAS.find((j) => j.etiqueta === guardada?.jeringa)?.id ?? "1"
  );
  // Como con los suplementos, la pauta del fabricante alcanza en la gran mayoría de los casos: se
  // muestra resuelta y los campos se abren solo si hay que ajustarla. Si la ficha no trae pauta,
  // se abren solos, porque entonces no hay nada que aceptar.
  const [ajustando, setAjustando] = useState(!pauta && !guardada);
  const [cantidad, setCantidad] = useState(cartItem?.quantity ?? 1);
  const yaEnProtocolo = Boolean(cartItem);

  const usarDelFabricante = () => {
    if (d.agua_ml) setAgua(String(d.agua_ml));
    if (pauta?.dosis != null) { setDosis(String(pauta.dosis)); setUnidadDosis(pauta.unidad || "mg"); }
  };
  const tocado = Boolean(pauta) && (
    String(pauta.dosis) !== String(dosis) || (pauta.unidad || "mg") !== unidadDosis || String(d.agua_ml ?? "") !== String(agua)
  );

  const calc = useMemo(
    () => calcularReconstitucion({ mgFrasco: p?.mg_por_vial, mlAgua: agua, dosis, unidadDosis, jeringa }),
    [p?.mg_por_vial, agua, dosis, unidadDosis, jeringa]
  );
  const jer = JERINGAS.find((j) => j.id === jeringa) ?? JERINGAS[0];

  // ── Agregar al protocolo ────────────────────────────────────────────────────
  // La ficha arma el ítem y lo entrega; quién la usa decide dónde va (el estado del armador o el
  // localStorage que el armador lee al montarse).
  const [avisoCarrito, setAvisoCarrito] = useState(null);
  // ¿Hay algo distinto de lo que ya se prescribió? Es lo que decide si el botón dice "Actualizar".
  const hayCambios = !cartItem || (
    String(guardada?.dosis ?? "") !== String(dosis) ||
    (guardada?.unidad || "mg") !== unidadDosis ||
    String(guardada?.agua_ml ?? "") !== String(agua) ||
    (guardada?.jeringa || "") !== jer.etiqueta ||
    (cartItem.quantity || 1) !== cantidad
  );

  const agregarAlProtocolo = () => {
    if (!p || !(p.stock > 0) || !calc) return;
    const pautaNueva = {
      dosis: dosis === "" ? null : Number(dosis),
      unidad: unidadDosis,
      agua_ml: agua === "" ? null : Number(agua),
      unidades: calc ? Number(formatear(calc.unidades)) : null,
      jeringa: jer.etiqueta,
      frecuencia: pauta?.frecuencia || null,
      via: pauta?.via || null,
    };
    const item = itemPeptido({
      peptido: p,
      pauta: { ...pautaNueva, instruccion: instruccionPeptido(pautaNueva) },
      cantidad,
    });
    const r = onAgregar?.(item);
    if (r === "error") {
      setAvisoCarrito({ tipo: "aviso", texto: "No se pudo guardar en este navegador. Prueba sin modo privado." });
    }
  };

  // Documentación y Videos están siempre, aunque todavía no haya nada cargado.
  // Las demás solo si la ficha del fabricante trae ese apartado.
  const tabs = useMemo(() => {
    if (!p) return [];
    const hay = {
      info: true,
      sirve: Boolean(d.beneficios?.length || d.mecanismo),
      reconst: Boolean(d.reconstitucion || d.conversion),
      protocolo: Boolean(d.protocolo?.bloques?.length || d.compatibilidad),
      precauciones: Boolean(d.contraindicaciones || d.efectos || d.notas),
      docs: true,
      videos: true,
    };
    return [
      { id: "info", label: "Información" },
      { id: "sirve", label: "Para qué sirve" },
      { id: "reconst", label: "Reconstitución" },
      { id: "protocolo", label: "Protocolo" },
      { id: "precauciones", label: "Precauciones" },
      { id: "docs", label: "Documentación" },
      { id: "videos", label: "Videos" },
    ].filter((t) => hay[t.id]);
  }, [p, d]);

  useEffect(() => {
    if (tabs.length && !tabs.some((t) => t.id === tab)) setTab(tabs[0].id);
  }, [tabs, tab]);

  const rec = d.reconstitucion;
  const conv = d.conversion;
  const videos = [p.video_url, ...(d.videos ?? [])].filter(Boolean);

  // Precio y ganancia por los frascos que se llevan, igual que en la ficha de un producto.
  const pct = comisionPct(p);
  const totalBase = Number(p.precio ?? 0) * cantidad;
  const ganancia = totalBase * pct / 100;
  const agotado = !(p.stock > 0);
  // Resumen de la pauta, en una línea, para cuando no está abierta a edición.
  const resumenPauta = [
    dosis !== "" ? `${dosis} ${unidadDosis} por aplicación` : null,
    pauta?.frecuencia || null,
    pauta?.via ? `vía ${String(pauta.via).toLowerCase()}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <div className="flex-1 bg-[#F7F9FB]">
      {/* El pie del panel queda fijo abajo en celular: el pb-44 evita que tape el final del texto */}
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-4 pb-44 sm:pb-10">
        <div className="flex items-center justify-between gap-3 mb-3">
          <button type="button" onClick={onBack} aria-label={`Volver a ${backLabel}`}
            className="flex items-center gap-3 text-[#1b3f7a] text-sm font-bold group min-w-0">
            <span className="w-10 h-10 shrink-0 rounded-full border border-[#D0E4EC] bg-white flex items-center justify-center transition-all group-hover:border-[#2BB9B8] group-hover:shadow-[0_2px_8px_rgba(38,169,165,.18)]">
              <ArrowLeft size={18} strokeWidth={2.5} />
            </span>
            <span className="truncate">{backLabel}</span>
          </button>
        </div>

        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-6 lg:items-start">
          <div className="contents lg:flex lg:flex-col lg:gap-4">

            {/* Foto */}
            <div className="order-1 lg:order-none bg-white border border-[#D0E4EC] rounded-2xl p-3.5">
              <div className="h-[200px] sm:h-[300px] flex items-center justify-center overflow-hidden">
                {p.imagen_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={p.imagen_url} alt={p.nombre} className="max-h-full max-w-full object-contain" />
                  : <div className="text-[#B0C8D4] flex flex-col items-center gap-2"><FlaskConical size={64} /><span className="text-xs">Sin foto cargada</span></div>}
              </div>
            </div>

            {/* Información en pestañas */}
            <div className="order-3 lg:order-none bg-white border border-[#D0E4EC] rounded-2xl overflow-hidden min-w-0">
              <FilaDeslizable role="tablist" etiqueta="las solapas"
                claseExterna="border-b border-[#D0E4EC]" className="flex px-2">
                {tabs.map((t) => (
                  <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                    className={`whitespace-nowrap px-3 pt-3.5 pb-3 text-[13px] sm:text-sm font-bold border-b-[3px] transition-colors ${tab === t.id ? "text-[#1b3f7a] border-[#2BB9B8]" : "text-[#5B7A8C] border-transparent hover:text-[#1b3f7a]"}`}>
                    {t.label}
                  </button>
                ))}
              </FilaDeslizable>

              <div className="p-4 sm:p-5 flex flex-col gap-6">
                {tab === "info" && (
                  <>
                    {d.ficha?.length > 0 && <Seccion titulo="Ficha técnica"><Pares filas={d.ficha} /></Seccion>}
                    {d.descripcion?.length > 0 && (
                      <Seccion titulo="Descripción del producto">
                        <div className="flex flex-col gap-3">
                          {d.descripcion.map((b, i) => (
                            typeof b === "string"
                              ? <Parrafo key={i}>{b}</Parrafo>
                              : <div key={i} className="flex flex-col gap-2"><Parrafo>{b.intro}</Parrafo><Items items={b.items} /></div>
                          ))}
                        </div>
                      </Seccion>
                    )}
                    {p.componentes?.length > 1 && (
                      <Seccion titulo="Composición del vial">
                        <Tabla columnas={["Componente", "Cantidad"]} filas={p.componentes.map((c) => [c.nombre, c.cantidad])} />
                      </Seccion>
                    )}
                    {d.tecnicos?.length > 0 && <Seccion titulo="Datos técnicos"><Pares filas={d.tecnicos} /></Seccion>}
                    {d.revisar?.length > 0 && (
                      <Seccion titulo="Pendiente de confirmar con el proveedor">
                        <div className="flex flex-col gap-2">{d.revisar.map((t, i) => <Aviso key={i}>{t}</Aviso>)}</div>
                      </Seccion>
                    )}
                    {!d.ficha?.length && !d.descripcion?.length && <Vacio>Sin información cargada.</Vacio>}
                  </>
                )}

                {tab === "sirve" && (
                  <>
                    {d.beneficios?.length > 0 && <Seccion titulo={d.beneficios_titulo ?? "Beneficios clínicos"}><Items items={d.beneficios} /></Seccion>}
                    {d.mecanismo && (
                      <Seccion titulo="Mecanismo de acción">
                        <div className="flex flex-col gap-4">
                          {d.mecanismo.intro && <Parrafo>{d.mecanismo.intro}</Parrafo>}
                          {d.mecanismo.bloques?.map((b, i) => <BloqueTexto key={i} bloque={b} />)}
                        </div>
                      </Seccion>
                    )}
                  </>
                )}

                {tab === "reconst" && (
                  <>
                    {rec && (
                      <Seccion titulo="Protocolo de reconstitución">
                        <div className="flex flex-col gap-3">
                          {rec.subtitulo && <p className="text-sm font-bold text-[#1b3f7a]">{rec.subtitulo}</p>}
                          <Items items={rec.contenido} />
                          {rec.materiales?.length > 0 && <div className="flex flex-col gap-2"><Rotulo>Materiales</Rotulo><Items items={rec.materiales} /></div>}
                          {rec.texto && <Parrafo>{rec.texto}</Parrafo>}
                          {rec.pasos?.length > 0 && <div className="flex flex-col gap-2"><Rotulo>Paso a paso</Rotulo><Items items={rec.pasos} numerado /></div>}
                          {rec.concentracion && (
                            <div className="p-3 rounded-xl bg-[#F4FAFB] border border-[#C2DFE8]">
                              <Rotulo>Concentración final</Rotulo>
                              <p className="text-sm font-extrabold tabular-nums text-[#1b3f7a] mt-0.5">{rec.concentracion}</p>
                            </div>
                          )}
                          {rec.tabla && <div className="flex flex-col gap-2"><Rotulo>{rec.tabla.titulo}</Rotulo><Tabla columnas={rec.tabla.columnas} filas={rec.tabla.filas} /></div>}
                          {rec.conservacion && <Parrafo>{rec.conservacion}</Parrafo>}
                          {rec.vida_util && <Parrafo>{rec.vida_util}</Parrafo>}
                        </div>
                      </Seccion>
                    )}
                    {conv && (
                      <Seccion titulo={conv.titulo ?? "Conversión en jeringa de insulina"}>
                        <div className="flex flex-col gap-3">
                          {conv.nota && <Parrafo>{conv.nota}</Parrafo>}
                          {conv.equivalencia && (
                            <div className="p-3 rounded-xl bg-[#F4FAFB] border border-[#C2DFE8]">
                              <p className="text-sm font-extrabold text-[#1b3f7a]">{conv.equivalencia}</p>
                            </div>
                          )}
                          <Tabla columnas={conv.columnas} filas={conv.filas} />
                        </div>
                      </Seccion>
                    )}
                  </>
                )}

                {tab === "protocolo" && (
                  <>
                    {d.protocolo?.bloques?.length > 0 && (
                      <Seccion titulo={d.protocolo.titulo ?? "Protocolo de administración"}>
                        <div className="flex flex-col gap-4">
                          {d.protocolo.bloques.map((b, i) => <BloqueTexto key={i} bloque={b} />)}
                          {d.protocolo.nota && <p className="text-xs text-[#5B7A8C] leading-relaxed italic">{d.protocolo.nota}</p>}
                        </div>
                      </Seccion>
                    )}
                    {d.compatibilidad && (
                      <Seccion titulo="Compatibilidad en protocolos">
                        <div className="flex flex-col gap-2">
                          {d.compatibilidad.intro && <Parrafo>{d.compatibilidad.intro}</Parrafo>}
                          <Items items={d.compatibilidad.items} />
                        </div>
                      </Seccion>
                    )}
                  </>
                )}

                {tab === "precauciones" && (
                  <>
                    {d.contraindicaciones && (
                      <Seccion titulo={d.contraindicaciones.titulo ?? "Contraindicaciones"}>
                        <div className="flex flex-col gap-2">
                          {d.contraindicaciones.intro && <Parrafo>{d.contraindicaciones.intro}</Parrafo>}
                          <Items items={d.contraindicaciones.items} />
                          {d.contraindicaciones.cierre && <Parrafo>{d.contraindicaciones.cierre}</Parrafo>}
                        </div>
                      </Seccion>
                    )}
                    {d.efectos && (
                      <Seccion titulo="Efectos secundarios potenciales">
                        <div className="flex flex-col gap-2">
                          {d.efectos.intro && <Parrafo>{d.efectos.intro}</Parrafo>}
                          <Items items={d.efectos.items} />
                          {d.efectos.cierre && <Parrafo>{d.efectos.cierre}</Parrafo>}
                        </div>
                      </Seccion>
                    )}
                    {d.notas && (
                      <Seccion titulo={d.notas.titulo ?? "Notas clínicas"}>
                        <div className="flex flex-col gap-2">
                          {d.notas.intro && <Parrafo>{d.notas.intro}</Parrafo>}
                          <Items items={d.notas.items} />
                        </div>
                      </Seccion>
                    )}
                  </>
                )}

                {tab === "docs" && (
                  p.documentos?.length
                    ? (
                      <ul className="flex flex-col gap-2">
                        {p.documentos.map((doc, i) => (
                          <li key={i}>
                            <a href={doc.url} target="_blank" rel="noopener noreferrer"
                              className="flex items-center gap-3 p-3 rounded-xl border border-[#D0E4EC] hover:border-[#2BB9B8] transition-colors">
                              <FileText size={18} className="text-[#1F8383] shrink-0" />
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-[#0D2133] truncate">{doc.titulo}</span>
                                <span className="block text-[11px] text-[#8AAAB8]">Cargado {fecha(doc.subido)} · Actualizado {fecha(doc.actualizado)}</span>
                              </span>
                              <Download size={15} className="text-[#8AAAB8] shrink-0" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    )
                    : (
                      <div className="flex flex-col items-center text-center gap-2 py-6">
                        <FileText size={32} className="text-[#B5E7E6]" />
                        <Vacio>Acá van la ficha técnica, el certificado de análisis y lo que mande el proveedor, con su fecha de carga y de última actualización. Todavía no hay nada cargado.</Vacio>
                      </div>
                    )
                )}

                {tab === "videos" && (
                  videos.length
                    ? (
                      <div className="flex flex-col gap-4">
                        {videos.map((v, i) => (
                          <div key={i} className="aspect-video rounded-xl overflow-hidden bg-black">
                            <iframe src={v} title={`Video ${i + 1} de ${p.nombre}`} className="w-full h-full" allowFullScreen />
                          </div>
                        ))}
                      </div>
                    )
                    : (
                      <div className="flex flex-col items-center text-center gap-2 py-6">
                        <PlayCircle size={32} className="text-[#B5E7E6]" />
                        <Vacio>Acá van los videos de reconstitución y de aplicación de este péptido. Todavía no hay ninguno cargado.</Vacio>
                      </div>
                    )
                )}
              </div>
            </div>

            <p className="order-4 lg:order-none text-[11px] text-[#8AAAB8] leading-relaxed">
              Información de apoyo para el profesional, tomada de la ficha técnica del fabricante.
              La indicación, la dosis y el seguimiento son siempre decisión clínica de quien lo recomienda.
            </p>
          </div>

          {/* ── Panel de aplicación ───────────────────────────────────────── */}
          <aside className="order-2 lg:order-none bg-white border border-[#D0E4EC] rounded-2xl shadow-[0_4px_12px_rgba(13,33,51,.06)] lg:sticky lg:top-3 min-w-0">
            <div className="px-4 sm:px-5 pt-4 pb-3">
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                <span className="bg-[#1b3f7a] text-white text-xs font-black px-2 py-1 rounded">PÉPTIDO</span>
                {yaEnProtocolo && <span className="bg-emerald-50 text-emerald-600 text-xs font-black px-2 py-1 rounded">✓ En protocolo</span>}
                <span className={`text-xs font-black px-2 py-1 rounded ${agotado ? "bg-red-50 text-red-500" : p.stock <= 5 ? "bg-amber-50 text-amber-600" : "bg-[#EAF8F8] text-[#1F8383]"}`}>
                  {agotado ? "Agotado" : `${p.stock} en existencia`}
                </span>
              </div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#5B7A8C]">
                {d.familia_nombre ? `${d.familia_nombre} · ${d.familia_lema}` : (p.marca || "Péptido")}
              </p>
              <h1 className="text-[17px] sm:text-[19px] font-bold text-[#1b3f7a] leading-snug mt-1">{p.nombre}</h1>
              {p.subtitulo && <p className="text-[13px] text-[#5B7A8C] mt-1.5 leading-relaxed">{p.subtitulo}</p>}

              {/* Precio y ganancia: con varios frascos la ganancia va sumando */}
              <div className="flex items-center gap-2.5 mt-3">
                <div className="flex-1 min-w-0 flex flex-col justify-center">
                  <span className="text-[28px] sm:text-3xl font-black text-[#1b3f7a] tabular-nums leading-none">{dinero(p.precio) || "—"}</span>
                  {cantidad > 1 && (
                    <span className="text-[12px] text-[#5B7A8C] tabular-nums mt-1">
                      {cantidad} frascos: <span className="font-bold text-[#1b3f7a]">{dinero(totalBase)}</span>
                    </span>
                  )}
                </div>
                {pct > 0 && (
                  <div className="inline-flex items-baseline gap-1.5 bg-[#E8F6F6] rounded-full px-3 py-1.5 whitespace-nowrap" title={`${pct}% de comisión sobre lo que paga el paciente`}>
                    <small className="text-xs font-bold text-[#1F8383]">Tu ganancia {pct}%</small>
                    <b className="text-[15px] font-black text-[#1F8383] tabular-nums">{dinero(ganancia)}</b>
                  </div>
                )}
              </div>

              {/* Pauta de aplicación — es el módulo propio de esta ficha, el equivalente a las
                  "Indicaciones de toma" de un suplemento: la del fabricante viene aplicada y casi
                  nunca hay que moverla, así que se muestra resuelta y los campos se abren aparte. */}
              <div className="mt-3.5 border border-[#9ED9D7] rounded-2xl px-3 pt-3 pb-3 bg-gradient-to-b from-[#F7FCFC] to-white">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="flex items-center gap-2 text-[14px] sm:text-[15px] font-black text-[#1b3f7a] whitespace-nowrap">
                    Pauta de aplicación
                    {calc
                      ? <span className="text-xs font-bold text-emerald-600">✓ lista</span>
                      : <span className="text-[10px] font-extrabold bg-[#2BB9B8] text-white px-1.5 py-0.5 rounded tracking-wider">REQUERIDO</span>}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {pauta && tocado && (
                      <button type="button" onClick={usarDelFabricante}
                        className="text-xs font-bold text-[#1F8383] underline underline-offset-2 whitespace-nowrap">
                        Usar la del fabricante
                      </button>
                    )}
                    {ajustando && pauta && (
                      <button type="button" onClick={() => setAjustando(false)}
                        className="text-xs font-bold text-[#1b3f7a] underline underline-offset-2 whitespace-nowrap">
                        Listo
                      </button>
                    )}
                  </div>
                </div>

                {pauta ? (
                  <p className="mt-2 px-0.5 text-[12px] text-[#1F8383] leading-snug">
                    El fabricante indica <b>{pauta.rango}</b> · {pauta.frecuencia} · {pauta.duracion}. Vía {pauta.via.toLowerCase()}.
                  </p>
                ) : (
                  <p className="mt-2 px-0.5 text-[12px] italic text-[#F0A23B] leading-snug">
                    La ficha de este péptido no trae protocolo de aplicación. La dosis y el agua las define el profesional.
                  </p>
                )}

                <div className="mt-3 flex flex-col gap-3">
                  {/* Resuelta: una línea con lo que se va a prescribir. Es lo que ve el profesional
                      cuando la pauta del fabricante le sirve tal cual, que es casi siempre. */}
                  {!ajustando && (
                    <div className="flex items-start justify-between gap-2 rounded-xl bg-white border border-[#C2DFE8] px-3 py-2.5">
                      <div className="min-w-0">
                        <Rotulo>Prescripción</Rotulo>
                        <p className="text-sm font-bold text-[#0D2133] leading-snug mt-0.5">{resumenPauta || "Sin definir"}</p>
                        <p className="text-[11px] text-[#5B7A8C] mt-0.5 tabular-nums">
                          Reconstituido con {agua || "—"} mL · jeringa de {jer.etiqueta}
                        </p>
                      </div>
                      <button type="button" onClick={() => setAjustando(true)}
                        className="shrink-0 inline-flex items-center gap-1 text-xs font-bold text-[#1F8383] underline underline-offset-2">
                        <SlidersHorizontal size={12} /> Ajustar
                      </button>
                    </div>
                  )}

                  {ajustando && <>
                  <div className="flex items-end gap-2 flex-wrap">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">Dosis por aplicación</label>
                      <div className="flex items-center gap-2">
                        <input inputMode="decimal" value={dosis} onChange={(e) => setDosis(e.target.value)} className={inputCls} aria-label="Dosis por aplicación" />
                        <div className="flex rounded-lg border border-[#D0E4EC] overflow-hidden">
                          {["mcg", "mg"].map((u) => (
                            <button key={u} type="button" onClick={() => setUnidadDosis(u)}
                              className={`px-2.5 py-2 text-xs font-semibold ${unidadDosis === u ? "bg-[#1b3f7a] text-white" : "bg-white text-[#1b3f7a] hover:bg-[#F4FAFB]"}`}>{u}</button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">Agua bacteriostática</label>
                      <div className="flex items-center gap-1.5">
                        <input inputMode="decimal" value={agua} onChange={(e) => setAgua(e.target.value)} className={inputCls} aria-label="Mililitros de agua" />
                        <span className="text-xs text-[#5B7A8C]">mL</span>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#8AAAB8] leading-relaxed">
                    {d.agua_ml
                      ? <>El agua sale del protocolo de reconstitución de la ficha: <b className="text-[#1F8383]">{d.agua_ml} mL</b> para este frasco de {formatear(Number(p.mg_por_vial))} mg. Cambiarla no cambia cuánto péptido recibe el paciente, solo qué tan diluida queda la solución.</>
                      : <>La ficha no indica con cuánta agua reconstituir este frasco de {formatear(Number(p.mg_por_vial))} mg: la defines tú. Más agua da una solución más diluida y más volumen para la misma dosis, más fácil de medir.</>}
                  </p>

                  <div className="flex gap-1.5 flex-wrap">
                    {JERINGAS.map((j) => (
                      <button key={j.id} type="button" onClick={() => setJeringa(j.id)}
                        className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition-colors ${jeringa === j.id ? "bg-[#1b3f7a] border-[#1b3f7a] text-white" : "bg-white border-[#D0E4EC] text-[#1b3f7a] hover:border-[#2BB9B8]"}`}>
                        {j.etiqueta}
                      </button>
                    ))}
                  </div>

                  </>}

                  {/* Resultado — se ve siempre, se esté ajustando la pauta o no: es el dato que
                      el profesional copia a la indicación del paciente. */}
                  <div className="bg-[#0D2133] rounded-xl px-3.5 py-3">
                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#7EAEC0]">Carga en la jeringa</p>
                    {calc ? (
                      <>
                        <p className="text-[26px] font-black text-white tabular-nums leading-none mt-1">
                          {formatear(calc.unidades)} <span className="text-sm font-bold text-[#7EAEC0]">unidades</span>
                        </p>
                        <p className="text-xs text-[#7EAEC0] tabular-nums mt-0.5">
                          {formatear(calc.volumenMl, 3)} mL · {formatear(calc.concentracionMgMl)} mg/mL · {calc.dosisPorFrasco} dosis por frasco
                        </p>
                        <div className="mt-2.5 bg-white rounded-lg p-2">
                          <JeringaInsulina unidades={calc.unidades} capacidad={jer.unidades} llenado={calc.llenado} />
                        </div>
                        {!calc.cabe && (
                          <p className="mt-2 flex items-start gap-1.5 text-[11px] text-[#F0A23B] leading-snug">
                            <AlertTriangle size={13} className="shrink-0 mt-px" />
                            No cabe en una jeringa de {jer.etiqueta}: hay que repartir la dosis, usar menos agua o una jeringa más grande.
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-[#7EAEC0] mt-1.5">Completa la dosis y el agua para ver cuántas unidades cargar.</p>
                    )}
                  </div>
                </div>
              </div>

              {avisoCarrito && (
                <p className={`mt-2 text-[11px] leading-relaxed ${avisoCarrito.tipo === "ok" ? "text-[#1F8383]" : "text-[#F0A23B]"}`}>
                  {avisoCarrito.texto}
                </p>
              )}

              <p className="mt-3 text-[11px] text-[#8AAAB8] leading-relaxed">
                Es solo aritmética con jeringa de insulina U-100 (100 unidades = 1 mL). La dosis, la frecuencia y la
                indicación son decisión del profesional.
              </p>
            </div>

            {/* Pie: cuántos frascos y el botón, igual que en la ficha de un producto. En celular
                queda fijo abajo. Lleva el péptido al armador con la pauta que quedó arriba; el
                protocolo que lo incluya se cobra con un borrador de Shopify, no con el link de siempre. */}
            <div className="fixed inset-x-0 bottom-0 z-20 bg-white rounded-t-2xl shadow-[0_-6px_20px_rgba(13,33,51,.14)] px-3.5 pt-2.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]
              sm:static sm:z-auto sm:shadow-none sm:rounded-t-none sm:rounded-b-2xl sm:border-t sm:border-[#D0E4EC] sm:px-5 sm:pt-3 sm:pb-3">
              {agotado ? (
                <div className="w-full bg-[#F7F9FB] text-[#B0C8D4] text-sm font-semibold py-3 rounded-xl text-center border border-[#D0E4EC]">
                  Agotado
                </div>
              ) : (
                <>
                  <p className="text-[13px] text-[#5B7A8C] leading-tight">
                    {cantidad} {cantidad === 1 ? "frasco" : "frascos"}
                    {calc && <> · rinde <b className="text-[#1F8383]">{calc.dosisPorFrasco * cantidad} aplicaciones</b></>}
                    {p.stock <= 5 && <span className="ml-1.5 text-[10px] font-extrabold uppercase tracking-widest text-[#1F8383]">máx. {p.stock}</span>}
                  </p>
                  <div className="flex gap-2.5 items-stretch mt-2">
                    <div className="flex items-center border border-[#D0E4EC] rounded-xl h-12 shrink-0">
                      <button type="button" aria-label="Menos" onClick={() => setCantidad((q) => Math.max(1, q - 1))}
                        className="w-10 h-full text-xl text-[#1b3f7a]">−</button>
                      <span className="w-8 text-center text-base font-black text-[#1b3f7a] tabular-nums select-none">{cantidad}</span>
                      <button type="button" aria-label="Más" onClick={() => setCantidad((q) => Math.min(q + 1, p.stock))}
                        className="w-10 h-full text-xl text-[#1b3f7a]">+</button>
                    </div>
                    {yaEnProtocolo && !hayCambios ? (
                      <button type="button" onClick={() => onVerProtocolo?.()} disabled={!onVerProtocolo}
                        className="flex-1 h-12 rounded-xl text-[15px] sm:text-base font-black bg-green-600 text-white transition-all active:scale-[0.98] disabled:opacity-90">
                        ✓ En protocolo{onVerProtocolo ? " · ver" : ""}
                      </button>
                    ) : (
                      <button type="button" onClick={agregarAlProtocolo} disabled={!calc}
                        className={`flex-1 h-12 rounded-xl text-[15px] sm:text-base font-black transition-all active:scale-[0.98] ${
                          !calc ? "bg-orange-100 text-orange-700 cursor-not-allowed"
                          : yaEnProtocolo ? "bg-[#2BB9B8] text-[#0D2133] hover:bg-[#26A3A2]"
                          : "bg-[#1b3f7a] text-white hover:bg-[#162d60]"}`}>
                        {!calc ? "Falta la pauta"
                          : yaEnProtocolo ? "✓ Actualizar en protocolo"
                          : `Agregar al protocolo${cantidad > 1 ? ` (×${cantidad})` : ""}`}
                      </button>
                    )}
                  </div>
                </>
              )}
              <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-[#8AAAB8]">
                <span>{p.sku ? `SKU ${p.sku}` : ""}</span>
                {yaEnProtocolo && onQuitar ? (
                  <button type="button" onClick={() => onQuitar(cartItem.variant_id)}
                    className="underline text-[#5B7A8C] hover:text-red-500">Quitar del protocolo</button>
                ) : (
                  <Link href={`/peptidos/calculadora?p=${p.slug}`}
                    className="inline-flex items-center gap-1 underline text-[#5B7A8C] hover:text-[#1F8383]">
                    <Calculator size={12} /> Calculadora completa
                  </Link>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
