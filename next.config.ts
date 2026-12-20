import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Old addresses from before the dashboard was flattened; query strings carry over.
  async redirects() {
    return [
      { source: "/admin", destination: "/upload", permanent: true },
      { source: "/admin/:path*", destination: "/:path*", permanent: true },
      { source: "/reports/gold-scoring/:token", destination: "/gold-scoring", permanent: true },
      { source: "/login", destination: "/experiments", permanent: true },
      { source: "/access", destination: "/experiments", permanent: true },
    ];
  },
};

export default nextConfig;
