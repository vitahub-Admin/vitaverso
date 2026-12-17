-- Cuándo y por dónde salió un protocolo del armador hacia el paciente.
--   compartido_via: 'vambe' (WhatsApp automático) | 'whatsapp_personal' (tocó abrir WhatsApp) | 'copiar_link'
-- Es una intención (tocó el botón), no una confirmación; la confirmación llega con entregado/leído/visto.
-- Solo se guarda la PRIMERA vez.
ALTER TABLE sharecarts
  ADD COLUMN IF NOT EXISTS compartido_at   timestamptz,
  ADD COLUMN IF NOT EXISTS compartido_via  text;
