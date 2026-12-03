import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Permite subir documentos de texto para el conocimiento del clon de Erik (hasta ~5 MB).
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
