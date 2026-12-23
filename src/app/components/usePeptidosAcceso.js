"use client";

import { useEffect, useState } from "react";

/**
 * ¿Este profesional está en la whitelist de péptidos? (consulta /api/pro/peptidos/acceso)
 * Devuelve { cargando, acceso }. El permiso real se valida en el servidor; esto solo decide qué se muestra.
 */
export function usePeptidosAcceso(pathname) {
  const [estado, setEstado] = useState({ cargando: true, acceso: false });
  useEffect(() => {
    let vivo = true;
    fetch("/api/pro/peptidos/acceso")
      .then((r) => r.json())
      .then((d) => vivo && setEstado({ cargando: false, acceso: Boolean(d?.acceso) }))
      .catch(() => vivo && setEstado({ cargando: false, acceso: false }));
    return () => { vivo = false; };
  }, [pathname]);
  return estado;
}
