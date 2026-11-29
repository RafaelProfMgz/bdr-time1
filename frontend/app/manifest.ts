import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Traço: histórico de obras para orçamento",
    short_name: "Traço",
    description: "O Traço não orça a obra. Ele entrega o histórico para o orçamentista orçar mais rápido.",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#F4F4F3",
    theme_color: "#FFFFFF",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icone-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Planejar orçamento", short_name: "Planejar", url: "/projetar", icons: [{ src: "/icons/icone-192.png", sizes: "192x192" }] },
      { name: "Orçamentos", url: "/orcamentos", icons: [{ src: "/icons/icone-192.png", sizes: "192x192" }] },
    ],
  };
}
