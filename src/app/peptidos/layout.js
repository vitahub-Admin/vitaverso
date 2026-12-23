// Las páginas de péptidos son "use client" y no pueden exportar metadata: este layout existe
// solo para marcarlas noindex. Las rutas responden 200 (el acceso se valida en el cliente y en
// la API), así que sin esto un buscador podría indexar la URL aunque nunca vea el contenido.
export const metadata = {
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default function PeptidosLayout({ children }) {
  return children;
}
