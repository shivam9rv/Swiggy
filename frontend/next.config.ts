import type { NextConfig } from "next";

function backendUrl() {
  if (process.env.API_INTERNAL_URL) return process.env.API_INTERNAL_URL.replace(/\/$/, "");
  if (process.env.BACKEND_HOST) {
    const host = process.env.BACKEND_HOST.replace(/^https?:\/\//, "").replace(/\/$/, "");
    return `https://${host}`;
  }
  return "http://127.0.0.1:8000";
}

const backend = backendUrl();

const nextConfig: NextConfig = {
  output: "standalone",
  images: { remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }] },
  async rewrites() {
    // HTTP API and upload traffic is proxied by route handlers so BACKEND_HOST
    // is read at runtime. next.config rewrites are frozen at build time.
    return [{ source: "/ws/:path*", destination: `${backend}/ws/:path*` }];
  },
};

export default nextConfig;
