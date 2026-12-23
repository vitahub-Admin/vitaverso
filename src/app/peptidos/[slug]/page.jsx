"use client";

import { useEffect, useState, use } from "react";
import { useRouter } from "next/navigation";
import { usePeptidosAcceso } from "../../components/usePeptidosAcceso";
import FichaPeptido from "../FichaPeptido";
import { guardarItemEnProtocolo, quitarDelProtocoloLocal, leerCarritoLocal, clavePeptido } from "@/lib/carritoLocal";

/**
 * La ficha como página propia, para los links directos (los de Vita, los del menú lateral y los
 * que se copian). La misma ficha vive como vista dentro del armador; acá lo único distinto es de
 * dónde sale el péptido y a dónde va el que se agrega: al localStorage que el armador lee al
 * montarse, y después se navega hasta allá.
 */
export default function PeptidoPage({ params }) {
  const { slug } = use(params);
  const router = useRouter();
  const { cargando, acceso } = usePeptidosAcceso(`/peptidos/${slug}`);
  const [p, setP] = useState(undefined); // undefined = cargando, null = no existe
  const [cartItem, setCartItem] = useState(null);

  useEffect(() => { if (!cargando && !acceso) router.replace("/home"); }, [cargando, acceso, router]);
  useEffect(() => {
    if (!acceso) return;
    fetch(`/api/pro/peptidos/${slug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setP(d?.peptido ?? null))
      .catch(() => setP(null));
    setCartItem(leerCarritoLocal().find((i) => i.variant_id === clavePeptido(slug)) || null);
  }, [acceso, slug]);

  if (cargando || !acceso) return null;

  if (!p) {
    return (
      <div className="flex-1 overflow-y-auto bg-[#F7F9FB]">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-6">
          <p className="text-sm text-[#8AAAB8] leading-relaxed">
            {p === undefined ? "Cargando…" : "No encontramos este péptido."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <FichaPeptido
        key={p.slug}
        peptido={p}
        cartItem={cartItem}
        backLabel="Péptidos"
        onBack={() => router.push("/peptidos")}
        onVerProtocolo={() => router.push("/armador-carritos")}
        onQuitar={(vid) => { quitarDelProtocoloLocal(vid); setCartItem(null); }}
        onAgregar={(item) => {
          // Acá no hay estado del armador que tocar: el ítem, con su pauta, se deja en el
          // localStorage y se navega al armador, que lo lee al montarse.
          if (guardarItemEnProtocolo(item) === "error") return "error";
          router.push("/armador-carritos");
        }}
      />
    </div>
  );
}
