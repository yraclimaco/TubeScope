import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // Thumbnails come straight from YouTube's image server, already the right size (320x180).
  // Vercel's optimizer only enlarged them, and used up its monthly allowance doing so.
  images: { unoptimized: true },
};

export default config;
