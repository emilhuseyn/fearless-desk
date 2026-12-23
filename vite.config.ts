import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

export function gridDevPlugin(path = resolve(".grid/tendencies.json")): Plugin {
  return {
    name: "local-grid-tendencies",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] !== "/grid/tendencies.json") return next();
        if (request.method !== "GET" && request.method !== "HEAD") {
          response.writeHead(405, { Allow: "GET, HEAD" }).end();
          return;
        }
        readFile(path).then((data) => {
          response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
          response.end(request.method === "HEAD" ? undefined : data);
        }).catch(() => response.writeHead(404).end());
      });
    },
  };
}

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [gridDevPlugin()],
  test: { globals: true, environment: "node", include: ["tests/**/*.test.ts"] },
});
