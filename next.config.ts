import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Prevent workspace root auto-detection from picking a parent lockfile.
  outputFileTracingRoot: __dirname,
  // Keep recent admin navigations in the client router cache (back/forward feels instant).
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
    optimizePackageImports: ["recharts"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "static.wixstatic.com", pathname: "/**" },
    ],
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
