import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// Vite config for the NeighborOps React PWA.
//
// Key wiring:
// - "aws-blocks" alias resolves to the local workspace client (client.js),
//   so `import { api } from "aws-blocks"` works identically in dev and build.
// - The dev server runs on port 3100; the Blocks dev server at 3001 proxies
//   all non-API traffic here, so the browser always hits localhost:3001.
// - /aws-blocks/* requests are proxied back to the Blocks API server so Vite
//   does not intercept them when the frontend dev server is accessed directly.

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "aws-blocks": resolve(import.meta.dirname, "aws-blocks/client.js"),
    },
  },
  server: {
    port: 3100,
    proxy: {
      "^/aws-blocks/api(?:/|$)": {
        target: "http://localhost:3001",
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
  },
});
