import { spawn } from "node:child_process";

export interface BrowserLaunchCommand {
  command: string;
  args: string[];
  windowsHide?: boolean;
}

export function getBrowserLaunchCommand(
  rawUrl: string,
  platform: NodeJS.Platform = process.platform,
): BrowserLaunchCommand | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  const normalizedUrl = parsed.toString();

  if (platform === "win32") {
    return {
      command: "cmd.exe",
      args: ["/c", "start", "", normalizedUrl],
      windowsHide: true,
    };
  }

  if (platform === "darwin") {
    return {
      command: "open",
      args: [normalizedUrl],
    };
  }

  return {
    command: "xdg-open",
    args: [normalizedUrl],
  };
}

export function openUrlInBrowser(
  url: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const launch = getBrowserLaunchCommand(url, platform);
  if (!launch) {
    return false;
  }

  try {
    const child = spawn(launch.command, launch.args, {
      detached: true,
      stdio: "ignore",
      windowsHide: launch.windowsHide,
    });
    child.on("error", () => {
      // Headless machines or missing openers should never crash the server.
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}
