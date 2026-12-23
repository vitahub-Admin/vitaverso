"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calculator } from "lucide-react";
import PageHeader from "../components/PageHeader";
import { usePeptidosAcceso } from "../components/usePeptidosAcceso";
import { GridPeptidos } from "./PeptidoCard";
import { leerCarritoLocal, clavePeptido } from "@/lib/carritoLocal";

/**
 * El catálogo como página propia, para el ítem "Péptidos" del menú lateral y para los links
 * directos. El mismo catálogo vive también como pestaña dentro del armador, con el panel del
 * protocolo al lado: las dos vistas comparten tarjeta y agrupado (`PeptidoCard.jsx`).
 */
export default function PeptidosPage() {
  const router = useRouter();
  const { cargando, acceso } = usePeptidosAcceso("/peptidos");
  const [lista, setLista] = useState(null);
  // Los que ya están en el protocolo que se está armando. El carrito del armador vive en el
  // localStorage, así que se lee al montar (en el servidor no existe).
  const [enProtocolo, setEnProtocolo] = useState(() => new Set());

  useEffect(() => { if (!cargando && !acceso) router.replace("/home"); }, [cargando, acceso, router]);
  useEffect(() => {
    if (!acceso) return;
    fetch("/api/pro/peptidos").then((r) => r.json()).then((d) => setLista(d.peptidos ?? [])).catch(() => setLista([]));
    setEnProtocolo(new Set(leerCarritoLocal().map((i) => i.variant_id)));
  }, [acceso]);

  if (cargando || !acceso) return null;

  return (
    <div className="flex-1 overflow-y-auto bg-[#F7F9FB]">
      <PageHeader title="Péptidos" subtitle="Acceso restringido · catálogo en prueba">
        <Link href="/peptidos/calculadora"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-[#2BB9B8] text-[#0D2133] hover:bg-[#26A3A2] transition-colors shrink-0">
          <Calculator size={15} /> Calculadora
        </Link>
      </PageHeader>

      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-6">
        {lista === null && <p className="text-sm text-[#8AAAB8]">Cargando…</p>}
        {lista?.length === 0 && <p className="text-sm text-[#5B7A8C]">Todavía no hay péptidos cargados.</p>}

        <GridPeptidos
          lista={lista}
          enProtocolo={(p) => enProtocolo.has(clavePeptido(p.slug))}
          onAbrir={(p) => router.push(`/peptidos/${p.slug}`)}
        />
      </div>
    </div>
  );
}
