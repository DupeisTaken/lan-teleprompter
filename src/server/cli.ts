import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

declare const __LAN_TELEPROMPTER_VERSION__: string | undefined;

export const DEFAULT_PORT = 3000;
export const DEFAULT_HOST = "0.0.0.0";
export const APP_DIR_NAME = "lan-teleprompter";
export const DATA_FILE_NAME = "studio-state.json";

export interface CliConfig {
  port: number;
  explicitPort: boolean;
  host: string;
  dataFilePath: string;
  openBrowser: boolean;
}

export type CliParseResult =
  | { kind: "run"; config: CliConfig }
  | { kind: "help"; text: string }
  | { kind: "version"; text: string }
  | { kind: "error"; message: string };

export interface DataPathResolutionOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  homeDir?: string;
  isStandalone?: boolean;
}

export interface CliParseDefaults extends DataPathResolutionOptions {
  isInteractive?: boolean;
  version?: string;
}

function getModuleDir(): string | null {
  try {
    if (typeof import.meta?.url === "string" && import.meta.url.length > 0) {
      return path.dirname(fileURLToPath(import.meta.url));
    }
  } catch {
    // Bundled CJS (e.g. Node SEA) does not provide import.meta.url.
  }
  return null;
}

export function getAppVersion(): string {
  if (
    typeof __LAN_TELEPROMPTER_VERSION__ === "string" &&
    __LAN_TELEPROMPTER_VERSION__.length > 0
  ) {
    return __LAN_TELEPROMPTER_VERSION__;
  }

  const moduleDir = getModuleDir();
  const candidates = moduleDir
    ? [
        path.resolve(moduleDir, "../../../package.json"),
        path.resolve(moduleDir, "../../package.json"),
      ]
    : [];

  for (const candidate of candidates) {
    try {
      const raw = fs.readFileSync(candidate, "utf-8");
      const pkg = JSON.parse(raw) as { name?: unknown; version?: unknown };
      if (
        pkg.name === "lan-teleprompter" &&
        typeof pkg.version === "string" &&
        pkg.version.length > 0
      ) {
        return pkg.version;
      }
    } catch {
      // Continue trying fallback locations.
    }
  }

  return "0.1.0";
}

export function isSourceCheckout(dir: string): boolean {
  const pkgPath = path.join(dir, "package.json");
  const serverSrcDir = path.join(dir, "src", "server");
  if (!fs.existsSync(pkgPath) || !fs.existsSync(serverSrcDir)) {
    return false;
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8")) as {
      name?: unknown;
    };
    return pkg.name === "lan-teleprompter";
  } catch {
    return false;
  }
}

export function getUserDataDir(options?: {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
}): string {
  const platform = options?.platform ?? process.platform;
  const env = options?.env ?? process.env;
  const homeDir = options?.homeDir ?? os.homedir();

  if (platform === "win32") {
    const baseDir =
      env.LOCALAPPDATA?.trim() || path.win32.join(homeDir, "AppData", "Local");
    return path.win32.join(baseDir, APP_DIR_NAME);
  }

  if (platform === "darwin") {
    return path.posix.join(
      homeDir,
      "Library",
      "Application Support",
      APP_DIR_NAME,
    );
  }

  const baseDir =
    env.XDG_DATA_HOME?.trim() || path.posix.join(homeDir, ".local", "share");
  return path.posix.join(baseDir, APP_DIR_NAME);
}

export function resolveDefaultDataFilePath(
  options: DataPathResolutionOptions = {},
): string {
  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const isStandalone = options.isStandalone ?? false;

  const envDataFile = env.DATA_FILE?.trim();
  if (envDataFile) {
    return path.resolve(cwd, envDataFile);
  }

  const repoLocalPath = path.resolve(cwd, "data", DATA_FILE_NAME);
  if (
    !isStandalone &&
    (isSourceCheckout(cwd) || fs.existsSync(repoLocalPath))
  ) {
    return repoLocalPath;
  }

  const userDataDir = getUserDataDir({
    platform,
    env,
    homeDir: options.homeDir,
  });
  return platform === "win32"
    ? path.win32.join(userDataDir, DATA_FILE_NAME)
    : path.posix.join(userDataDir, DATA_FILE_NAME);
}

