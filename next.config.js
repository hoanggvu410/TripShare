/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Yjs guards against loading multiple constructor copies in one process.
  // Keep one Node resolution across Server Components and Route Handlers.
  serverExternalPackages: ["yjs"],
};

module.exports = nextConfig;
