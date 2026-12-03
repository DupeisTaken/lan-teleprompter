import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createTeleprompterServer,
  type TeleprompterServerInstance,
} from "../../src/server/app.js";
import {
  getCacheControlForClientPath,
  getContentTypeForPath,
  resolveClientDistDir,
  type EmbeddedClientAsset,
} from "../../src/server/assets.js";

let server: TeleprompterServerInstance | null = null;
const tempDirs: string[] = [];

afterEach(async () => {
  if (server) {
    await server.stop();
    server = null;
  }
  await Promise.all(
    tempDirs
      .splice(0)
      .map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe("Client asset resolution and embedded serving", () => {
  it("maps file extensions and cache headers accurately", () => {
    expect(getContentTypeForPath("/index.html")).toBe(
      "text/html; charset=utf-8",
    );
    expect(getContentTypeForPath("/assets/app.js")).toBe(
      "text/javascript; charset=utf-8",
    );
    expect(getContentTypeForPath("/assets/font.woff2")).toBe("font/woff2");
    expect(getContentTypeForPath("/assets/unknown.bin")).toBe(
      "application/octet-stream",
    );

    expect(getCacheControlForClientPath("/index.html")).toBe("no-cache");
    expect(getCacheControlForClientPath("/assets/app-123.js")).toBe(
      "public, max-age=31536000, immutable",
    );
  });

  it("resolves dist/client relative to the compiled server module even when cwd is elsewhere", async () => {
    const fakePkgRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "lan-teleprompter-pkg-"),
    );
    const unrelatedCwd = await fs.mkdtemp(
      path.join(os.tmpdir(), "lan-teleprompter-cwd-"),
    );
    tempDirs.push(fakePkgRoot, unrelatedCwd);

    const moduleDir = path.join(fakePkgRoot, "dist", "server", "server");
    const clientDir = path.join(fakePkgRoot, "dist", "client");
    await fs.mkdir(moduleDir, { recursive: true });
    await fs.mkdir(clientDir, { recursive: true });
    await fs.writeFile(
      path.join(clientDir, "index.html"),
      '<div id="root"></div>',
    );

    const resolved = resolveClientDistDir(undefined, {
      moduleDir,
      cwd: unrelatedCwd,
    });
    expect(resolved).toBe(clientDir);
  });

  it("serves embedded static assets, SPA routes, and 404s for missing /assets/* files", async () => {
    const dir = await fs.mkdtemp(
      path.join(os.tmpdir(), "lan-teleprompter-emb-"),
    );
    tempDirs.push(dir);

    const htmlBody =
      '<!doctype html><html><body><div id="root"></div><script src="/assets/main.js"></script></body></html>';
    const jsBody = 'console.log("embedded");';
    const embeddedAssets = new Map<string, EmbeddedClientAsset>([
      [
        "/index.html",
        {
          content: Buffer.from(htmlBody, "utf-8"),
          contentType: "text/html; charset=utf-8",
          cacheControl: "no-cache",
        },
      ],
      [
        "/assets/main.js",
        {
          content: Buffer.from(jsBody, "utf-8"),
          contentType: "text/javascript; charset=utf-8",
          cacheControl: "public, max-age=31536000, immutable",
        },
      ],
    ]);

    server = await createTeleprompterServer({
      dataFilePath: path.join(dir, "state.json"),
      host: "127.0.0.1",
      port: 0,
      embeddedAssets,
    });
    const { port } = await server.start();
    const baseUrl = `http://127.0.0.1:${port}`;

    const rootRes = await fetch(`${baseUrl}/`);
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers.get("content-type")).toContain("text/html");
    expect(rootRes.headers.get("cache-control")).toBe("no-cache");
    expect(await rootRes.text()).toBe(htmlBody);

    const displayRes = await fetch(`${baseUrl}/display`);
    expect(displayRes.status).toBe(200);
    expect(await displayRes.text()).toBe(htmlBody);

    const jsRes = await fetch(`${baseUrl}/assets/main.js`);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get("content-type")).toContain("text/javascript");
    expect(jsRes.headers.get("cache-control")).toContain("immutable");
    expect(await jsRes.text()).toBe(jsBody);

    const missingAssetRes = await fetch(`${baseUrl}/assets/does-not-exist.js`);
    expect(missingAssetRes.status).toBe(404);

    // API routes remain unaffected
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
  });
});
