// next.config.js is CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withSentryConfig } = require("@sentry/nextjs/config");

// Minimal security headers (M9-B4). A full script/style CSP is out of scope until it can be
// tested against Leaflet, Liveblocks and Auth.js; `frame-ancestors` alone blocks clickjacking.
// HSTS is left to Vercel, which sets it on HTTPS domains.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
];

/** Lấy tên máy chủ của kho ảnh từ token Blob (mã kho là phần công khai của mọi URL ảnh). */
function photoImageHost(token) {
  const storeId = /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(token ?? "")?.[1];
  return storeId ? `${storeId.toLowerCase()}.public.blob.vercel-storage.com` : "";
}

const photoHost = photoImageHost(process.env.BLOB_READ_WRITE_TOKEN);

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Plan 39 J-D7: src/app/global-not-found.tsx serves URLs that match no route, because the root
  // layout lives under the dynamic [lang] segment.
  experimental: { globalNotFound: true },
  // Yjs guards against loading multiple constructor copies in one process.
  // Keep one Node resolution across Server Components and Route Handlers.
  serverExternalPackages: ["yjs"],
  // Plan 41 L22: members' photos are resized by Vercel; every other picture in the app is already
  // small and stays unoptimized. Exactly our own Blob store, so nobody else can spend the quota.
  env: { PHOTO_IMAGE_HOST: photoHost },
  images: {
    remotePatterns: photoHost
      ? [{ protocol: "https", hostname: photoHost, port: "", pathname: "/trips/**", search: "" }]
      : [],
    // Few widths: each one is a transformation of the free monthly quota. Photos are ≤ 1600 px.
    deviceSizes: [640, 1080, 1600],
    imageSizes: [320],
    maximumRedirects: 0,
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Plan 40 K4: the browser must always ask for a new worker, never reuse a cached one.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

// M9-B3: org and project slugs are not secrets. SENTRY_AUTH_TOKEN (Vercel, Production) lets the
// build upload source maps; without it the build still succeeds and simply skips the upload.
module.exports = withSentryConfig(nextConfig, {
  org: "neu-vg",
  project: "tripshare",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});
