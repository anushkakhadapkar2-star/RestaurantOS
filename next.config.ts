import type { NextConfig } from "next";

const surface = process.env.APP_SURFACE === "admin" ? "admin" : "customer";

const nextConfig: NextConfig = {
  distDir: surface === "admin" ? ".next-admin" : ".next-customer",
  output: "standalone",
  poweredByHeader: false,
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  experimental: {
    turbopackPluginRuntimeStrategy: "forceWorkerThreads",
  },
  images: {
    localPatterns: [
      { pathname: "/images/**" },
      { pathname: "/uploads/**" },
      { pathname: "/api/v1/media/**" },
    ],
  },
};

export default nextConfig;
