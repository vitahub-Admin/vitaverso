/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "cdn.shopify.com" },
      { protocol: "https", hostname: "img.youtube.com" },
    ],
  },
  // cart.vitahub.mx/<slug> es la página del protocolo del paciente (src/app/protocolo-paciente).
  // La portada y cualquier otra ruta de ese dominio caen en la misma ruta y devuelven una
  // página en blanco, como el placeholder que había.
  async rewrites() {
    const enCart = [{ type: "host", value: "cart.vitahub.mx" }];
    return {
      beforeFiles: [
        { source: "/", has: enCart, destination: "/protocolo-paciente/_" },
        { source: "/:slug", has: enCart, destination: "/protocolo-paciente/:slug" },
        // El link principal: pro.vitahub.mx/cart/<slug>
        { source: "/cart/:slug", destination: "/protocolo-paciente/:slug" },
        // /profesionales es la landing estática de public/landing (la de la portada "/" queda como estaba)
        { source: "/profesionales", destination: "/landing/index.html" },
      ],
    };
  },
  async headers() {
    return [
      {
        // Permite que /book/* sea embebido en iframe desde vitahub.mx
        source: "/book/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self' https://vitahub.mx",
          },
          // X-Frame-Options no soporta múltiples dominios, CSP es el estándar actual
          { key: "X-Frame-Options", value: "" },
        ],
      },
    ];
  },
};

export default nextConfig;
