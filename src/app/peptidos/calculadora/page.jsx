"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import PageHeader from "../../components/PageHeader";
import { usePeptidosAcceso } from "../../components/usePeptidosAcceso";
import { JERINGAS, calcularReconstitucion, formatear } from "@/lib/peptidosCalc";
import JeringaInsulina from "../../components/JeringaInsulina";

const FRASCOS_MG = [2, 5, 10, 15, 20];
const AGUA_ML = [1, 2, 3, 5];
const DOSIS_MCG = [100, 250, 500, 1000];

function Chip({ activo, onClick, children }) {
  return (
    <button type="button" onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${activo ? "bg-[#1b3f7a] border-[#1b3f7a] text-white" : "bg-white border-[#D0E4EC] text-[#1b3f7a] hover:border-[#2BB9B8]"}`}>
      {children}
    </button>
  );
}

function Campo({ etiqueta, ayuda, children }) {
  return (
    <div className="flex flex-col gap-2">
      <label className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">{etiqueta}</label>
      {children}
      {ayuda && <p className="text-[11px] text-[#8AAAB8]">{ayuda}</p>}
    </div>
  );
}

const inputCls = "w-28 bg-[#F7F9FB] border border-[#D0E4EC] rounded-lg px-3 py-2 text-sm text-[#1b3f7a] tabular-nums focus:outline-none focus:border-[#2BB9B8] focus:bg-white";

export default function CalculadoraPeptidosPage() {
  const router = useRouter();
  const { cargando, acceso } = usePeptidosAcceso("/peptidos/calculadora");
  const [lista, setLista] = useState([]);
  const [peptido, setPeptido] = useState("");
  const [mg, setMg] = useState("5");
  const [agua, setAgua] = useState("2");
  const [dosis, setDosis] = useState("250");
  const [unidadDosis, setUnidadDosis] = useState("mcg");
  const [jeringa, setJeringa] = useState("1");
  // Lo que el fabricante indica para el péptido elegido: agua y dosis común.
  // null = no se eligió péptido; { agua: null } = la ficha no indica reconstitución.
  const [ficha, setFicha] = useState(null);

  // Vive en `datos`, que la lista no trae: se pide la ficha al elegir el péptido.
  const traerFicha = (slug) => {
    setFicha(null);
    fetch(`/api/pro/peptidos/${slug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const dd = d?.peptido?.datos;
        if (!dd) return;
        setFicha({ agua: dd.agua_ml ?? null, pauta: dd.pauta ?? null, nombre: d.peptido.nombre });
        if (dd.agua_ml) setAgua(String(dd.agua_ml));
        if (dd.pauta?.dosis != null) { setDosis(String(dd.pauta.dosis)); setUnidadDosis(dd.pauta.unidad || "mg"); }
      })
      .catch(() => {});
  };

  useEffect(() => { if (!cargando && !acceso) router.replace("/home"); }, [cargando, acceso, router]);
  useEffect(() => {
    if (!acceso) return;
    fetch("/api/pro/peptidos").then((r) => r.json()).then((d) => {
      const l = d.peptidos ?? [];
      setLista(l);
      const pedido = new URLSearchParams(window.location.search).get("p");
      const p = l.find((x) => x.slug === pedido);
      if (p) { setPeptido(p.slug); if (p.mg_por_vial) setMg(String(Number(p.mg_por_vial))); traerFicha(p.slug); }
    }).catch(() => {});
    // traerFicha solo usa setters, estables entre renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acceso]);

  const elegirPeptido = (slug) => {
    setPeptido(slug);
    const p = lista.find((x) => x.slug === slug);
    if (p?.mg_por_vial) setMg(String(Number(p.mg_por_vial)));
    if (slug) traerFicha(slug); else setFicha(null);
  };
  const cambiarUnidad = (u) => {
    if (u === unidadDosis) return;
    const n = Number(String(dosis).replace(",", "."));
    if (Number.isFinite(n) && n > 0) setDosis(String(u === "mg" ? +(n / 1000).toFixed(4) : +(n * 1000).toFixed(2)));
    setUnidadDosis(u);
  };

  const r = useMemo(() => calcularReconstitucion({ mgFrasco: mg, mlAgua: agua, dosis, unidadDosis, jeringa }), [mg, agua, dosis, unidadDosis, jeringa]);
  const jer = JERINGAS.find((j) => j.id === jeringa);

  if (cargando || !acceso) return null;

  return (
    <div className="flex-1 overflow-y-auto bg-[#F7F9FB]">
      <PageHeader title="Calculadora de reconstitución" subtitle="Cuántas unidades cargar en la jeringa según el frasco, el agua y la dosis" />

      <div className="max-w-[960px] mx-auto px-6 py-6 grid gap-5 lg:grid-cols-[1fr_1fr]">
        {/* Datos */}
        <div className="bg-white border border-[#D0E4EC] rounded-2xl p-5 flex flex-col gap-5">
          {lista.length > 0 && (
            <Campo etiqueta="Péptido (opcional)" ayuda="Al elegirlo se precargan el frasco, el agua y la dosis que indica su ficha técnica.">
              <select value={peptido} onChange={(e) => elegirPeptido(e.target.value)}
                className="bg-[#F7F9FB] border border-[#D0E4EC] rounded-lg px-3 py-2 text-sm text-[#1b3f7a] focus:outline-none focus:border-[#2BB9B8]">
                <option value="">Otro / manual</option>
                {lista.map((p) => <option key={p.slug} value={p.slug}>{p.nombre}</option>)}
              </select>
            </Campo>
          )}

          <Campo etiqueta="Contenido del frasco">
            <div className="flex flex-wrap items-center gap-1.5">
              {FRASCOS_MG.map((v) => <Chip key={v} activo={Number(mg) === v} onClick={() => setMg(String(v))}>{v} mg</Chip>)}
              <span className="flex items-center gap-1.5 ml-1">
                <input inputMode="decimal" value={mg} onChange={(e) => setMg(e.target.value)} className={inputCls} aria-label="Miligramos del frasco" />
                <span className="text-xs text-[#5B7A8C]">mg</span>
              </span>
            </div>
          </Campo>

          <Campo etiqueta="Agua bacteriostática a agregar">
            <div className="flex flex-wrap items-center gap-1.5">
              {AGUA_ML.map((v) => <Chip key={v} activo={Number(agua) === v} onClick={() => setAgua(String(v))}>{v} mL</Chip>)}
              <span className="flex items-center gap-1.5 ml-1">
                <input inputMode="decimal" value={agua} onChange={(e) => setAgua(e.target.value)} className={inputCls} aria-label="Mililitros de agua" />
                <span className="text-xs text-[#5B7A8C]">mL</span>
              </span>
            </div>
            {/* De dónde sale el número: es la pregunta que se hace cualquiera al llegar acá. */}
            {ficha?.agua ? (
              <p className="text-[11px] text-[#1F8383] leading-relaxed">
                La ficha de {ficha.nombre} indica <b>{ficha.agua} mL</b> para este frasco.
                {Number(agua) !== ficha.agua && (
                  <> Estás usando otro valor:{" "}
                    <button type="button" onClick={() => setAgua(String(ficha.agua))} className="underline underline-offset-2 font-semibold">volver a {ficha.agua} mL</button>.
                  </>
                )}
              </p>
            ) : ficha ? (
              <p className="text-[11px] text-[#F0A23B] leading-relaxed">
                La ficha de {ficha.nombre} no trae protocolo de reconstitución, así que el agua la elegís vos.
              </p>
            ) : (
              <p className="text-[11px] text-[#8AAAB8] leading-relaxed">
                Elegí un péptido arriba y se carga el agua que indica su ficha técnica.
              </p>
            )}
            <p className="text-[11px] text-[#8AAAB8] leading-relaxed">
              No cambia cuánto péptido recibe el paciente: con más agua la solución queda más diluida y hay que cargar más
              volumen para la misma dosis, que es más fácil de medir con precisión.
            </p>
          </Campo>

          <Campo etiqueta="Dosis que se quiere aplicar">
            <div className="flex flex-wrap items-center gap-1.5">
              {DOSIS_MCG.map((v) => (
                <Chip key={v} activo={unidadDosis === "mcg" && Number(dosis) === v} onClick={() => { setUnidadDosis("mcg"); setDosis(String(v)); }}>{v} mcg</Chip>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input inputMode="decimal" value={dosis} onChange={(e) => setDosis(e.target.value)} className={inputCls} aria-label="Dosis" />
              <div className="flex rounded-lg border border-[#D0E4EC] overflow-hidden">
                {["mcg", "mg"].map((u) => (
                  <button key={u} type="button" onClick={() => cambiarUnidad(u)}
                    className={`px-3 py-2 text-xs font-semibold ${unidadDosis === u ? "bg-[#1b3f7a] text-white" : "bg-white text-[#1b3f7a] hover:bg-[#F4FAFB]"}`}>{u}</button>
                ))}
              </div>
            </div>
            {ficha?.pauta && (
              <p className="text-[11px] text-[#1F8383] leading-relaxed">
                La ficha indica <b>{ficha.pauta.rango}</b> · {ficha.pauta.frecuencia}.
              </p>
            )}
            {ficha && !ficha.pauta && (
              <p className="text-[11px] text-[#F0A23B] leading-relaxed">
                La ficha de {ficha.nombre} no indica dosis común: la define el profesional.
              </p>
            )}
          </Campo>

          <Campo etiqueta="Jeringa">
            <div className="flex flex-wrap gap-1.5">
              {JERINGAS.map((j) => <Chip key={j.id} activo={jeringa === j.id} onClick={() => setJeringa(j.id)}>{j.etiqueta}</Chip>)}
            </div>
          </Campo>
        </div>

        {/* Resultado */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-4 self-start">
          <div className="bg-[#0D2133] rounded-2xl p-5 text-white">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#7EAEC0]">Carga en la jeringa</p>
            {r ? (
              <>
                <p className="mt-1 flex items-baseline gap-2">
                  <span className="text-4xl font-extrabold tabular-nums">{formatear(r.unidades)}</span>
                  <span className="text-base text-[#B5E7E6]">unidades</span>
                </p>
                <p className="text-sm text-[#7EAEC0] tabular-nums">{formatear(r.volumenMl, 3)} mL por dosis</p>
                <div className="mt-3 bg-white rounded-xl p-3">
                  <JeringaInsulina unidades={r.unidades} capacidad={jer.unidades} llenado={r.llenado} />
                </div>
                {!r.cabe && (
                  <p className="mt-3 flex items-start gap-2 text-xs text-[#F0A23B]">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    No cabe en una jeringa de {jer.etiqueta}. Prueba con menos agua o con una jeringa más grande.
                  </p>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm text-[#7EAEC0]">Completa el frasco, el agua y la dosis para ver el resultado.</p>
            )}
          </div>

          {r && (
            <div className="bg-white border border-[#D0E4EC] rounded-2xl divide-y divide-[#EEF3F7] text-sm">
              {[
                ["Concentración", `${formatear(r.concentracionMcgMl, 1)} mcg/mL (${formatear(r.concentracionMgMl, 2)} mg/mL)`],
                ["Volumen por dosis", `${formatear(r.volumenMl, 3)} mL`],
                ["Dosis por frasco", `${r.dosisPorFrasco}`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="text-[#5B7A8C]">{k}</span>
                  <span className="font-bold text-[#0D2133] tabular-nums text-right">{v}</span>
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-[#8AAAB8] leading-relaxed">
            Es solo aritmética con jeringa de insulina U-100 (100 unidades = 1 mL). La dosis, la frecuencia y la indicación son decisión del profesional.
            {" "}<Link href="/peptidos" className="underline hover:text-[#5B7A8C]">Ver péptidos</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
