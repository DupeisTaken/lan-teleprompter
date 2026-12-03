#!/usr/bin/env node
import {
  createTeleprompterServer,
  type TeleprompterServerInstance,
} from "./app.js";
import { isRunningInSea } from "./assets.js";
import { openUrlInBrowser } from "./browser.js";
import { getAppVersion, parseCliArgs } from "./cli.js";
import { getLanNetworkInfo } from "./network.js";

const MAX_PORT_FALLBACK_ATTEMPTS = 10;

async function startWithPortFallback(
  server: TeleprompterServerInstance,
  requestedPort: number,
  allowFallback: boolean,
): Promise<{ port: number; host: string; shiftedFromPort: number | null }> {
  const maxAttempts =
    allowFallback && requestedPort > 0 ? MAX_PORT_FALLBACK_ATTEMPTS : 0;

  for (let offset = 0; offset <= maxAttempts; offset += 1) {
    const candidatePort = requestedPort + offset;
    if (candidatePort > 65535) {
      break;
    }

    try {
      const bound = await server.start(candidatePort);
      return {
        ...bound,
        shiftedFromPort: offset > 0 ? requestedPort : null,
      };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "EADDRINUSE" && offset < maxAttempts) {
        continue;
      }
      throw error;
    }
  }

  const err = new Error(
    `No available port found near ${requestedPort}.`,
  ) as NodeJS.ErrnoException;
  err.code = "EADDRINUSE";
  throw err;
}

function formatStartupError(
  error: unknown,
  port: number,
  host: string,
): string {
  const err = error as NodeJS.ErrnoException | undefined;
  if (err?.code === "EADDRINUSE") {
    return `Port ${port} is already in use on ${host}. Choose another port with --port <number>.`;
  }
  if (err?.code === "EACCES") {
    return `Permission denied binding to ${host}:${port}. Try a port above 1024 with --port <number>.`;
  }
  if (err?.code === "EADDRNOTAVAIL") {
    return `Cannot bind to host "${host}". Check --host or use 0.0.0.0 for all interfaces.`;
  }
  return error instanceof Error ? error.message : String(error);
}

async function main() {
  const isStandalone = isRunningInSea();
  const version = getAppVersion();
  const parsed = parseCliArgs(process.argv.slice(2), process.env, {
    isStandalone,
    version,
  });

  if (parsed.kind === "help") {
    console.log(parsed.text);
    process.exit(0);
  }

  if (parsed.kind === "version") {
    console.log(parsed.text);
    process.exit(0);
  }

  if (parsed.kind === "error") {
    console.error(`Error: ${parsed.message}`);
    process.exit(1);
  }

  const { config } = parsed;

  const server = await createTeleprompterServer({
    port: config.port,
    host: config.host,
    dataFilePath: config.dataFilePath,
  });

  let bound: { port: number; host: string; shiftedFromPort: number | null };
  try {
    bound = await startWithPortFallback(
      server,
      config.port,
      !config.explicitPort,
    );
  } catch (error) {
    console.error(
      `Failed to start LAN Teleprompter Studio: ${formatStartupError(error, config.port, config.host)}`,
    );
    process.exit(1);
  }

  const localStudioUrl = `http://localhost:${bound.port}/`;
  const localDisplayUrl = `http://localhost:${bound.port}/display`;
  const network = getLanNetworkInfo(bound.port);

  console.log("");
  console.log(`  LAN Teleprompter Studio v${version}`);
  console.log("  ────────────────────────────────────");
  if (bound.shiftedFromPort !== null) {
    console.log(
      `  Note: Port ${bound.shiftedFromPort} was busy; using port ${bound.port} instead.`,
    );
    console.log("");
  }
  console.log(`  Local Studio:   ${localStudioUrl}`);
  console.log(`  Local Display:  ${localDisplayUrl}`);
  if (network.addresses.length > 0) {
    console.log("");
    console.log("  LAN Devices (same Wi-Fi / Ethernet):");
    for (const addr of network.addresses) {
      console.log(
        `    [${addr.interfaceName}] Studio:  ${addr.studioUrl}  |  Display: ${addr.displayUrl}`,
      );
    }
  }
  console.log("");
  console.log(`  Drafts & state: ${config.dataFilePath}`);
  console.log('  Tip: Click "LAN Connect" in Studio for scannable QR codes.');
  console.log("  Press Ctrl+C to stop.");
  console.log("");

  if (config.openBrowser) {
    openUrlInBrowser(localStudioUrl);
  }

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await server.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void main();
