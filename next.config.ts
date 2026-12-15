import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El lector de PDF del clon (sincronización con Drive) se carga tal cual en el servidor, sin empaquetar.
  serverExternalPackages: ["unpdf"],
  experimental: {
    // Permite subir documentos de texto para el conocimiento del clon de Erik (hasta ~5 MB).
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
