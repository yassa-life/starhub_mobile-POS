import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Star Hub POS", short_name: "Star Hub", start_url: "/pos", display: "standalone",
    background_color: "#f3f5f8", theme_color: "#0f766e",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] };
}
