import fs from "node:fs";
import path from "node:path";
import * as sea from "node:sea";
import { fileURLToPath } from "node:url";

export interface EmbeddedClientAsset {
  content: Buffer;
  contentType: string;
  cacheControl: string;
}

export const SEA_CLIENT_MANIFEST_KEY = "client-manifest.json";
export const SEA_CLIENT_ASSET_PREFIX = "client/";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

export function getContentTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return CONTENT_TYPES[ext] ?? "application/octet-stream";
}

export function getCacheControlForClientPath(urlPath: string): string {
  if (urlPath === "/index.html" || urlPath === "/") {
    return "no-cache";
  }
  if (urlPath.startsWith("/assets/")) {
    return "public, max-age=31536000, immutable";
  }
  return "public, max-age=3600";
}

export function isRunningInSea(): boolean {
  try {
    return typeof sea.isSea === "function" && sea.isSea();
  } catch {
    return false;
  }
}

export function loadEmbeddedSeaAssets(): ReadonlyMap<
  string,
  EmbeddedClientAsset
> | null {
  if (!isRunningInSea()) {
    return null;
  }

  try {
    const rawManifest = sea.getAsset(SEA_CLIENT_MANIFEST_KEY, "utf-8");
    const keys = JSON.parse(rawManifest) as unknown;
    if (!Array.isArray(keys)) {
      return null;
    }

    const assets = new Map<string, EmbeddedClientAsset>();
    for (const key of keys) {
      if (typeof key !== "string" || !key.startsWith(SEA_CLIENT_ASSET_PREFIX)) {
        continue;
      }
      const relativePosix = key.slice(SEA_CLIENT_ASSET_PREFIX.length);
      if (!relativePosix) {
        continue;
      }
      const urlPath = `/${relativePosix.replace(/^\/+/, "")}`;
      const content = Buffer.from(sea.getAsset(key));
      assets.set(urlPath, {
        content,
        contentType: getContentTypeForPath(urlPath),
        cacheControl: getCacheControlForClientPath(urlPath),
      });
    }

    return assets.has("/index.html") ? assets : null;
  } catch {
    return null;
  }
}

function getCurrentModuleDir(): string | null {
  try {
    if (typeof import.meta?.url === "string" && import.meta.url.length > 0) {
      return path.dirname(fileURLToPath(import.meta.url));
    }
  } catch {
    // Bundled CJS (e.g. Node SEA) does not provide a file URL in import.meta.url.
  }
  return null;
}

export function resolveClientDistDir(
  explicitDir?: string,
  options?: { moduleDir?: string | null; cwd?: string },
): string {
  const cwd = options?.cwd ?? process.cwd();
  if (explicitDir) {
    return path.resolve(cwd, explicitDir);
  }

  const moduleDir =
    options?.moduleDir !== undefined
      ? options.moduleDir
      : getCurrentModuleDir();

  const candidates: string[] = [];
  if (moduleDir) {
    // Compiled package layout: dist/server/server/assets.js -> dist/client
    candidates.push(path.resolve(moduleDir, "../../client"));
    // Source checkout layout: src/server/assets.ts -> dist/client
    candidates.push(path.resolve(moduleDir, "../../dist/client"));
  }
  candidates.push(path.resolve(cwd, "dist", "client"));

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "index.html"))) {
      return candidate;
    }
  }

  return candidates[0] ?? path.resolve(cwd, "dist", "client");
}
