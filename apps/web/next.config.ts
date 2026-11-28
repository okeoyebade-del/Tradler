import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The end-to-end run builds into its own folder so it never replaces the normal build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  devIndicators: false,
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
