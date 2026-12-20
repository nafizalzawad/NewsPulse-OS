import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: false,
  transpilePackages: [
    "@newspulse/shared-contracts",
    "@newspulse/design-tokens",
    "@newspulse/ad-decision-engine",
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.r2.dev",
      },
      {
        protocol: "https",
        hostname: "**.newspulse.dev",
      },
    ],
  },
};

export default nextConfig;
