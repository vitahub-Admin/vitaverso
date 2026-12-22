/**
 * La hoja "SHOPIFY N8N Afiliados data": la bitácora del alta de profesionales.
 *
 * Es la hoja que llenaba n8n y sobre la que trabaja el equipo (tiene las columnas AGENTE y
 * Comentario Lara, que son de ellos). Se sigue llenando desde acá para que nadie note el cambio.
 *
 * Dos momentos, igual que antes:
 *   1. `anotarIntento` cuando la persona manda el formulario, ANTES de que Shopify cree la cuenta.
 *      Queda el rastro del intento aunque después se rechace.
 *   2. `anotarIds` cuando el webhook de Shopify ya creó cliente y colección.
 *
 * Escribe solo sus columnas (A–N y U–Y en el intento, R–S en los IDs): las del equipo nunca se pisan.
 * Nada de lo que pase acá hace fallar un alta: la hoja es bitácora, no la fuente de verdad.
 * Esa es Supabase (`registro_afiliados` y `affiliates`).
 *
 * El service account (GOOGLE_CLIENT_EMAIL) necesita permiso de EDICIÓN sobre la hoja.
 */

import { google } from "googleapis";

const HOJA = "Hoja 1";
const idHoja = () => process.env.AFILIADOS_SHEET_ID;

/** "22/12/2026, 13:41:14" — el mismo formato que venía escribiendo n8n. */
export function horaMx(fecha = new Date()) {
  return fecha.toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
}

function hojas() {
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_CLIENT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n") || "",
    },
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return google.sheets({ version: "v4", auth });
}

/** El número de fila de ese correo, o null si todavía no está. La columna C son los correos. */
async function filaDe(sheets, email) {
  const r = await sheets.spreadsheets.values.get({
    spreadsheetId: idHoja(),
    range: `${HOJA}!C:C`,
  });
  const correos = r.data.values || [];
  const buscado = String(email || "").trim().toLowerCase();
  for (let i = 1; i < correos.length; i++) {
    if (String(correos[i]?.[0] || "").trim().toLowerCase() === buscado) return i + 1;
  }
  return { siguiente: correos.length + 1 };
}

/**
 * Anota (o actualiza) la fila del intento. `d` son los datos ya validados de validarDatos().
 * Devuelve { ok } o { ok: false, error } — nunca lanza.
 */
export async function anotarIntento(d) {
  try {
    if (!idHoja()) return { ok: false, error: "falta AFILIADOS_SHEET_ID" };
    const sheets = hojas();
    const donde = await filaDe(sheets, d.email);
    const fila = typeof donde === "number" ? donde : donde.siguiente;

    const profesion = d.profesion === "Otro" ? `Otro - ${d.otraProfesion}` : d.profesion;

    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: idHoja(),
      requestBody: {
        valueInputOption: "RAW",
        data: [
          {
            // A–N: nombre, apellido, email, telefono, profesion, telegram, red social,
            //      acepta TYC, Cedula profesional, cant pacioentes, referido, clabe, HORA, quien lo refirio
            range: `${HOJA}!A${fila}:N${fila}`,
            values: [[
              d.nombre,
              d.apellido,
              d.email,
              `521${d.telefono}`,
              profesion,
              "",
              d.redSocial,
              "",
              d.cedula,
              d.pacientes,
              "N/A",
              "",
              horaMx(),
              d.sourceRef || "",
            ]],
          },
          {
            // U–Y: Ciudad, Estado, Direccion, recomienda suplementos, que recomienda
            range: `${HOJA}!U${fila}:Y${fila}`,
            values: [[
              d.ciudad,
              d.estado,
              d.direccion || "",
              d.recomienda ? "Sí" : "No",
              d.tiposSuplementos || "N/A",
            ]],
          },
        ],
      },
    });

    return { ok: true, fila };
  } catch (e) {
    console.error("[hoja afiliados] no se pudo anotar el intento:", e.message);
    return { ok: false, error: e.message };
  }
}

/** Completa las columnas R y S (Id Usuario, IdColleccion). Nunca lanza. */
export async function anotarIds(email, { clienteId, coleccionId }) {
  try {
    if (!idHoja()) return { ok: false, error: "falta AFILIADOS_SHEET_ID" };
    const sheets = hojas();
    const donde = await filaDe(sheets, email);
    if (typeof donde !== "number") return { ok: false, error: "ese correo no está en la hoja" };

    await sheets.spreadsheets.values.update({
      spreadsheetId: idHoja(),
      range: `${HOJA}!R${donde}:S${donde}`,
      valueInputOption: "RAW",
      requestBody: { values: [[String(clienteId ?? ""), String(coleccionId ?? "")]] },
    });

    return { ok: true, fila: donde };
  } catch (e) {
    console.error("[hoja afiliados] no se pudieron anotar los IDs:", e.message);
    return { ok: false, error: e.message };
  }
}
