// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The server cache (lib/serverCache.ts) is runtime data, never part of a deployment.
  outputFileTracingExcludes: { "*": ["data/cache/**", "data/filings/**"] },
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
