import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function resolveBinaryPath(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--binary" && argv[i + 1]) {
      return path.resolve(root, argv[i + 1]);
    }
  }
  const ext = process.platform === "win32" ? ".exe" : "";
  return path.join(
    root,
    "dist",
    "standalone",
    `lan-teleprompter-${process.platform}-${process.arch}${ext}`,
  );
}

async function waitForPort(child, timeoutMs = 15000) {
  let stdout = "";
  let stderr = "";

  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `Timed out waiting for standalone binary startup.\nstdout:\n${stdout}\nstderr:\n${stderr}`,
        ),
      );
    }, timeoutMs);

    const onExit = (code, signal) => {
      clearTimeout(timer);
      reject(
        new Error(
          `Standalone binary exited before ready (code=${code}, signal=${signal}).\nstdout:\n${stdout}\nstderr:\n${stderr}`,
        ),
      );
    };

    child.once("exit", onExit);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf-8");
      const match = stdout.match(/Local Studio:\s+http:\/\/localhost:(\d+)\//);
      if (match) {
        clearTimeout(timer);
        child.off("exit", onExit);
        resolve(Number(match[1]));
      }
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf-8");
    });
  });
}

async function terminateProcess(child) {
  if (child.exitCode !== null || child.killed) {
    return;
  }

  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5000);

    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });

    child.kill("SIGTERM");
  });
}

async function readBinaryVersionWithRetry(binaryPath, cwd) {
  const retryableCodes = new Set(["UNKNOWN", "EBUSY", "ETXTBSY", "EACCES"]);
  const maxAttempts = 20;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return execFileSync(binaryPath, ["--version"], {
        cwd,
        encoding: "utf-8",
      }).trim();
    } catch (error) {
      const code = error && typeof error === "object" ? error.code : undefined;
      if (attempt < maxAttempts && retryableCodes.has(code)) {
        // Freshly written executables on Windows may be transiently locked by antivirus scanning.
        await new Promise((resolve) => setTimeout(resolve, 500));
        continue;
      }
      throw error;
    }
  }

  throw new Error("Exhausted retries reading standalone binary version.");
}

async function main() {
  const binaryPath = resolveBinaryPath(process.argv.slice(2));
  await fs.access(binaryPath);

  const pkg = JSON.parse(
    await fs.readFile(path.join(root, "package.json"), "utf-8"),
  );

  // Run outside the repository so dist/client is definitely NOT on disk in cwd.
  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "lan-teleprompter-sea-smoke-"),
  );
  const dataFilePath = path.join(tmpDir, "studio-state.json");

  let child = null;
  try {
    const versionOut = await readBinaryVersionWithRetry(binaryPath, tmpDir);
    if (versionOut !== pkg.version) {
      throw new Error(
        `--version returned "${versionOut}", expected "${pkg.version}"`,
      );
    }

    child = spawn(
      binaryPath,
      [
        "--port",
        "0",
        "--host",
        "127.0.0.1",
        "--no-open",
        "--data",
        dataFilePath,
      ],
      {
        cwd: tmpDir,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    const port = await waitForPort(child);
    const baseUrl = `http://127.0.0.1:${port}`;

    const healthRes = await fetch(`${baseUrl}/api/health`);
    if (!healthRes.ok) {
      throw new Error(`/api/health returned HTTP ${healthRes.status}`);
    }
    const health = await healthRes.json();
    if (!health.ok) {
      throw new Error("/api/health did not return ok: true");
    }

    const stateRes = await fetch(`${baseUrl}/api/state`);
    if (!stateRes.ok) {
      throw new Error(`/api/state returned HTTP ${stateRes.status}`);
    }
    const state = await stateRes.json();
    if (!Array.isArray(state.drafts) || state.drafts.length === 0) {
      throw new Error("/api/state did not include starter drafts");
    }

    const indexRes = await fetch(`${baseUrl}/`);
    if (!indexRes.ok) {
      throw new Error(`/ returned HTTP ${indexRes.status}`);
    }
    const indexHtml = await indexRes.text();
    if (!indexHtml.includes('<div id="root">')) {
      throw new Error("/ did not return the embedded client SPA shell");
    }

    const assetMatch = indexHtml.match(/(?:src|href)="(\/assets\/[^"]+)"/);
    if (!assetMatch) {
      throw new Error("Could not find an embedded /assets/* URL in index.html");
    }
    const assetUrl = `${baseUrl}${assetMatch[1]}`;
    const assetRes = await fetch(assetUrl);
    if (!assetRes.ok) {
      throw new Error(
        `Embedded asset ${assetMatch[1]} returned ${assetRes.status}`,
      );
    }
    const assetBytes = await assetRes.arrayBuffer();
    if (assetBytes.byteLength === 0) {
      throw new Error(`Embedded asset ${assetMatch[1]} was empty`);
    }

    const displayRes = await fetch(`${baseUrl}/display`);
    if (!displayRes.ok) {
      throw new Error(`/display returned HTTP ${displayRes.status}`);
    }
    const displayHtml = await displayRes.text();
    if (!displayHtml.includes('<div id="root">')) {
      throw new Error(
        "/display did not serve SPA fallback from embedded assets",
      );
    }

    await fs.access(dataFilePath);

    console.log(
      `Standalone binary smoke check passed on 127.0.0.1:${port} (version ${versionOut}, embedded asset ${assetMatch[1]}).`,
    );
  } finally {
    if (child) {
      await terminateProcess(child);
    }
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("Standalone binary smoke check failed:", error);
  process.exit(1);
});
