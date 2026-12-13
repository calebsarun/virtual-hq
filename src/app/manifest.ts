import type { MetadataRoute } from "next";

/** Web app manifest: lets Chrome / Edge install Virtual HQ as a desktop app with its own window. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Virtual HQ",
    short_name: "Virtual HQ",
    description: "A 3D operating system for running AI-powered businesses.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    background_color: "#07070a",
    theme_color: "#07070a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