function parsePortValue(raw: string, sourceLabel: string): number | string {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return `Invalid ${sourceLabel} "${raw}". Expected an integer between 0 and 65535.`;
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0 || value > 65535) {
    return `Invalid ${sourceLabel} "${raw}". Expected an integer between 0 and 65535.`;
  }
  return value;
}

function parseBooleanEnv(raw: string | undefined): boolean | undefined {
  if (raw === undefined) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "yes") {
    return true;
  }
  if (normalized === "0" || normalized === "false" || normalized === "no") {
    return false;
  }
  return undefined;
}

export function formatHelpText(version: string): string {
  return [
    `LAN Teleprompter Studio v${version}`,
    "",
    "Usage:",
    "  lan-teleprompter [options]",
    "",
    "Options:",
    "  -p, --port <number>   HTTP/WebSocket port (default: PORT env or 3000; auto-increments if busy)",
    "  -H, --host <address>  Bind address (default: HOST env or 0.0.0.0)",
    "  -d, --data <path>     Path to studio-state.json (default: DATA_FILE env or OS app data folder)",
    "      --open            Open the Studio UI in your default browser on startup",
    "      --no-open         Do not automatically open a browser window",
    "  -v, --version         Print version and exit",
    "  -h, --help            Show this help message",
    "",
    "Examples:",
    "  lan-teleprompter",
    "  lan-teleprompter --port 8080",
    "  lan-teleprompter --no-open --data ./show-scripts.json",
  ].join("\n");
}

export function parseCliArgs(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
  defaults: CliParseDefaults = {},
): CliParseResult {
  const version = defaults.version ?? getAppVersion();

  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        port: { type: "string", short: "p" },
        host: { type: "string", short: "H" },
        data: { type: "string", short: "d" },
        open: { type: "boolean" },
        "no-open": { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      kind: "error",
      message: `${message}\nRun with --help to see available options.`,
    };
  }

  const values = parsed.values;

  if (values.help) {
    return { kind: "help", text: formatHelpText(version) };
  }

  if (values.version) {
    return { kind: "version", text: version };
  }

  if (values.open && values["no-open"]) {
    return {
      kind: "error",
      message: "Cannot specify both --open and --no-open.",
    };
  }

  const envPort = env.PORT?.trim();
  const explicitPort =
    typeof values.port === "string" || Boolean(envPort && envPort.length > 0);
  let port = DEFAULT_PORT;

  if (typeof values.port === "string") {
    const portOrErr = parsePortValue(values.port, "--port");
    if (typeof portOrErr === "string") {
      return { kind: "error", message: portOrErr };
    }
    port = portOrErr;
  } else if (envPort) {
    const portOrErr = parsePortValue(envPort, "PORT");
    if (typeof portOrErr === "string") {
      return { kind: "error", message: portOrErr };
    }
    port = portOrErr;
  }

  const rawHost =
    typeof values.host === "string" ? values.host : (env.HOST ?? DEFAULT_HOST);
  const host = rawHost.trim();
  if (!host) {
    return { kind: "error", message: "Invalid --host value: cannot be empty." };
  }

  const cwd = defaults.cwd ?? process.cwd();
  const dataFilePath =
    typeof values.data === "string" && values.data.trim().length > 0
      ? path.resolve(cwd, values.data.trim())
      : resolveDefaultDataFilePath({ ...defaults, cwd, env });

  const isCi = Boolean(env.CI && env.CI !== "0" && env.CI !== "false");
  const isInteractive = defaults.isInteractive ?? Boolean(process.stdout.isTTY);
  const envOpen = parseBooleanEnv(env.OPEN_BROWSER);
  const envNoOpen = parseBooleanEnv(env.NO_OPEN);

  let openBrowser: boolean;
  if (values["no-open"]) {
    openBrowser = false;
  } else if (values.open) {
    openBrowser = true;
  } else if (envNoOpen === true) {
    openBrowser = false;
  } else if (envOpen !== undefined) {
    openBrowser = envOpen;
  } else {
    openBrowser = isInteractive && !isCi;
  }

  return {
    kind: "run",
    config: {
      port,
      explicitPort,
      host,
      dataFilePath,
      openBrowser,
    },
  };
}
