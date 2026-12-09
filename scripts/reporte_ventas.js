// scripts/reporte_ventas.js
// Genera reporte mensual o anual TikTok + Shopify → Google Sheets
// Uso: node scripts/reporte_ventas.js 2026-05          (mensual → tab "2026-05")
//      node scripts/reporte_ventas.js 2026             (anual   → tab "2026-general", comisiones históricas)
//      node scripts/reporte_ventas.js 2026-05 separado (mensual + archivos por vendor en Drive)
//      node scripts/reporte_ventas.js 2026-11 separado consultorio-historico
//           (además suma al final de cada archivo de vendor lo de consultorio de meses anteriores;
//            se usó una vez en nov-2026 porque hasta octubre esas ventas no se liquidaban)
// En los archivos de vendor, lo entregado en consultorio va al final con "consultorio" en la col T.

import 'dotenv/config'
import { google } from 'googleapis'
import { createClient } from '@supabase/supabase-js'

const BL_TOKEN    = process.env.BASELINKER_TOKEN
const BL_URL      = 'https://api.baselinker.com/connector.php'
const BL_DELAY    = 650

const SHOPIFY_STORE = process.env.SHOPIFY_STORE
const SHOPIFY_TOKEN = process.env.SHOPIFY_ACCESS_TOKEN

const SHEET_ID = '16qtU3hbpOynNt90htLrvQujMW3TAG8sWG-Z_uPN6Hno'

// Modo "separado": archivos por vendor en Drive
const DRIVE_FOLDER_ID = '1cny_6buu3YoDxDEoF7V5r8-sc1HT0_cY'   // carpeta "Facturacion"
const TEMPLATE_ID     = '1GSVCrUG51cXPWYCOBnxShA2eKF57MUpz_NkUh73Ty2I' // "Comodin - Facturación"
const TEMPLATE_TAB    = 'Comodin'  // tab de datos en la plantilla (se renombra al vendor)
const VENDOR_COLS     = 19         // columnas A–S: incluye SKU, comision afiliado y fuente (sin specialist_ref)
const VENDOR_EXTRA_HEADERS = ['SKU', 'comision afiliado', 'fuente', 'entrega'] // encabezados Q1:T1 en archivos de vendor
const IDX_ENTREGA     = 20         // índice interno de la fila: 'consultorio' si se entregó en mano (col T del vendor)
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
               'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
)

const STATUS_CANCELADO = 273408

const HEADERS = [
  'N° Orden', 'Tipo de carrito', 'Tipo de venta', 'Tamaño del carrito',
  'Nombre', 'Vendor', 'Marca', 'SKU_Seller', 'Precio', 'Cantidad',
  'Comision', 'Venta menos comisión', 'Fecha', 'Guía de envío',
  'Pto extra en carrito', 'Neto a liquidar', 'SKU', 'comision afiliado',
  'Canal de Venta', 'Free sample',
]

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

// ── Google Sheets ─────────────────────────────────────────────

function getAuth() {
  return new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_CLIENT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    },
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive',
    ],
  })
}


async function writeToSheet(tabName, rows) {
  const auth = getAuth()
  const sheets = google.sheets({ version: 'v4', auth })

  const meta = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID })
  const existing = meta.data.sheets.find(s => s.properties.title === tabName)

  if (existing) {
    await sheets.spreadsheets.values.clear({
      spreadsheetId: SHEET_ID,
      range: `${tabName}!A:Z`,
    })
  } else {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: tabName } } }] },
    })
  }

  // Reemplazar columnas calculadas con fórmulas (fila 2 en adelante por el header)
  const rowsWithFormulas = rows.map((row, idx) => {
    const r = idx + 2
    const r2 = row.slice(0, HEADERS.length) // la marca de entrega va solo a los archivos de vendor
    r2[11] = `=I${r}*J${r}*(1-K${r}/100)` // Venta menos comisión
    r2[15] = `=L${r}-N${r}-O${r}`          // Neto a liquidar
    return r2
  })

  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${tabName}!A1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [HEADERS, ...rowsWithFormulas] },
  })

  console.log(`  ✅ ${rows.length} filas escritas en tab '${tabName}'`)
}

// ── Modo separado: archivos por vendor en Drive ───────────────

