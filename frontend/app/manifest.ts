import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Luma Rewards",
    short_name: "Luma",
    description: "Tarjetas de fidelidad y recompensas",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f1e7",
    theme_color: "#173f35",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }]
  };
}
