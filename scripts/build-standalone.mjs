import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import { inject } from "postject";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEA_SENTINEL_FUSE = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2";

function parseArgs(argv) {
  let skipClientBuild = false;
  let outputPath = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--skip-client-build") {
      skipClientBuild = true;
    } else if (arg === "--output" && argv[i + 1]) {
      outputPath = path.resolve(root, argv[i + 1]);
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { skipClientBuild, outputPath };
}

function walkFiles(dir) {
  const results = [];
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        results.push(fullPath);
      }
    }
  }
  return results.sort();
}

function getDefaultBinaryPath() {
  const ext = process.platform === "win32" ? ".exe" : "";
  return path.join(
    root,
    "dist",
    "standalone",
    `lan-teleprompter-${process.platform}-${process.arch}${ext}`,
  );
}

async function main() {
  const { skipClientBuild, outputPath } = parseArgs(process.argv.slice(2));
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf-8"),
  );

  const clientDistDir = path.join(root, "dist", "client");
  const standaloneDir = path.join(root, "dist", "standalone");
  const outputBinaryPath = outputPath ?? getDefaultBinaryPath();

  fs.mkdirSync(standaloneDir, { recursive: true });
  fs.mkdirSync(path.dirname(outputBinaryPath), { recursive: true });

  if (
    !skipClientBuild ||
    !fs.existsSync(path.join(clientDistDir, "index.html"))
  ) {
    console.log("[standalone] Building client bundle...");
    const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
    execFileSync(process.execPath, [viteBin, "build"], {
      cwd: root,
      stdio: "inherit",
    });
  }

  if (!fs.existsSync(path.join(clientDistDir, "index.html"))) {
    throw new Error("Client build failed: dist/client/index.html is missing.");
  }

  console.log("[standalone] Bundling server into single CommonJS module...");
  const seaServerPath = path.join(standaloneDir, "sea-server.cjs");
  await esbuild({
    entryPoints: [path.join(root, "src", "server", "index.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    outfile: seaServerPath,
    define: {
      __LAN_TELEPROMPTER_VERSION__: JSON.stringify(pkg.version),
    },
    logOverride: {
      "empty-import-meta": "silent",
    },
  });

  const clientFiles = walkFiles(clientDistDir);
  const manifestKeys = [];
  const assets = {};

  for (const fullPath of clientFiles) {
    const relPosix = path
      .relative(clientDistDir, fullPath)
      .split(path.sep)
      .join("/");
    const assetKey = `client/${relPosix}`;
    manifestKeys.push(assetKey);
    assets[assetKey] = fullPath;
  }

  const manifestPath = path.join(standaloneDir, "client-manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifestKeys), "utf-8");
  assets["client-manifest.json"] = manifestPath;

  const seaBlobPath = path.join(standaloneDir, "sea-prep.blob");
  const seaConfigPath = path.join(standaloneDir, "sea-config.json");
  const seaConfig = {
    main: seaServerPath,
    output: seaBlobPath,
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: false,
    assets,
  };
  fs.writeFileSync(seaConfigPath, JSON.stringify(seaConfig, null, 2), "utf-8");

  console.log(
    `[standalone] Generating Node SEA blob (${manifestKeys.length} embedded client assets)...`,
  );
  execFileSync(process.execPath, ["--experimental-sea-config", seaConfigPath], {
    cwd: root,
    stdio: "inherit",
  });

  if (fs.existsSync(outputBinaryPath)) {
    fs.unlinkSync(outputBinaryPath);
  }
  fs.copyFileSync(process.execPath, outputBinaryPath);

  if (process.platform !== "win32") {
    fs.chmodSync(outputBinaryPath, 0o755);
  }

  if (process.platform === "darwin") {
    console.log("[standalone] Removing existing macOS signature...");
    execFileSync("codesign", ["--remove-signature", outputBinaryPath], {
      stdio: "inherit",
    });
  }

  console.log("[standalone] Injecting SEA blob into executable...");
  const blobBuffer = fs.readFileSync(seaBlobPath);
  await inject(outputBinaryPath, "NODE_SEA_BLOB", blobBuffer, {
    sentinelFuse: SEA_SENTINEL_FUSE,
    overwrite: true,
    ...(process.platform === "darwin" ? { machoSegmentName: "NODE_SEA" } : {}),
  });

  if (process.platform === "darwin") {
    console.log("[standalone] Applying ad-hoc macOS signature...");
    execFileSync("codesign", ["--sign", "-", outputBinaryPath], {
      stdio: "inherit",
    });
  }

  if (process.platform !== "win32") {
    fs.chmodSync(outputBinaryPath, 0o755);
  }

  const stat = fs.statSync(outputBinaryPath);
  const sizeMiB = (stat.size / (1024 * 1024)).toFixed(1);
  console.log(
    `[standalone] Built ${path.relative(root, outputBinaryPath)} (${sizeMiB} MiB, ${manifestKeys.length} embedded assets).`,
  );
}

main().catch((error) => {
  console.error("[standalone] Build failed:", error);
  process.exit(1);
});
