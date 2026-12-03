import type { MetadataRoute } from "next";

// Lets students add the board to their phone's home screen ("Install app" / "Add to Home Screen").
// Static: exported as /manifest.webmanifest at build time.
export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return {
    name: "internstack · Student tech jobs",
    short_name: "internstack",
    description: "Werkstudent, internship and thesis positions in AI, data and software in Germany and at global companies, updated daily.",
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    background_color: "#f8f5ee",
    theme_color: "#252523",
    icons: [
      { src: `${base}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${base}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
