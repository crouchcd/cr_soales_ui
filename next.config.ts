import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Old addresses from before the dashboard was flattened; query strings carry over.
  async redirects() {
    return [
      { source: "/admin", destination: "/upload", permanent: false },
      { source: "/admin/:path*", destination: "/:path*", permanent: false },
      { source: "/reports/gold-scoring/:token", destination: "/gold-scoring", permanent: false },
      { source: "/login", destination: "/experiments", permanent: false },
      { source: "/access", destination: "/experiments", permanent: false },
    ];
  },
};

export default nextConfig;
