import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The story (/) and the technical report (/technical) replaced the Plain/Expert switch and the
  // old /research address; links shared before then still land on the right page.
  async redirects() {
    return [
      { source: "/", has: [{ type: "query", key: "mode", value: "expert" }], destination: "/technical", permanent: false },
      { source: "/research", destination: "/technical/appendix", permanent: true },
    ];
  },
};

export default nextConfig;
