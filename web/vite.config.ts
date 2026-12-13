/// <reference types="vitest/config" />
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// The api has no CORS on purpose: in dev every api path is proxied so the
// browser sees one origin, the same way it does when the build is embedded.
const api = process.env.API_URL ?? "http://localhost:8080";
const proxied = ["/v1", "/healthz", "/readyz", "/docs", "/swagger", "/openapi.yaml"];

export default defineConfig({
  plugins: [svelte()],
  // Tests run in jsdom: pick svelte's browser build, not the server one.
  resolve: process.env.VITEST ? { conditions: ["browser"] } : undefined,
  server: {
    proxy: Object.fromEntries(proxied.map((p) => [p, { target: api, changeOrigin: true }])),
  },
  build: {
    outDir: "../internal/web/dist",
    emptyOutDir: true,
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.ts"],
  },
});
