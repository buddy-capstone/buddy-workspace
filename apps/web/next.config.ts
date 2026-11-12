import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: process.env.BUDDY_CLOUD_SHELL_ORIGIN
    ? [new URL(process.env.BUDDY_CLOUD_SHELL_ORIGIN).hostname]
    : [],
  turbopack: {
    root: path.resolve(__dirname, "../.."),
  },
};

export default nextConfig;
