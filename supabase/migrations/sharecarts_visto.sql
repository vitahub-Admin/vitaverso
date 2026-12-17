-- Cuándo abrió el paciente la página de su protocolo (pro.vitahub.mx/cart/<slug>).
-- Lo llena /api/protocolo/visto, que llama la propia página al cargar y al tocar "Comprar".
ALTER TABLE sharecarts
  ADD COLUMN IF NOT EXISTS visto_at         timestamptz,   -- primera vez que la abrió
  ADD COLUMN IF NOT EXISTS visto_ultimo_at  timestamptz,   -- última vez
  ADD COLUMN IF NOT EXISTS visto_n          integer NOT NULL DEFAULT 0,  -- visitas (una por cada 30 min)
  ADD COLUMN IF NOT EXISTS comprar_clic_at  timestamptz;   -- primera vez que tocó "Comprar mi protocolo"
