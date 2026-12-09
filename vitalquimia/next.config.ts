import type { NextConfig } from "next";

type RemotePattern = NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]>[number];

// Product photos uploaded from /admin are served from S3 / CloudFront (S3_PUBLIC_URL).
function s3Pattern(): RemotePattern[] {
  const raw = process.env.S3_PUBLIC_URL;
  if (!raw) return [];
  const url = new URL(raw);
  const base = url.pathname.replace(/\/+$/, "");
  const protocol = url.protocol === "http:" ? "http" : "https";
  return [{ protocol, hostname: url.hostname, port: url.port, pathname: `${base}/productos/**` }];
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      ...s3Pattern(),
      // Product photos linked from Google Drive in the catalog sheet
      { protocol: "https", hostname: "lh3.googleusercontent.com", pathname: "/d/**" },
    ],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
