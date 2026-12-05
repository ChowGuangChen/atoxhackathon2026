import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Zoom only opens apps whose pages send these security headers. Scoped to /zoom so the normal site is unchanged.
  async headers() {
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://appssdk.zoom.us https://cdn.jsdelivr.net" +
        (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""), // React dev mode needs eval
      "connect-src 'self' https: wss: blob: data:", // LiveKit, MediaPipe model, Hi3D downloads
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob:",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "frame-ancestors https://*.zoom.us https://*.zoomdev.us",
    ].join("; ");
    return [
      {
        source: "/zoom",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
