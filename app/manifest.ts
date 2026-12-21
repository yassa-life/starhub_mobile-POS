import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Star Hub POS", short_name: "Star Hub", start_url: "/pos", display: "standalone",
    background_color: "#f1f5f9", theme_color: "#0f172a", icons: [] };
}
