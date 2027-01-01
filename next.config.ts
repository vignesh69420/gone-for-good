import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite ships a WebAssembly Postgres that must be loaded from node_modules, not bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "@future-agi/omega-core"],
  typescript: { ignoreBuildErrors: false },
};

export default config;
