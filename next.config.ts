import type { NextConfig } from "next";

const filesHost = (() => {
  try {
    return process.env.R2_PUBLIC_URL ? new URL(process.env.R2_PUBLIC_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Netlify's deploy context (production, deploy-preview, branch-deploy), fixed at build time.
  env: { DEPLOY_CONTEXT: process.env.CONTEXT ?? "dev" },
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  outputFileTracingIncludes: { "/**": ["./supabase/schema.sql"] },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.r2.dev" },
      ...(filesHost ? [{ protocol: "https" as const, hostname: filesHost }] : []),
    ],
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
