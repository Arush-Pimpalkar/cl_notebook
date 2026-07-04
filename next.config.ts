import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // node:sqlite is a Node built-in; nothing to externalize here yet.
  // Standalone output → a minimal self-contained server for the Docker image.
  output: "standalone",
};

export default nextConfig;
