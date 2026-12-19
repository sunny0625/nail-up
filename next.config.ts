import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Feature Spec 03, task 17.11: user-approved defence in depth for /contact only.
  // The exact path is matched, so no other route receives this header.
  async headers() {
    return [
      {
        source: "/contact",
        headers: [{ key: "Content-Security-Policy", value: "form-action 'none'" }],
      },
    ];
  },
};

export default nextConfig;
