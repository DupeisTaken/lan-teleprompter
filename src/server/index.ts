import path from "node:path";
import { createTeleprompterServer } from "./app.js";
import { getLanNetworkInfo } from "./network.js";

async function main() {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? "0.0.0.0";
  const dataFilePath = process.env.DATA_FILE
    ? path.resolve(process.env.DATA_FILE)
    : path.resolve(process.cwd(), "data", "studio-state.json");

  const server = await createTeleprompterServer({
    port,
    host,
    dataFilePath,
  });

  const bound = await server.start();
  const network = getLanNetworkInfo(bound.port);

  console.log("");
  console.log("  LAN Teleprompter Studio Server");
  console.log("  ──────────────────────────────");
  console.log(`  Local Studio:   http://localhost:${bound.port}/`);
  console.log(`  Local Display:  http://localhost:${bound.port}/display`);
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

  const shutdown = async () => {
    await server.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void main();
