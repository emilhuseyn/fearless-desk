import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "vite";
import { afterEach, describe, expect, it } from "vitest";
import config, { gridDevPlugin } from "../vite.config";

describe("local GRID development endpoint", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it("serves only the configured local file and returns 404 when it is absent", async () => {
    const dir = await mkdtemp(join(process.cwd(), "grid-test-"));
    dirs.push(dir);
    const path = join(dir, "tendencies.json");
    const server = await createServer({ configFile: false, publicDir: false, plugins: [gridDevPlugin(path)], server: { port: 0 } });
    try {
      await server.listen();
      const base = server.resolvedUrls!.local[0];
      expect((await fetch(`${base}grid/tendencies.json`)).status).toBe(404);
      await writeFile(path, JSON.stringify({ fixture: true }));
      const response = await fetch(`${base}grid/tendencies.json?cache=1`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(await response.json()).toEqual({ fixture: true });
      expect((await fetch(`${base}grid/tendencies.json`, { method: "POST" })).status).toBe(405);
    } finally {
      await server.close();
    }
  });

  it("does not copy any legacy public GRID files into a production build", () => {
    expect(config.publicDir).toBe(false);
    expect(gridDevPlugin("unused").apply).toBe("serve");
  });
});