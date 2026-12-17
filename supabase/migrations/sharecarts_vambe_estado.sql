-- Estado del WhatsApp que se manda por Vambe con cada protocolo (sharecarts).
-- Lo llena el cron /api/crons/vambe-estado y la ruta /api/protocolo/estado-envio.
-- Estados: enviado | entregado | leido | fallo   (null = no se mandó por Vambe)
ALTER TABLE sharecarts
  ADD COLUMN IF NOT EXISTS vambe_estado        text,
  ADD COLUMN IF NOT EXISTS vambe_entregado_at  timestamptz,
  ADD COLUMN IF NOT EXISTS vambe_leido_at      timestamptz,
  ADD COLUMN IF NOT EXISTS vambe_motivo        text;

CREATE INDEX IF NOT EXISTS sharecarts_vambe_estado_idx ON sharecarts (vambe_estado) WHERE vambe_estado IS NOT NULL;
