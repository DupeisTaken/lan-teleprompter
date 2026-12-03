import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  const appModulePath = path.join(root, "dist", "server", "server", "app.js");
  const clientIndexPath = path.join(root, "dist", "client", "index.html");

  await fs.access(appModulePath);
  await fs.access(clientIndexPath);

  const { createTeleprompterServer } = await import(
    pathToFileURL(appModulePath).href
  );

  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "lan-teleprompter-smoke-"),
  );
  const dataFilePath = path.join(tmpDir, "studio-state.json");

  const server = await createTeleprompterServer({
    port: 0,
    host: "127.0.0.1",
    dataFilePath,
    clientDistDir: path.join(root, "dist", "client"),
  });

  try {
    const { port } = await server.start();
    const baseUrl = `http://127.0.0.1:${port}`;

    const healthRes = await fetch(`${baseUrl}/api/health`);
    if (!healthRes.ok) {
      throw new Error(`/api/health returned HTTP ${healthRes.status}`);
    }
    const health = await healthRes.json();
    if (!health.ok) {
      throw new Error(`/api/health payload missing ok: true`);
    }

    const stateRes = await fetch(`${baseUrl}/api/state`);
    if (!stateRes.ok) {
      throw new Error(`/api/state returned HTTP ${stateRes.status}`);
    }
    const state = await stateRes.json();
    if (!Array.isArray(state.drafts) || state.drafts.length === 0) {
      throw new Error(`/api/state did not include starter drafts`);
    }
    if (!Array.isArray(state.speakers) || state.speakers.length === 0) {
      throw new Error(`/api/state did not include starter speakers`);
    }

    const exportRes = await fetch(`${baseUrl}/api/config/export`);
    if (!exportRes.ok) {
      throw new Error(`/api/config/export returned HTTP ${exportRes.status}`);
    }
    const exported = await exportRes.json();
    if (
      exported.format !== "lan-teleprompter-config" ||
      !Array.isArray(exported.speakers) ||
      exported.speakers.length === 0
    ) {
      throw new Error(`/api/config/export returned an unexpected payload`);
    }

    for (const route of ["/", "/display"]) {
      const pageRes = await fetch(`${baseUrl}${route}`);
      if (!pageRes.ok) {
        throw new Error(`${route} returned HTTP ${pageRes.status}`);
      }
      const html = await pageRes.text();
      if (!html.includes('<div id="root">')) {
        throw new Error(`${route} did not serve the built client SPA shell`);
      }
    }

    console.log(
      `Production server smoke check passed on 127.0.0.1:${port} (/api/health, /api/state, /api/config/export, /, /display).`,
    );
  } finally {
    await server.stop();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("Production server smoke check failed:", error);
  process.exit(1);
});
