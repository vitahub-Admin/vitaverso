// services/vambeService.js

const VAMBE_API_URL = 'https://api.vambe.me/api/public';
const VAMBE_PIPELINE_ID = 'e62197d9-4933-4ad9-87d2-64fe03166ef5';

const getHeaders = () => ({
  'Content-Type': 'application/json',
  'x-api-key': process.env.VAMBE_API_KEY,
});

// ─── SHOPIFY: obtener handle de la collection ──────────────────────────────

async function getCollectionHandle(collectionId) {
  if (!collectionId) return null;

  const res = await fetch(
    `https://${process.env.SHOPIFY_STORE}/admin/api/2024-01/collections/${collectionId}.json`,
    {
      headers: {
        'X-Shopify-Access-Token': process.env.SHOPIFY_ACCESS_TOKEN,
      },
    }
  );

  if (!res.ok) {
    console.warn(`[Shopify] No se pudo obtener collection ${collectionId} [${res.status}]`);
    return null;
  }

  const { collection } = await res.json();
  return collection.handle ?? null;
}


// ─── VAMBE: construir URL del chat ─────────────────────────────────────────

export function getVambeUrl(vambeContactId) {
  if (!vambeContactId) return null;
  return `https://app.vambeai.com/pipeline?id=${VAMBE_PIPELINE_ID}&chatContactId=${vambeContactId}`;
}


// ─── VAMBE: upsert afiliado ────────────────────────────────────────────────

export async function upsertAffiliate(affiliate, supabase) {
  // El teléfono es requerido para WhatsApp
  if (!affiliate.phone) {
    console.warn(`[Vambe] Afiliado ${affiliate.id} sin teléfono, se omite upsert`);
    return null;
  }

  // Paso intermedio: obtener store handle desde Shopify
  const storeHandle = await getCollectionHandle(affiliate.shopify_collection_id);

  // Armar body del request
  const body = {
    channel: 'whatsapp',
    channel_phone_number: process.env.VAMBE_CHANNEL_PHONE,
    contact_phone_number: affiliate.phone,
    contact_name: [affiliate.first_name, affiliate.last_name]
      .filter(Boolean)
      .join(' '),
    contact_email: affiliate.email ?? undefined,

// En vambeService.js, la sección custom_field_values queda así:

custom_field_values: [
  { key: 'affiliate_email',     value: affiliate.email },
  { key: 'store_handle',        value: storeHandle },
  { key: 'profession',          value: affiliate.profession },
  { key: 'city',                value: affiliate.city },
  { key: 'state',               value: affiliate.state },
  { key: 'shopify_customer_id', value: String(affiliate.shopify_customer_id) },
].filter(f => f.value != null && f.value !== ''),

    meta_data: {
      source: 'plataforma-afiliados',
      address: affiliate.address ?? null,
      updatedAt: new Date().toISOString(),
    },
  };

  // Llamada a Vambe
  const res = await fetch(`${VAMBE_API_URL}/customer/upsert/info`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw new Error(`[Vambe] upsert failed [${res.status}]: ${JSON.stringify(error)}`);
  }

  const contact = await res.json();

  // Guardar vambe_contact_id en Supabase
  if (supabase) {
    const { error: dbError } = await supabase
      .from('affiliates')
      .update({ vambe_contact_id: contact.id })
      .eq('id', affiliate.id);

    if (dbError) {
      console.error('[Vambe] Error guardando vambe_contact_id:', dbError.message);
    }
  }

  return {
    vambeContactId: contact.id,
    vambeUrl: getVambeUrl(contact.id),
  };
}

// ─── VAMBE: enviar una plantilla de WhatsApp ───────────────────────────────
//
// POST /whatsapp/message/send  { phone, template_name, variables[], contact_name?, from_phone_number? }
// (docs.vambe.me → "Send a template message"). Una plantilla es lo único que WhatsApp deja mandar a
// alguien que no escribió en las últimas 24 h, que es el caso de un paciente nuevo. Las variables
// van en el orden de posición de la plantilla aprobada en Vambe/Meta.
//
// Devuelve lo que responda Vambe (trae messageId cuando el mensaje queda en cola). Lanza error con el
// motivo si Vambe lo rechaza (TEMPLATE_NOT_FOUND, INVALID_PHONE_NUMBER, 429…).
// Estado de un mensaje ya enviado: accepted → sent → delivered → read, o failed con `failedReason`.
// Devuelve null si Vambe no lo conoce todavía.
export async function estadoMensajeWhatsApp(messageId) {
  if (!process.env.VAMBE_API_KEY) throw new Error('[Vambe] Falta VAMBE_API_KEY');
  const res = await fetch(`${VAMBE_API_URL}/whatsapp/message/status/${encodeURIComponent(messageId)}`, {
    headers: getHeaders(),
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(`[Vambe] estado falló [${res.status}]: ${JSON.stringify(data)}`);
    e.status = res.status;
    throw e;
  }
  return data;
}

// Explica en español, para el profesional, por qué Vambe/WhatsApp no entregó un mensaje.
export function motivoLegible(texto) {
  const t = String(texto || '').toLowerCase();
  if (/opted out|opt-out|opt out/.test(t))
    return 'No pudimos entregar el mensaje: el número puede ser incorrecto, no tener WhatsApp o no poder recibirlo.';
  if (/undeliverable|no registrado|not registered|incorrect|invalid.*(phone|number)|invalid_phone/.test(t))
    return 'Ese número no parece tener WhatsApp, o no puede recibir mensajes. Revisa que esté bien escrito.';
  if (/24|re-?engagement|window/.test(t))
    return 'WhatsApp no permitió enviar el mensaje a este contacto en este momento.';
  if (/template/.test(t))
    return 'Hubo un problema con la plantilla del mensaje. Avísanos para corregirlo.';
  if (/429|too many|rate/.test(t))
    return 'Se mandaron demasiados mensajes seguidos. Espera un momento.';
  return 'WhatsApp no pudo entregar el mensaje.';
}

export async function enviarPlantillaWhatsApp({ phone, templateName, variables, contactName }) {
  if (!process.env.VAMBE_API_KEY) throw new Error('[Vambe] Falta VAMBE_API_KEY');
  if (!templateName) throw new Error('[Vambe] Falta el nombre de la plantilla');

  const body = {
    phone,
    template_name: templateName,
    variables: (variables || []).map(v => String(v ?? '')),
    // Canal desde el que salen los protocolos; si no se define, el mismo de siempre (VAMBE_CHANNEL_PHONE)
    from_phone_number: process.env.VAMBE_CHANNEL_PHONE_VENTA || process.env.VAMBE_CHANNEL_PHONE || undefined,
    contact_name: contactName || undefined,
    meta_data: { source: 'armador-protocolo' },
  };

  const res = await fetch(`${VAMBE_API_URL}/whatsapp/message/send`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(`[Vambe] envío falló [${res.status}]: ${JSON.stringify(data)}`);
    e.status = res.status;
    e.vambe = data;
    throw e;
  }
  return data;
}
