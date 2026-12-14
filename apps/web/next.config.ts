import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  transpilePackages: ["@arunika/shared"],
  serverExternalPackages: [
    "@anchor-lang/core",
    "@solana/web3.js",
    "@bonfida/spl-name-service",
    "@solana/spl-token",
    "@privy-io/node",
    "postgres",
  ],
  async redirects() {
    const screens = [
      "home",
      "wallet",
      "settings",
      "contacts",
      "activity",
      "receive",
      "send",
      "gift",
      "invest",
      "patungan",
      "agent",
      "ask",
      "orders",
    ];
    return [
      ...screens.map((page) => ({
        source: "/" + page,
        destination: "/app",
        permanent: false,
      })),
      {
        source: "/patungan/:pool",
        destination: "/app?pool=:pool",
        permanent: false,
      },
      { source: "/invest/:asset", destination: "/app", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://*.privy.io",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};
export default config;
