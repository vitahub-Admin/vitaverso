// POST /api/tienda/vita/chat — Vita en la tienda vitahub.mx (ver src/lib/vitaTienda.js).
//
// Es el único endpoint de IA SIN sesión: lo llama el navegador de cualquier visitante de la
// tienda. Por eso lleva tres frenos, en este orden:
//   1. CORS: solo responde al navegador si la página es de vitahub.mx. No es seguridad de
//      verdad (fuera del navegador el Origin se escribe a mano), es higiene.
//   2. Límite por visitante y por día, contado en Supabase, no en memoria: en serverless cada
//      instancia tiene su propia memoria y el freno casi no frenaría.
//   3. Tope global por día: el corta-circuito de gasto. Si se pasa, Vita deja de usar IA hasta
//      mañana y la tienda sigue andando con las respuestas del catálogo.
//
// Interruptor de apagado inmediato: VITA_TIENDA_APAGADO=1.
//
// Body: { pregunta, historial?: [{rol:"gente"|"vita", texto}], producto?: {titulo, marca} }
// Responde: { ok, respuesta, acciones: string[], productos: [tarjeta] }  (tarjeta = forma de PRODS en assets/vita.js)
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { responderVitaTienda, MAX_PREGUNTA } from "@/lib/vitaTienda";

export const maxDuration = 60;

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

// Preguntas por visitante y por día. Generoso para una visita de verdad, corto para un script.
const LIMITE_VISITANTE = Number(process.env.VITA_TIENDA_LIMITE_IP || 15);
// Consultas de IA de toda la tienda por día. Medido el 29-dic-2026 sobre las pruebas de este
// mismo agente: US$0.0034 cada una, así que 1500 son unos 5 dólares por día. El tope no está
// para ahorrar, está para que un día raro (un bot, algo viral) no se desmadre solo; se subió
// de 600 a 1500 al abrir Vita a todos los visitantes, no sólo a los especialistas. Si se
// queda corto, se cambia la variable en Vercel sin tocar código: cuando se alcanza, Vita no
// se rompe, se queda con las respuestas del catálogo hasta el día siguiente.
const LIMITE_GLOBAL = Number(process.env.VITA_TIENDA_LIMITE_DIA || 1500);

const ORIGENES = [
  "https://vitahub.mx",
  "https://www.vitahub.mx",
  "https://7798ab-86.myshopify.com",
];

function cors(origin) {
  const permitido = ORIGENES.includes(origin) ? origin : ORIGENES[0];
  return {
    "Access-Control-Allow-Origin": permitido,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

export async function OPTIONS(req) {
  return new NextResponse(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

const hoyMx = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });

// Respaldo en memoria para cuando Supabase no contesta o la tabla todavía no existe: no es
// exacto (cada instancia tiene el suyo) pero es mejor que quedarse sin freno.
const respaldo = new Map(); // "dia|clave" → n
function contarEnMemoria(clave, dia) {
  const k = `${dia}|${clave}`;
  const n = (respaldo.get(k) ?? 0) + 1;
  if (respaldo.size > 20000) respaldo.clear();
  respaldo.set(k, n);
  return n;
}

/** Suma 1 a un contador del día y devuelve el total. Nunca lanza. */
async function contar(clave, dia) {
  const { data, error } = await supabase.rpc("vita_tienda_contar", { p_clave: clave, p_dia: dia });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      console.warn("[vitaTienda] falta correr supabase/migrations/vita_tienda_uso.sql: el freno va en memoria");
    } else {
      console.warn("[vitaTienda] contador:", error.message);
    }
    return contarEnMemoria(clave, dia);
  }
  return Number(data ?? 0);
}

/** La IP del visitante según el proxy de Vercel. */
function ipDe(req) {
  const h = req.headers.get("x-forwarded-for") || "";
  return h.split(",")[0].trim() || req.headers.get("x-real-ip") || "sin-ip";
}

export async function POST(req) {
  const cabeceras = cors(req.headers.get("origin"));
  const responder = (cuerpo, status = 200) => NextResponse.json(cuerpo, { status, headers: cabeceras });

  if (process.env.VITA_TIENDA_APAGADO === "1") {
    return responder({ ok: false, error: "apagado" }, 503);
  }

  // Si la petición trae Origin y no es de la tienda, el navegador iba a tirar la respuesta
  // igual: mejor no gastar IA en ella. (Sin Origin se deja pasar: así llegan las pruebas con
  // curl y algunos navegadores viejos; para eso están los frenos de abajo.)
  const origen = req.headers.get("origin");
  if (origen && !ORIGENES.includes(origen)) {
    return responder({ ok: false, error: "origen" }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const pregunta = String(body?.pregunta ?? "").trim().slice(0, MAX_PREGUNTA);
  if (!pregunta) return responder({ ok: false, error: "Escribe algo" }, 400);

  const dia = hoyMx();

  // El tope global primero: si la tienda ya gastó lo del día, no se cuenta nada más
  const global = await contar("global", dia);
  if (global > LIMITE_GLOBAL) {
    console.warn(`[vitaTienda] tope del día alcanzado (${global}/${LIMITE_GLOBAL})`);
    return responder({ ok: false, error: "tope" }, 429);
  }

  const mias = await contar(`ip:${ipDe(req)}`, dia);
  if (mias > LIMITE_VISITANTE) {
    return responder({ ok: false, error: "limite" }, 429);
  }

  const historial = Array.isArray(body?.historial) ? body.historial.slice(-10) : [];
  const producto =
    body?.producto && typeof body.producto === "object"
      ? { titulo: body.producto.titulo, marca: body.producto.marca }
      : null;

  const r = await responderVitaTienda({ pregunta, historial, producto });
  return responder({ ok: true, ...r });
}
