const nextConfig = {
  reactStrictMode: true,
  swcMinify: false,
  poweredByHeader: false,
  webpack(config) {
    config.resolve.alias = { ...config.resolve.alias, canvas: false, encoding: false, sharp$: false, "onnxruntime-node$": false };
    config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false };
    return config;
  },
  async headers() {
    return [
      {
        source: "/ffmpeg/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]
      },
      {
        source: "/pdf.worker.min.js",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]
      }
    ];
  }
};

export default nextConfig;
