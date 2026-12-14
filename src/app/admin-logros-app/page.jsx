"use client";

// Logros (insignias) de Mi Vitahub: la lista que ven los pacientes, cuántos ganó cada uno y
// los últimos otorgados. Los cambios llegan a la app sin publicar versión (en ≤5 min).
// No se borran logros: se desactivan, para no perder la historia de quien ya los ganó.
import { useEffect, useState } from "react";
import { Award, Plus } from "lucide-react";

const NOMBRE_MEDIDA = {
  racha: "Racha (días seguidos)",
  tomas: "Tomas marcadas",
  dias: "Días con alguna toma",
  perfectos: "Días completos",
  meses: "Meses siguiendo",
  recompras: "Recompras",
  terminados: "Suplementos terminados",
  adherencia: "Adherencia 30 días (%)",
};

const VACIO = { slug: "", nombre: "", detalle: "", icono: "Award", color: "#2BB9B8", medida: "racha", meta: 1, orden: 100, festejar: false };

const fecha = (iso) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });

function Campo({ label, children }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">{label}</span>
      {children}
    </label>
  );
}

const input = "border border-[#D0E4EC] rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-[#2BB9B8]";

export default function LogrosAppPage() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [nuevo, setNuevo] = useState(null);

  async function cargar() {
    try {
      const d = await fetch("/api/admin/logros-app").then((r) => r.json());
      if (!d.ok) throw new Error(d.error);
      setDatos(d);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => { cargar(); }, []);

  async function llamar(method, body) {
    const r = await fetch("/api/admin/logros-app", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((x) => x.json());
    if (!r.ok) setError(r.error ?? "Error");
    else setError(null);
    await cargar();
    return r.ok;
  }

  // Guarda un campo al salir del input, solo si cambió
  const guardar = (l, campo) => (e) => {
    const v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    if (String(v) === String(l[campo] ?? "")) return;
    llamar("PATCH", { slug: l.slug, [campo]: v });
  };

  const medidas = datos?.medidas ?? Object.keys(NOMBRE_MEDIDA);

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-gray-900">
      <div className="w-full border-b border-[#D0E4EC] bg-white px-6">
        <div className="max-w-[1100px] mx-auto py-6 flex items-center gap-3">
          <Award size={22} className="text-[#1b3f7a]" />
          <div className="flex-1">
            <h1 className="text-2xl font-extrabold text-[#1b3f7a] leading-none">Logros de la app de clientes</h1>
            <p className="text-sm text-[#5B7A8C] mt-1">
              Insignias de Mi Vitahub. Los cambios llegan a la app en unos minutos, sin publicar versión.
            </p>
          </div>
          <button
            onClick={() => setNuevo({ ...VACIO, orden: (datos?.logros?.at(-1)?.orden ?? 90) + 10 })}
            className="flex items-center gap-2 bg-[#1b3f7a] text-white text-sm font-bold rounded-xl px-4 py-2.5"
          >
            <Plus size={16} /> Nuevo logro
          </button>
        </div>
      </div>

      <div className="max-w-[1100px] mx-auto px-6 py-8 flex flex-col gap-6">
        {error ? <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">{error}</p> : null}

        {nuevo ? (
          <div className="bg-white border border-[#2BB9B8] rounded-2xl p-5 flex flex-col gap-4">
            <p className="text-sm font-extrabold text-[#1b3f7a]">Nuevo logro</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Campo label="Identificador"><input className={input} value={nuevo.slug} placeholder="racha60" onChange={(e) => setNuevo({ ...nuevo, slug: e.target.value })} /></Campo>
              <Campo label="Nombre"><input className={input} value={nuevo.nombre} placeholder="Dos meses" onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} /></Campo>
              <Campo label="Detalle"><input className={input} value={nuevo.detalle} placeholder="60 días seguidos" onChange={(e) => setNuevo({ ...nuevo, detalle: e.target.value })} /></Campo>
              <Campo label="Se gana con">
                <select className={input} value={nuevo.medida ?? ""} onChange={(e) => setNuevo({ ...nuevo, medida: e.target.value || null })}>
                  {medidas.map((m) => <option key={m} value={m}>{NOMBRE_MEDIDA[m] ?? m}</option>)}
                  <option value="">A mano (no se gana solo)</option>
                </select>
              </Campo>
              <Campo label="Meta"><input type="number" className={input} value={nuevo.meta} onChange={(e) => setNuevo({ ...nuevo, meta: e.target.value })} /></Campo>
              <Campo label="Ícono (nombre o URL https)"><input className={input} value={nuevo.icono} onChange={(e) => setNuevo({ ...nuevo, icono: e.target.value })} /></Campo>
              <Campo label="Color"><input type="color" className="h-9 w-full rounded-lg border border-[#D0E4EC]" value={nuevo.color} onChange={(e) => setNuevo({ ...nuevo, color: e.target.value })} /></Campo>
              <Campo label="Orden"><input type="number" className={input} value={nuevo.orden} onChange={(e) => setNuevo({ ...nuevo, orden: e.target.value })} /></Campo>
            </div>
            <label className="flex items-center gap-2 text-sm text-[#5B7A8C]">
              <input type="checkbox" checked={nuevo.festejar} onChange={(e) => setNuevo({ ...nuevo, festejar: e.target.checked })} />
              Festejo a pantalla completa la primera vez
            </label>
            <p className="text-xs text-[#8AAAB8]">
              Íconos de la app: Flame, Sparkles, CalendarCheck, CalendarRange, CalendarDays, CalendarHeart, PackageCheck, Package,
              ShoppingBag, Repeat, Target, Trophy, Award, Medal, Crown, Star, Heart, HeartPulse, Activity, Brain, Moon, Sun, Sunrise,
              Dumbbell, Leaf, Droplet, Pill, CheckCheck, CircleCheck, TrendingUp, Zap, Gem, Rocket, Shield, ThumbsUp, PartyPopper, Smile.
              Al crearlo, se otorga solo a quienes ya cumplen la meta la próxima vez que marquen una toma o abran sus logros.
            </p>
            <div className="flex gap-2">
              <button onClick={async () => { if (await llamar("POST", nuevo)) setNuevo(null); }} className="bg-[#2BB9B8] text-white text-sm font-bold rounded-xl px-4 py-2">Crear</button>
              <button onClick={() => setNuevo(null)} className="text-sm text-[#5B7A8C] px-4 py-2">Cancelar</button>
            </div>
          </div>
        ) : null}

        <div className="bg-white border border-[#D0E4EC] rounded-2xl overflow-x-auto">
          <div className="px-5 py-3 border-b border-[#EEF3F7] text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">
            {datos ? `${datos.logros.length} logros · ${datos.usuarios} usuarios de la app` : "Cargando..."}
          </div>
          {datos ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-widest text-[#8AAAB8]">
                  <th className="px-3 py-2">Logro</th>
                  <th className="px-3 py-2">Se gana con</th>
                  <th className="px-3 py-2 w-20">Meta</th>
                  <th className="px-3 py-2">Ícono</th>
                  <th className="px-3 py-2 w-16">Orden</th>
                  <th className="px-3 py-2">Festejo</th>
                  <th className="px-3 py-2">Activo</th>
                  <th className="px-3 py-2 text-right">Lo ganaron</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3F7]">
                {datos.logros.map((l) => (
                  <tr key={l.slug} className={l.activo ? "" : "opacity-50"}>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <input type="color" defaultValue={l.color} onBlur={guardar(l, "color")} className="w-6 h-6 rounded border-0 shrink-0" title="Color" />
                        <div className="flex flex-col">
                          <input defaultValue={l.nombre} onBlur={guardar(l, "nombre")} className="font-bold text-[#1b3f7a] border border-transparent hover:border-[#D0E4EC] focus:border-[#2BB9B8] rounded px-1 focus:outline-none" />
                          <input defaultValue={l.detalle ?? ""} onBlur={guardar(l, "detalle")} placeholder="Detalle" className="text-xs text-[#5B7A8C] border border-transparent hover:border-[#D0E4EC] focus:border-[#2BB9B8] rounded px-1 focus:outline-none" />
                        </div>
                      </div>
                      <p className="text-[10px] text-[#B0C8D4] mt-0.5 pl-8">{l.slug}</p>
                    </td>
                    <td className="px-3 py-2">
                      <select defaultValue={l.medida ?? ""} onChange={guardar(l, "medida")} className={input}>
                        {medidas.map((m) => <option key={m} value={m}>{NOMBRE_MEDIDA[m] ?? m}</option>)}
                        <option value="">A mano</option>
                      </select>
                    </td>
                    <td className="px-3 py-2"><input type="number" defaultValue={l.meta} onBlur={guardar(l, "meta")} className={`${input} w-20`} /></td>
                    <td className="px-3 py-2"><input defaultValue={l.icono} onBlur={guardar(l, "icono")} className={`${input} w-36`} /></td>
                    <td className="px-3 py-2"><input type="number" defaultValue={l.orden} onBlur={guardar(l, "orden")} className={`${input} w-16`} /></td>
                    <td className="px-3 py-2 text-center"><input type="checkbox" defaultChecked={l.festejar} onChange={guardar(l, "festejar")} /></td>
                    <td className="px-3 py-2 text-center"><input type="checkbox" defaultChecked={l.activo} onChange={guardar(l, "activo")} /></td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      <span className="font-bold text-[#1b3f7a]">{l.ganados}</span>
                      {datos.usuarios ? <span className="text-xs text-[#8AAAB8]"> · {Math.round((l.ganados / datos.usuarios) * 100)}%</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>

        <div className="bg-white border border-[#D0E4EC] rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[#EEF3F7] text-[10px] font-extrabold uppercase tracking-widest text-[#5B7A8C]">
            Últimos otorgados
          </div>
          {!datos?.recientes?.length ? (
            <p className="px-5 py-6 text-sm text-[#8AAAB8]">Todavía nadie ganó un logro desde el servidor.</p>
          ) : (
            <div className="divide-y divide-[#EEF3F7]">
              {datos.recientes.map((r, i) => (
                <div key={i} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="font-bold text-[#1b3f7a] w-48 truncate">{r.logro ?? r.logro_slug}</span>
                  <span className="flex-1 truncate text-[#5B7A8C]">{r.paciente || r.email}</span>
                  <span className="text-xs text-[#8AAAB8] tabular-nums">{fecha(r.earned_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
