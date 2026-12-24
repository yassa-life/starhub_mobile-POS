import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { id: "/pos", name: "Star Hub POS", short_name: "Star Hub", description: "Sell, print receipts and watch the stock", start_url: "/pos", display: "standalone",
    background_color: "#f3f5f8", theme_color: "#0f766e",
    // all made from app/icon.svg. The star is small enough for Android to cut the square into any shape
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ] };
}
