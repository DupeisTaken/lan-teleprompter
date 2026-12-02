import os from "node:os";
import type {
  NetworkAddressInfo,
  NetworkInfoResponse,
} from "../shared/protocol.js";

function isPrivateLanIpv4(ip: string): boolean {
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("10.")) return true;
  const parts = ip.split(".").map(Number);
  const first = parts[0];
  const second = parts[1];
  return first === 172 && second !== undefined && second >= 16 && second <= 31;
}

export function getLanNetworkInfo(port: number): NetworkInfoResponse {
  const interfaces = os.networkInterfaces();
  const discovered: NetworkAddressInfo[] = [];

  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      discovered.push({
        interfaceName,
        address: entry.address,
        studioUrl: `http://${entry.address}:${port}/`,
        displayUrl: `http://${entry.address}:${port}/display`,
      });
    }
  }

  discovered.sort((a, b) => {
    const aPrivate = isPrivateLanIpv4(a.address) ? 0 : 1;
    const bPrivate = isPrivateLanIpv4(b.address) ? 0 : 1;
    if (aPrivate !== bPrivate) return aPrivate - bPrivate;
    return a.address.localeCompare(b.address);
  });

  return {
    port,
    hostname: os.hostname(),
    addresses: discovered,
  };
}