function escapeDriveQuery(s) { return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") }

async function findOrCreateFolder(drive, parentId, name) {
  const res = await drive.files.list({
    q: `'${parentId}' in parents and name = '${escapeDriveQuery(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: 'files(id, name)',
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  })
  if (res.data.files.length) return { id: res.data.files[0].id, created: false }

  const created = await drive.files.create({
    requestBody: { name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] },
    fields: 'id',
    supportsAllDrives: true,
  })
  return { id: created.data.id, created: true }
}

async function findFileInFolder(drive, folderId, name) {
  const res = await drive.files.list({
    q: `'${folderId}' in parents and name = '${escapeDriveQuery(name)}' and trashed = false`,
    fields: 'files(id, name)',
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  })
  return res.data.files[0]?.id || null
}

// Escribe las filas del vendor en su archivo (cols A–P, formulas en L y P)
// Reintenta cuando la API de Google devuelve "Quota exceeded" (límite por minuto)
async function conReintento(fn, intentos = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (e) {
      const esQuota = e.code === 429 || /quota exceeded/i.test(e.message || '')
      if (!esQuota || i >= intentos) throw e
      console.log(`  ⏳ Cuota de API alcanzada — esperando 65s (intento ${i}/${intentos - 1})...`)
      await sleep(65000)
    }
  }
}

async function writeVendorData(sheetsApi, spreadsheetId, tabName, rows) {
  await conReintento(() => sheetsApi.spreadsheets.values.clear({
    spreadsheetId,
    range: `'${tabName}'!A2:T10000`,
  }))

  const values = rows.map((row, idx) => {
    const r = idx + 2
    const r2 = row.slice(0, VENDOR_COLS)
    r2[11] = `=I${r}*J${r}*(1-K${r}/100)` // Venta menos comisión
    r2[15] = `=L${r}-N${r}-O${r}`          // Neto a liquidar
    r2[19] = row[IDX_ENTREGA] || ''        // T: "consultorio" si se entregó en mano
    return r2
  })

  // Encabezados Q-T + datos en una sola escritura (cuota: 60 writes/min)
  await conReintento(() => sheetsApi.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data: [
        { range: `'${tabName}'!Q1`, values: [VENDOR_EXTRA_HEADERS] },
        { range: `'${tabName}'!A2`, values },
      ],
    },
  }))
}

// filasExtra: ventas de consultorio de meses anteriores que nunca se liquidaron (opción
// "consultorio-historico"); van solo a los archivos de vendor, no a la hoja general.
async function runSeparado(rows, year, month, filasExtra = []) {
  const auth      = getAuth()
  const drive     = google.drive({ version: 'v3', auth })
  const sheetsApi = google.sheets({ version: 'v4', auth })

  const mesLabel  = `${MESES[month - 1]} ${year}`

  console.log(`\n=== Modo separado: archivos por vendor (${mesLabel}) ===`)

  // Lo de consultorio va al final de cada archivo, sin repetir ninguna línea
  const claveFila = r => `${r[0]}|${r[16]}|${r[9]}|${r[8]}`
  const vistas = new Set()
  const normales = [], consultorio = []
  let repetidas = 0
  for (const r of [...rows, ...filasExtra]) {
    if (r[IDX_ENTREGA] !== 'consultorio') { normales.push(r); continue }
    if (vistas.has(claveFila(r))) { repetidas++; continue }
    vistas.add(claveFila(r))
    consultorio.push(r)
  }
  consultorio.sort((a, b) => parseDMY(a[12]) - parseDMY(b[12]))
  console.log(`  Consultorio: ${consultorio.length} líneas al final de cada archivo (${filasExtra.length} de meses anteriores${repetidas ? `, ${repetidas} repetidas descartadas` : ''})`)

  // 1. Agrupar filas por vendor (col F, índice 5) — sin distinguir mayúsculas
  //    ("Vitaminate" y "VITAMINATE" son el mismo vendor; gana la grafía más frecuente)
  const grupos = new Map() // clave upper → { grafias: Map, rows: [] }
  for (const row of [...normales, ...consultorio]) {
    const raw = (row[5] || '').toString().trim() || 'SIN VENDOR'
    const key = raw.toUpperCase()
    if (!grupos.has(key)) grupos.set(key, { grafias: new Map(), rows: [] })
    const g = grupos.get(key)
    g.grafias.set(raw, (g.grafias.get(raw) || 0) + 1)
    g.rows.push(row)
  }
  const porVendor = new Map()
  for (const g of grupos.values()) {
    const nombre = [...g.grafias.entries()].sort((a, b) => b[1] - a[1])[0][0]
    porVendor.set(nombre, g.rows)
  }
  console.log(`  ${porVendor.size} vendors (incluye SIN VENDOR si aplica)`)

  // 2. Carpeta del mes
  const { id: folderId, created } = await findOrCreateFolder(drive, DRIVE_FOLDER_ID, mesLabel)
  console.log(`  Carpeta "${mesLabel}" ${created ? 'creada' : 'reutilizada'}\n`)

  // 3. Un archivo por vendor
  // You Matter nunca se deja fuera: se procesa SIEMPRE y al final. Si su archivo falla (lo rearman a
  // mano con hojas semanales), por ir último no afecta a ningún otro vendor.
  const esYouMatter = (v) => /^you\s*matter$/i.test(v.trim())
  const orden = [...porVendor.entries()].sort((a, b) =>
    (esYouMatter(a[0]) - esYouMatter(b[0])) || a[0].localeCompare(b[0]))

  const resumen = []
  const fallos = []
  for (const [vendor, vendorRows] of orden) {
   try {
    const fileName = `${vendor} - Facturacion ${mesLabel}`

    let fileId  = await findFileInFolder(drive, folderId, fileName)
    let accion  = 'actualizado'

    if (!fileId) {
      const copy = await drive.files.copy({
        fileId: TEMPLATE_ID,
        requestBody: { name: fileName, parents: [folderId] },
        fields: 'id',
        supportsAllDrives: true,
      })
      fileId = copy.data.id
      accion = 'creado'
    }

    // Tab de datos: el del vendor si ya existe, si no renombrar "Comodin"
    const meta = await conReintento(() => sheetsApi.spreadsheets.get({
      spreadsheetId: fileId,
      fields: 'sheets(properties(title,sheetId))',
    }))
    let tab = meta.data.sheets.find(s => s.properties.title.toUpperCase() === vendor.toUpperCase())
    if (!tab) {
      const comodin = meta.data.sheets.find(s => s.properties.title === TEMPLATE_TAB)
      // Archivo rearmado a mano (p. ej. You Matter con sus hojas semanales): no hay dónde escribir.
      // No se omite en silencio: se intenta y el fallo queda a la vista (ver el resumen al final).
      if (!comodin) {
        throw new Error(`${fileName}: sin tab "${vendor}" ni "${TEMPLATE_TAB}" (armado a mano), no hay dónde escribir`)
      }
      await conReintento(() => sheetsApi.spreadsheets.batchUpdate({
        spreadsheetId: fileId,
        requestBody: {
          requests: [{
            updateSheetProperties: {
              properties: { sheetId: comodin.properties.sheetId, title: vendor },
              fields: 'title',
            },
          }],
        },
      }))
      tab = { properties: { title: vendor } }
    }

    await writeVendorData(sheetsApi, fileId, tab.properties.title, vendorRows)
    resumen.push([vendor, vendorRows.length, accion])
    console.log(`  ✅ ${fileName} — ${vendorRows.length} filas (${accion})`)
    await sleep(1000)
   } catch (err) {
    fallos.push([vendor, err.message])
    console.error(`  ❌ ${vendor} — ${err.message}`)
   }
  }

  console.log(`\n=== Separado listo — ${resumen.length} archivos en https://drive.google.com/drive/folders/${folderId} ===`)
  if (fallos.length) {
    console.error(`  ❌ ${fallos.length} vendor(s) con error: ${fallos.map(f => f[0]).join(', ')}`)
    process.exitCode = 1
  }
  const sinVendor = porVendor.get('SIN VENDOR')
  if (sinVendor) console.log(`  ⚠️  ${sinVendor.length} filas SIN VENDOR — revisar caso por caso`)
}

// ── BaseLinker ─────────────────────────────────────────────────

async function blRequest(method, params) {
  const body = new URLSearchParams({ method, parameters: JSON.stringify(params) })
  const res = await fetch(BL_URL, {
    method: 'POST',
    headers: {
      'X-BLToken': BL_TOKEN,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  })
  return res.json()
}

async function getTikTokOrdersRange(tsDesde, tsHasta) {
  const seen = new Set()
  const all  = []
  let tsCursor = tsDesde

  while (true) {
    const result = await blRequest('getOrders', {
      date_confirmed_from: tsCursor,
      date_confirmed_to:   tsHasta,
      get_unconfirmed_orders: false,
    })

    if (result.status !== 'SUCCESS') {
      console.warn('  ⚠️ BaseLinker error:', result.error_message)
      break
    }

    const orders = result.orders || []
    if (!orders.length) break

    const tiktok = orders.filter(o =>
      (o.order_source || '').toLowerCase().includes('tiktok') ||
      (o.order_source_info || '').toLowerCase().includes('tiktok')
    )

    let newCount = 0
    for (const o of tiktok) {
      if (!seen.has(o.order_id)) {
        seen.add(o.order_id)
        all.push(o)
        newCount++
      }
    }
    console.log(`  → ${all.length} órdenes TikTok acumuladas (${newCount} nuevas)`)

    if (orders.length < 100) break
    if (newCount === 0) break

    const maxTs = Math.max(...orders.map(o => o.date_confirmed || o.date_add || 0))
    tsCursor = maxTs - 300
    await sleep(BL_DELAY)
  }

  return all
}

async function getTikTokOrders(year, month) {
  const tsDesde = Math.floor(Date.UTC(year, month - 1, 1, 0, 0, 0) / 1000)
  const tsHasta = Math.floor(Date.UTC(year, month, 1, 12, 0, 0) / 1000)
  return getTikTokOrdersRange(tsDesde, tsHasta)
}

// ── Shopify orders ─────────────────────────────────────────────

async function getShopifyOrdersRange(dateMin, dateMax) {
  console.log(`  dateMin: ${dateMin}`)
  console.log(`  dateMax: ${dateMax}`)

  const all = []
  let url = `https://${SHOPIFY_STORE}/admin/api/2025-01/orders.json?status=any&financial_status=paid&limit=250&created_at_min=${dateMin}&created_at_max=${dateMax}`

  while (url) {
    const res = await fetch(url, { headers: { 'X-Shopify-Access-Token': SHOPIFY_TOKEN } })
    const data = await res.json()
    console.log(`  raw orders: ${data.orders?.length ?? 'error'}, error: ${data.errors ?? 'ninguno'}`)
    const orders = (data.orders || []).filter(o => !o.cancelled_at)
    all.push(...orders)
    console.log(`  → ${all.length} órdenes Shopify cargadas...`)

    const link = res.headers.get('Link') || ''
    const match = link.match(/<([^>]+)>;\s*rel="next"/)
    url = match ? match[1] : null
  }

  return all
}

async function getShopifyOrders(year, month) {
  const pad = n => String(n).padStart(2, '0')
  const dateMin = `${year}-${pad(month)}-01T00:00:00Z`
  const endUTC  = new Date(Date.UTC(year, month, 0, 23, 59, 59) + 6 * 3600 * 1000)
  return getShopifyOrdersRange(dateMin, endUTC.toISOString())
}

// ── Shopify SKU enrichment ─────────────────────────────────────

async function shopifySkuLookup(skus) {
  if (!skus.size) return {}

  const result = {}
  const skuList = [...skus]
  const marcaGids = new Set()

  // Batch de 20 SKUs por request usando aliases de productVariants
  for (let i = 0; i < skuList.length; i += 20) {
    const chunk = skuList.slice(i, i + 20)

    const aliases = chunk.map((sku, idx) => `
      v${idx}: productVariants(first: 1, query: "sku:'${sku.replace(/'/g, "\\'")}'") {
        edges {
          node {
            sku
            skuSeller:        metafield(namespace: "custom", key: "sku_seller") { value }
            comisionAfiliado: metafield(namespace: "custom", key: "comision_afiliado") { value }
            product {
              vendor
              marcaField: metafield(namespace: "custom", key: "marca_lista") { value }
            }
          }
        }
      }`).join('\n')

    const res = await fetch(`https://${SHOPIFY_STORE}/admin/api/2025-01/graphql.json`, {
      method: 'POST',
      headers: { 'X-Shopify-Access-Token': SHOPIFY_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ ${aliases} }` }),
    })
    const data = await res.json()

    chunk.forEach((sku, idx) => {
      const variant = data?.data?.[`v${idx}`]?.edges?.[0]?.node
      if (!variant) return

      const vendor   = variant.product?.vendor || ''
      const marcaRaw = variant.product?.marcaField?.value || ''
      if (marcaRaw.startsWith('gid://')) marcaGids.add(marcaRaw)

      result[sku] = {
        vendor,
        marca:             marcaRaw,
        sku_seller:        variant.skuSeller?.value || '',
        comision_afiliado: variant.comisionAfiliado?.value || '',
      }
    })

    await sleep(300)
  }

  // Resolver GIDs de metaobjects (marca)
  if (marcaGids.size > 0) {
    const gidList = [...marcaGids]
    const aliases = gidList
      .map((gid, idx) => `m${idx}: node(id: "${gid}") { ... on Metaobject { n: field(key: "nombre") { value } name: field(key: "name") { value } } }`)
      .join('\n')

    const res = await fetch(`https://${SHOPIFY_STORE}/admin/api/2025-01/graphql.json`, {
      method: 'POST',
      headers: { 'X-Shopify-Access-Token': SHOPIFY_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ ${aliases} }` }),
    })
    const data = await res.json()

    const marcaMap = {}
    gidList.forEach((gid, idx) => {
      const node = data?.data?.[`m${idx}`]
      marcaMap[gid] = node?.n?.value || node?.name?.value || ''
    })

    for (const sku of Object.keys(result)) {
      const raw = result[sku].marca
      if (raw.startsWith('gid://')) {
        result[sku].marca = marcaMap[raw] || result[sku].vendor
      }
    }
  }

  return result
}

// ── Ventas de consultorio ─────────────────────────────────────
// Lo que el profesional entrega en mano se cobra por el checkout de Shopify como una
// línea libre (sin SKU, sin vendor, "EN CONSULTORIO · NO PREPARAR"), así que la
// liquidación la descartaba. Lo que sí se envía llega con SKU y ya se contaba.
// El detalle de lo entregado en mano (SKU, unidades, precio y comisión al momento de
// la venta) está en local_orders.items; payment_id = "shopify_<id de la orden>".

async function cargarConsultorio(orders) {
  const porOrden = {}
  const ids = orders.map(o => `shopify_${o.id}`)
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from('local_orders')
      .select('owner_id, items, payment_id')
      .eq('estado', 'pagado')
      .in('payment_id', ids.slice(i, i + 100))
    if (error) throw new Error(`local_orders: ${error.message}`)
    for (const lo of data || []) porOrden[lo.payment_id.replace('shopify_', '')] = lo
  }

  // Las ventas anteriores a noviembre se guardaron sin SKU en items: se busca por variant_id
  const sinSku = new Set()
  for (const lo of Object.values(porOrden)) {
    for (const i of lo.items || []) if (!i.sku && i.variant_id) sinSku.add(Number(i.variant_id))
  }
  if (sinSku.size) {
    const skuDe = {}
    const lista = [...sinSku]
    for (let i = 0; i < lista.length; i += 200) {
      const { data } = await supabase.from('product_catalog').select('variant_id, sku').in('variant_id', lista.slice(i, i + 200))
      for (const r of data || []) if (r.sku) skuDe[Number(r.variant_id)] = r.sku
    }
    let sinResolver = 0
    for (const lo of Object.values(porOrden)) {
      for (const i of lo.items || []) {
        if (i.sku || !i.variant_id) continue
        if (skuDe[Number(i.variant_id)]) i.sku = skuDe[Number(i.variant_id)]
        else sinResolver++
      }
    }
    if (sinResolver) console.log(`  ⚠ ${sinResolver} líneas de consultorio sin SKU en el catálogo (no se incluyen)`)
  }
  return porOrden
}

// Quita las líneas libres de consultorio y mete en su lugar las unidades entregadas en
// mano con su SKU. Si la orden no trae specialist_ref, se usa el dueño de la venta.
function aplicarConsultorio(orders, porOrden) {
  let ordenes = 0, lineas = 0
  for (const order of orders) {
    const lo = porOrden[String(order.id)]
    if (!lo) continue
    const enMano = (lo.items || []).filter(i => Number(i.mano_qty) > 0 && i.sku)
    if (!enMano.length) continue

    const esLibre = l => !l.sku && (l.properties || []).some(p => /consultorio/i.test(String(p.value || '')))
    order.line_items = (order.line_items || []).filter(l => !esLibre(l))
    for (const i of enMano) {
      order.line_items.push({
        sku: i.sku, title: i.title, name: i.title,
        quantity: Number(i.mano_qty), price: Number(i.price),
        _consultorio: true,
        _comision: i.commission_percent != null ? Number(i.commission_percent) : null,
      })
      lineas++
    }
    if (!(order.note_attributes || []).some(a => a.name === 'specialist_ref' && a.value && a.value !== '0000')) {
      order.note_attributes = [
        ...(order.note_attributes || []).filter(a => a.name !== 'specialist_ref'),
        { name: 'specialist_ref', value: String(lo.owner_id) },
      ]
    }
    ordenes++
  }
  return { ordenes, lineas }
}

// ── Cart logic (Shopify) ──────────────────────────────────────

function calcCartFields(lineItems) {
  const subtotal = lineItems.reduce((s, i) => s + Number(i.price) * Number(i.quantity), 0)
  const tamano = subtotal >= 599 ? 'mayor que $599' : 'menor que $599'
  const vendors = new Set(lineItems.map(i => i.vendor).filter(Boolean))
  const tipoCarrito = vendors.size <= 1 ? 'Propio' : 'Compartido'

  // Lo entregado en consultorio lleva guía y extra con la misma regla que lo enviado:
  // así se costea el envío del producto que se le manda al profesional para su consignación.
  const vendorSeen = new Set()
  const guiaExtra = lineItems.map(item => {
    const qty   = Number(item.quantity)
    const price = Number(item.price)
    const v     = item.vendor || ''

    if (subtotal < 599) return [0, 0]
    if (price < 599)    return [0, 20 * qty]

    if (!vendorSeen.has(v)) {
      vendorSeen.add(v)
      return [85, 20 * (qty - 1)]
    }
    return [0, 20 * qty]
  })

  return { guiaExtra, tipoCarrito, tamano }
}

// ── Date helpers ──────────────────────────────────────────────

function fmtTimestamp(ts) {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date(Number(ts) * 1000))
}

function tsMexicoMonth(ts) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric', month: '2-digit',
  }).format(new Date(Number(ts) * 1000)).slice(0, 7) // "2026-05"
}

function fmtISO(iso) {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date(iso))
}

function parseDMY(s) {
  const [d, m, y] = s.split('/')
  return new Date(y, m - 1, d)
}

// ── Transform TikTok ──────────────────────────────────────────

function transformTikTok(orders, skuData, targetYear, targetMonth) {
  const rows = []
  const targetKey = `${targetYear}-${String(targetMonth).padStart(2, '0')}`
  let skippedCancelled = 0, skippedDate = 0, skippedNoSku = 0

  for (const order of orders) {
    if (order.order_status_id === STATUS_CANCELADO) { skippedCancelled++; continue }
    const ts = order.date_confirmed || order.date_add
    if (!ts || tsMexicoMonth(ts) !== targetKey) { skippedDate++; continue }

    const products = (order.products || []).filter(p => (p.sku || '').trim())
    if (!products.length) { skippedNoSku++; continue }

    const subtotal = products.reduce((s, p) => s + Number(p.price_brutto || 0) * Number(p.quantity || 0), 0)
    const tamano   = subtotal >= 599 ? 'mayor que $599' : 'menor que $599'

    const vendors = new Set(
      products.map(p => skuData[(p.sku || '').trim().toUpperCase()]?.vendor).filter(Boolean)
    )
    const tipoCarrito = vendors.size <= 1 ? 'Propio' : 'Compartido'

    for (const p of products) {
      const sku    = (p.sku || '').trim().toUpperCase()
      const qty    = Number(p.quantity || 1)
      const precio = Number(p.price_brutto || 0)
      const info   = skuData[sku] || {}

      const comision      = 20
      const ventaMenosCom = Math.round(precio * qty * (1 - comision / 100) * 100) / 100
      const guia          = 0
      const extra         = 20 * qty
      const neto          = Math.round((ventaMenosCom - guia - extra) * 100) / 100

      rows.push([
        `tiktok${order.external_order_id || order.order_id}`, tipoCarrito, 'tiktok', tamano,
        p.name || '', info.vendor || '', info.marca || '', info.sku_seller || '',
        precio, qty, comision, ventaMenosCom,
        fmtTimestamp(ts), guia, extra, neto,
        sku, info.comision_afiliado || '', 'tiktok', '',
      ])
    }
  }

  console.log(`  TikTok descartadas → canceladas: ${skippedCancelled} | fuera de mes: ${skippedDate} | sin SKU: ${skippedNoSku}`)
  return rows
}

// ── Transform Shopify ─────────────────────────────────────────

function transformShopify(orders, skuData, targetYear, targetMonth, skuToVariant, history) {
  const rows = []

  for (const order of orders) {
    const orderName = order.name || ''
    // Sin año/mes (consultorio histórico) no se filtra por mes
    if (targetYear) {
      const targetKey = `${targetYear}-${String(targetMonth).padStart(2, '0')}`
      if (order.created_at.slice(0, 7) !== targetKey) continue
    }
    const orderDate = order.created_at
    const fecha = fmtISO(orderDate)

    const specialistRef = (order.note_attributes || []).find(a => a.name === 'specialist_ref')?.value || ''
    const esAfiliado    = !!(specialistRef && specialistRef !== '0000')
    const tipoVenta     = esAfiliado ? 'Afiliado' : 'marketplace'

    // Lo entregado en consultorio no trae vendor en la orden: se toma del producto
    const lineItems = (order.line_items || []).filter(i => i.sku && !i.gift_card)
      .map(i => i._consultorio ? { ...i, vendor: skuData[(i.sku || '').trim().toUpperCase()]?.vendor || '' } : i)
    if (!lineItems.length) continue

    const { guiaExtra, tipoCarrito, tamano } = calcCartFields(lineItems)

    lineItems.forEach((item, idx) => {
      const sku    = (item.sku || '').trim().toUpperCase()
      const qty    = Number(item.quantity || 1)
      const precio = Number(item.price || 0)
      const vendor = item.vendor || ''
      const info   = skuData[sku] || {}

      const histComm     = getHistComm(sku, orderDate, skuToVariant, history)
      // Consultorio: la comisión es la que quedó congelada en la venta
      const comisionAfil = esAfiliado ? (item._comision != null ? item._comision : (histComm !== null ? histComm : Number(info.comision_afiliado || 0))) : 0
      const sinHistorial = esAfiliado && item._comision == null && histComm === null && comisionAfil > 0
      const comision     = 20 + comisionAfil

      const ventaMenosCom = Math.round(precio * qty * (1 - comision / 100) * 100) / 100
      const [guia, extra] = guiaExtra[idx] || [0, 0]
      const neto          = Math.round((ventaMenosCom - guia - extra) * 100) / 100

      // Col R: comision afiliado; asterisco si se usó valor actual por falta de historial
      const comisionAfilLabel = esAfiliado
        ? (sinHistorial ? `${comisionAfil}*` : `${comisionAfil}`)
        : ''

      rows.push([
        orderName, tipoCarrito, tipoVenta, tamano,
        item.name || item.title || '', vendor, info.marca || '', info.sku_seller || '',
        precio, qty, comision, ventaMenosCom,
        fecha, guia, extra, neto,
        sku, comisionAfilLabel, 'shopify', esAfiliado ? specialistRef : '',
        item._consultorio ? 'consultorio' : '',
      ])
    })
  }

  return rows
}

// ── Consultorio de meses anteriores ───────────────────────────
// Antes de nov-2026 la liquidación descartaba lo entregado en mano (línea libre sin SKU),
// así que esas ventas nunca se liquidaron a los vendors. Trae las órdenes Shopify pagadas de
// ventas de consultorio creadas antes del mes que se corre (sin pruebas: solo payment_id shopify_).
async function getConsultorioAnterior(year, month) {
  const inicioMes = `${year}-${String(month).padStart(2, '0')}-01T00:00:00Z`
  const { data, error } = await supabase
    .from('local_orders')
    .select('payment_id')
    .eq('estado', 'pagado')
    .like('payment_id', 'shopify_%')
  if (error) throw new Error(`local_orders: ${error.message}`)
  const ids = (data || []).map(l => l.payment_id.replace('shopify_', ''))

  const orders = []
  for (let i = 0; i < ids.length; i += 100) {
    const url = `https://${SHOPIFY_STORE}/admin/api/2025-01/orders.json?status=any&limit=250&ids=${ids.slice(i, i + 100).join(',')}`
    const res = await fetch(url, { headers: { 'X-Shopify-Access-Token': SHOPIFY_TOKEN } })
    const d = await res.json()
    orders.push(...(d.orders || []))
  }
  // Mismo criterio de mes que transformShopify (created_at.slice(0, 7))
  return orders.filter(o => !o.cancelled_at && o.financial_status === 'paid' && o.created_at.slice(0, 7) < inicioMes.slice(0, 7))
}

// ── Comisiones históricas (Supabase) ─────────────────────────

async function loadSkuToVariantMap(skus) {
  const result = {}
  const list   = [...skus]
  const BATCH  = 200
  for (let i = 0; i < list.length; i += BATCH) {
    const { data } = await supabase
      .from('product_catalog')
      .select('sku, variant_id')
      .in('sku', list.slice(i, i + BATCH))
    for (const r of data || []) if (r.sku) result[r.sku.toUpperCase()] = r.variant_id
  }
  return result
}

// OJO: Supabase devuelve como máximo 1000 filas, así que esto trae solo las 1000 más nuevas
// (de 4.495 al 1-dic-2026). NO paginar: el historial está incompleto (hubo cambios de % que no se
// registraron) y los registros viejos de 2025 dan comisiones equivocadas. Comprobado el 1-dic-2026
// contra lo pagado (point_transactions.metadata.breakdown): con el historial completo, 21 filas de
// noviembre cambiaban y las 21 quedaban mal; con este tope coinciden con lo pagado.
// Lo correcto a futuro es leer la comisión congelada del breakdown de cada orden.
async function loadCommissionHistory() {
  const { data, error } = await supabase
    .from('product_commission_history')
    .select('variant_id, commission_percent, recorded_at')
    .order('recorded_at', { ascending: false })
  if (error) throw error
  return data || []
}

// Devuelve el commission_percent vigente en orderDate para ese SKU, o null si no hay registro
function getHistComm(sku, orderDate, skuToVariant, history) {
  const vid = skuToVariant[(sku || '').toUpperCase()]
  if (!vid) return null
  const r = history.find(h => h.variant_id === vid && h.recorded_at <= orderDate)
  return r ? Number(r.commission_percent) : null
}

// ── Transforms anuales (con comisiones históricas) ────────────

function transformTikTokAnnual(orders, skuData, skuToVariant, history) {
  const rows = []
  let skippedCancelled = 0, skippedNoSku = 0

  for (const order of orders) {
    if (order.order_status_id === STATUS_CANCELADO) { skippedCancelled++; continue }
    const ts = order.date_confirmed || order.date_add
    if (!ts) continue

    const products = (order.products || []).filter(p => (p.sku || '').trim())
    if (!products.length) { skippedNoSku++; continue }

    const subtotal    = products.reduce((s, p) => s + Number(p.price_brutto || 0) * Number(p.quantity || 0), 0)
    const tamano      = subtotal >= 599 ? 'mayor que $599' : 'menor que $599'
    const vendors     = new Set(products.map(p => skuData[(p.sku || '').trim().toUpperCase()]?.vendor).filter(Boolean))
    const tipoCarrito = vendors.size <= 1 ? 'Propio' : 'Compartido'
    const orderDate   = new Date(Number(ts) * 1000).toISOString()

    for (const p of products) {
      const sku    = (p.sku || '').trim().toUpperCase()
      const qty    = Number(p.quantity || 1)
      const precio = Number(p.price_brutto || 0)
      const info   = skuData[sku] || {}

      // TikTok no tiene sistema de afiliados → comision base 20
      const histComm     = getHistComm(sku, orderDate, skuToVariant, history)
      const comisionAfil = histComm !== null ? histComm : Number(info.comision_afiliado || 0)
      const comision     = 20

      const ventaMenosCom = Math.round(precio * qty * (1 - comision / 100) * 100) / 100
      const guia  = 0
      const extra = 20 * qty
      const neto  = Math.round((ventaMenosCom - guia - extra) * 100) / 100

      rows.push([
        `tiktok${order.external_order_id || order.order_id}`, tipoCarrito, 'tiktok', tamano,
        p.name || '', info.vendor || '', info.marca || '', info.sku_seller || '',
        precio, qty, comision, ventaMenosCom,
        fmtTimestamp(ts), guia, extra, neto,
        sku, comisionAfil > 0 ? comisionAfil : '', 'tiktok', '',
      ])
    }
  }

  console.log(`  TikTok descartadas → canceladas: ${skippedCancelled} | sin SKU: ${skippedNoSku}`)
  return rows
}

function transformShopifyAnnual(orders, skuData, skuToVariant, history) {
  const rows = []

  for (const order of orders) {
    const orderName     = order.name || ''
    const orderDate     = order.created_at
    const fecha         = fmtISO(orderDate)
    const specialistRef = (order.note_attributes || []).find(a => a.name === 'specialist_ref')?.value || ''
    const esAfiliado    = !!(specialistRef && specialistRef !== '0000')
    const tipoVenta     = esAfiliado ? 'Afiliado' : 'marketplace'

    const lineItems = (order.line_items || []).filter(i => i.sku && !i.gift_card)
    if (!lineItems.length) continue

    const enrichedItems = lineItems.map(i => ({
      ...i,
      vendor: skuData[(i.sku || '').trim().toUpperCase()]?.vendor || i.vendor || '',
    }))

    const { guiaExtra, tipoCarrito, tamano } = calcCartFields(enrichedItems)

    enrichedItems.forEach((item, idx) => {
      const sku    = (item.sku || '').trim().toUpperCase()
      const qty    = Number(item.quantity || 1)
      const precio = Number(item.price || 0)
      const info   = skuData[sku] || {}

      const histComm       = getHistComm(sku, orderDate, skuToVariant, history)
      const comisionAfil   = esAfiliado ? (item._comision != null ? item._comision : (histComm !== null ? histComm : Number(info.comision_afiliado || 0))) : 0
      const sinHistorial   = esAfiliado && item._comision == null && histComm === null && comisionAfil > 0
      const comision       = 20 + comisionAfil

      const ventaMenosCom  = Math.round(precio * qty * (1 - comision / 100) * 100) / 100
      const [guia, extra]  = guiaExtra[idx] || [0, 0]
      const neto           = Math.round((ventaMenosCom - guia - extra) * 100) / 100

      // Col R: comision afiliado; asterisco si se usó valor actual por falta de historial
      const comisionAfilLabel = esAfiliado
        ? (sinHistorial ? `${comisionAfil}*` : `${comisionAfil}`)
        : ''

      rows.push([
        orderName, tipoCarrito, tipoVenta, tamano,
        item.name || item.title || '', info.vendor || '', info.marca || '', info.sku_seller || '',
        precio, qty, comision, ventaMenosCom,
        fecha, guia, extra, neto,
        sku, comisionAfilLabel, 'shopify', esAfiliado ? specialistRef : '',
      ])
    })
  }

  return rows
}

// ── Modo anual ────────────────────────────────────────────────

async function runAnnual(year) {
  const tabName  = `${year}-general`
  const now      = new Date()
  const maxMonth = year === now.getFullYear() ? now.getMonth() + 1 : 12

  // Rango: 1 ene → fin del maxMonth (con +12h de buffer para BL y +6h para Shopify/CDMX)
  const tsDesde  = Math.floor(Date.UTC(year, 0, 1, 0, 0, 0) / 1000)
  const tsHasta  = Math.floor(Date.UTC(year, maxMonth, 1, 12, 0, 0) / 1000)
  const dateMin  = `${year}-01-01T00:00:00Z`
  const endUTC   = new Date(Date.UTC(year, maxMonth, 0, 23, 59, 59) + 6 * 3600 * 1000)
  const dateMax  = endUTC.toISOString()

  console.log(`=== Reporte anual ${year} (ene–${String(maxMonth).padStart(2,'0')}) → tab '${tabName}' ===`)

  console.log('Obteniendo órdenes TikTok (BaseLinker)...')
  const tiktokOrders = await getTikTokOrdersRange(tsDesde, tsHasta)
  console.log(`  ${tiktokOrders.length} órdenes TikTok`)

  console.log('Obteniendo órdenes Shopify...')
  const shopifyOrders = await getShopifyOrdersRange(dateMin, dateMax)
  console.log(`  ${shopifyOrders.length} órdenes Shopify`)

  console.log('Agregando ventas de consultorio (local_orders)...')
  const cons = aplicarConsultorio(shopifyOrders, await cargarConsultorio(shopifyOrders))
  console.log(`  ${cons.ordenes} órdenes con entrega en consultorio → ${cons.lineas} líneas`)

  // SKUs únicos de ambas fuentes
  const allSkus = new Set()
  for (const o of tiktokOrders)  for (const p of o.products  || []) if (p.sku) allSkus.add(p.sku.trim().toUpperCase())
  for (const o of shopifyOrders) for (const i of o.line_items || []) if (i.sku) allSkus.add(i.sku.trim().toUpperCase())
  console.log(`  ${allSkus.size} SKUs únicos`)

  console.log('Enriqueciendo SKUs con Shopify GraphQL...')
  const skuData = await shopifySkuLookup(allSkus)
  console.log(`  ${Object.keys(skuData).length} SKUs enriquecidos`)

  console.log('Cargando mapa SKU → variante desde Supabase...')
  const skuToVariant = await loadSkuToVariantMap(allSkus)
  console.log(`  ${Object.keys(skuToVariant).length} SKUs mapeados`)

  console.log('Cargando historial de comisiones...')
  const history = await loadCommissionHistory()
  console.log(`  ${history.length} registros históricos`)

  console.log('Transformando...')
  const tiktokRows  = transformTikTokAnnual(tiktokOrders, skuData, skuToVariant, history)
  const shopifyRows = transformShopifyAnnual(shopifyOrders, skuData, skuToVariant, history)
  const rows = [...tiktokRows, ...shopifyRows].sort((a, b) => parseDMY(a[12]) - parseDMY(b[12]))
  console.log(`  TikTok: ${tiktokRows.length} | Shopify: ${shopifyRows.length} | Total: ${rows.length}`)

  console.log(`Escribiendo en Sheets tab '${tabName}'...`)
  await writeToSheet(tabName, rows)

  console.log(`=== Listo — ${rows.length} filas en tab '${tabName}' ===`)
}

// ── Main ──────────────────────────────────────────────────────

async function main() {
  const arg = process.argv[2]

  // Modo anual: YYYY
  if (arg && /^\d{4}$/.test(arg)) {
    await runAnnual(Number(arg))
    return
  }

  if (!arg || !/^\d{4}-\d{2}$/.test(arg)) {
    console.error('Uso: node --env-file=.env scripts/reporte_ventas.js YYYY-MM')
    console.error('     node --env-file=.env scripts/reporte_ventas.js YYYY   (anual → tab YYYY-general)')
    process.exit(1)
  }

  const [year, month] = arg.split('-').map(Number)

  console.log(`=== Reporte ventas ${arg} ===`)

  console.log('Obteniendo órdenes TikTok (BaseLinker)...')
  const tiktokOrders = await getTikTokOrders(year, month)
  console.log(`  ${tiktokOrders.length} órdenes TikTok`)

  console.log('Obteniendo órdenes Shopify...')
  const shopifyOrders = await getShopifyOrders(year, month)
  console.log(`  ${shopifyOrders.length} órdenes Shopify`)

  console.log('Agregando ventas de consultorio (local_orders)...')
  const cons = aplicarConsultorio(shopifyOrders, await cargarConsultorio(shopifyOrders))
  console.log(`  ${cons.ordenes} órdenes con entrega en consultorio → ${cons.lineas} líneas`)

  // "consultorio-historico": suma a los archivos de vendor lo de consultorio de meses anteriores
  const conHistorico = process.argv.includes('consultorio-historico')
  let anteriores = []
  if (conHistorico) {
    console.log('Consultorio de meses anteriores (nunca liquidado)...')
    anteriores = await getConsultorioAnterior(year, month)
    const c = aplicarConsultorio(anteriores, await cargarConsultorio(anteriores))
    console.log(`  ${c.ordenes} órdenes → ${c.lineas} líneas`)
  }

  console.log('Enriqueciendo SKUs con Shopify GraphQL...')
  const allSkus = new Set()
  for (const o of tiktokOrders)  for (const p of o.products  || []) if (p.sku) allSkus.add(p.sku.trim().toUpperCase())
  for (const o of [...shopifyOrders, ...anteriores]) for (const i of o.line_items || []) if (i.sku) allSkus.add(i.sku.trim().toUpperCase())
  const skuData = await shopifySkuLookup(allSkus)
  console.log(`  ${Object.keys(skuData).length} SKUs enriquecidos`)

  console.log('Cargando mapa SKU → variante desde Supabase...')
  const skuToVariant = await loadSkuToVariantMap(allSkus)
  console.log(`  ${Object.keys(skuToVariant).length} SKUs mapeados`)

  console.log('Cargando historial de comisiones...')
  const history = await loadCommissionHistory()
  console.log(`  ${history.length} registros históricos`)

  console.log('Transformando...')
  const tiktokRows  = transformTikTok(tiktokOrders, skuData, year, month)
  const shopifyRows = transformShopify(shopifyOrders, skuData, year, month, skuToVariant, history)
  const rows = [...tiktokRows, ...shopifyRows].sort((a, b) => parseDMY(a[12]) - parseDMY(b[12]))
  console.log(`  TikTok: ${tiktokRows.length} | Shopify: ${shopifyRows.length} | Total: ${rows.length}`)

  // Del histórico solo interesan las líneas entregadas en mano (lo enviado ya se liquidó en su mes)
  const filasAnteriores = transformShopify(anteriores, skuData, null, null, skuToVariant, history)
    .filter(r => r[IDX_ENTREGA] === 'consultorio')
  if (conHistorico) {
    console.log(`  Consultorio anterior: ${filasAnteriores.length} líneas`)
    console.table(filasAnteriores.map(r => ({ orden: r[0], fecha: r[12], vendor: r[5], sku: r[16], precio: r[8], cant: r[9], comision: r[10], guia: r[13], extra: r[14], neto: r[15] })))
  }

  // DRY_RUN=1: arma todo pero no escribe en Sheets ni en Drive (para revisar antes)
  if (process.env.DRY_RUN === '1') {
    const nCons = shopifyOrders.reduce((s, o) => s + (o.line_items || []).filter(l => l._consultorio).length, 0)
    console.log(`DRY_RUN: no se escribió nada. Filas: ${rows.length} (de consultorio: ${nCons})`)
    const muestra = rows.filter(r => shopifyOrders.some(o => o.name === r[0] && (o.line_items || []).some(l => l._consultorio && (l.sku || '').trim().toUpperCase() === r[16])))
    console.table(muestra.slice(0, 8).map(r => ({ orden: r[0], tipo: r[2], vendor: r[5], sku: r[16], precio: r[8], cant: r[9], comision: r[10], neto: r[15], comAfil: r[17], ref: r[19] })))

    // Compara contra lo que ya hay en la pestaña del mes (solo lectura): qué filas se agregan o se quitan, por vendor
    try {
      const sheets = google.sheets({ version: 'v4', auth: getAuth() })
      const prev = (await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `${arg}!A:T` })).data.values || []
      const num = x => Number(String(x ?? '').replace(/[^0-9.-]/g, '')) || 0
      const key = r => `${String(r[0]).trim()}|${String(r[16] || '').trim().toUpperCase()}|${num(r[9])}|${num(r[8]).toFixed(2)}`
      const mapa = filas => { const m = new Map(); for (const r of filas) m.set(key(r), [...(m.get(key(r)) || []), r]); return m }
      const antes = mapa(prev.slice(1).filter(r => r[0])), ahora = mapa(rows)
      const diff = { agregadas: [], quitadas: [] }
      for (const [k, v] of ahora) { const n = (antes.get(k) || []).length; if (v.length > n) diff.agregadas.push(...v.slice(n)) }
      for (const [k, v] of antes) { const n = (ahora.get(k) || []).length; if (v.length > n) diff.quitadas.push(...v.slice(n)) }
      const porVendor = {}
      const suma = (lista, campo) => { for (const r of lista) { const v = String(r[5] || 'SIN VENDOR').trim(); const o = (porVendor[v] ||= { agregadas: 0, quitadas: 0, uds_mas: 0, neto_mas: 0, uds_menos: 0, neto_menos: 0 }); o[campo]++; if (campo === 'agregadas') { o.uds_mas += num(r[9]); o.neto_mas += num(r[15]) } else { o.uds_menos += num(r[9]); o.neto_menos += num(r[15]) } } }
      suma(diff.agregadas, 'agregadas'); suma(diff.quitadas, 'quitadas')
      console.log(`\nContra la pestaña '${arg}' actual: +${diff.agregadas.length} filas / -${diff.quitadas.length} filas`)
      console.table(Object.entries(porVendor).map(([vendor, o]) => ({ vendor, ...o, neto_mas: +o.neto_mas.toFixed(2), neto_menos: +o.neto_menos.toFixed(2) })))
      const ver = (t, l) => { console.log(t); console.table(l.slice(0, 40).map(r => ({ orden: r[0], vendor: r[5], sku: r[16], precio: r[8], cant: r[9], neto: r[15], fecha: r[12] }))) }
      // Misma fila (orden+SKU+cantidad+precio) pero con otra comisión (col K)
      const cambiosCom = []
      for (const [k, v] of ahora) {
        const prevs = antes.get(k) || []
        v.forEach((r, i) => { const p = prevs[i]; if (p && num(p[10]) !== num(r[10])) cambiosCom.push({ orden: r[0], vendor: r[5], sku: r[16], precio: num(r[8]), cant: num(r[9]), com_antes: num(p[10]), com_ahora: num(r[10]), neto_dif: +(num(r[8]) * num(r[9]) * (num(p[10]) - num(r[10])) / 100).toFixed(2) }) })
      }
      console.log(`\nFilas con otra comisión: ${cambiosCom.length}`)
      if (cambiosCom.length) {
        const porV = {}
        for (const c of cambiosCom) { const o = (porV[c.vendor || 'SIN VENDOR'] ||= { filas: 0, neto_dif: 0 }); o.filas++; o.neto_dif += c.neto_dif }
        console.table(Object.entries(porV).map(([vendor, o]) => ({ vendor, filas: o.filas, neto_dif: +o.neto_dif.toFixed(2) })))
        console.table(cambiosCom.slice(0, 40))
      }
      // Misma fila pero con otra guía (col N) o extra (col O)
      const cambiosEnvio = []
      for (const [k, v] of ahora) {
        const prevs = antes.get(k) || []
        v.forEach((r, i) => { const p = prevs[i]; if (p && (num(p[13]) !== num(r[13]) || num(p[14]) !== num(r[14]))) cambiosEnvio.push({ orden: r[0], vendor: r[5], sku: r[16], precio: num(r[8]), cant: num(r[9]), guia_antes: num(p[13]), guia_ahora: num(r[13]), extra_antes: num(p[14]), extra_ahora: num(r[14]), neto_dif: -(num(r[13]) + num(r[14]) - num(p[13]) - num(p[14])) }) })
      }
      console.log(`\nFilas con otra guía/extra: ${cambiosEnvio.length}`)
      if (cambiosEnvio.length) {
        const porV = {}
        for (const c of cambiosEnvio) { const o = (porV[c.vendor || 'SIN VENDOR'] ||= { filas: 0, neto_dif: 0 }); o.filas++; o.neto_dif += c.neto_dif }
        console.table(Object.entries(porV).map(([vendor, o]) => ({ vendor, filas: o.filas, neto_dif: +o.neto_dif.toFixed(2) })))
        console.table(cambiosEnvio.slice(0, 50))
      }
      if (diff.quitadas.length) ver('Filas que ya no estarían:', diff.quitadas)
      ver('Filas nuevas:', diff.agregadas)
    } catch (e) { console.log('No se pudo comparar con la pestaña actual:', e.message) }
    return
  }

  console.log(`Escribiendo en Sheets tab '${arg}'...`)
  await writeToSheet(arg, rows)

  if (process.argv[3] === 'separado') {
    await runSeparado(rows, year, month, filasAnteriores)
  }

  console.log(`=== Listo ===`)
}

main().catch(err => {
  console.error('❌ Error:', err.message)
  process.exit(1)
})
