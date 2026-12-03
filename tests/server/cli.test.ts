import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getBrowserLaunchCommand } from "../../src/server/browser.js";
import {
  getUserDataDir,
  parseCliArgs,
  resolveDefaultDataFilePath,
} from "../../src/server/cli.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0)
      .map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe("CLI argument parsing", () => {
  it("applies defaults and auto-opens browser in interactive non-CI sessions", () => {
    const res = parseCliArgs(
      [],
      {},
      {
        cwd: "/tmp/anywhere",
        homeDir: "/home/alice",
        platform: "linux",
        isInteractive: true,
        isStandalone: true,
        version: "0.1.0",
      },
    );

    expect(res.kind).toBe("run");
    if (res.kind !== "run") return;
    expect(res.config.port).toBe(3000);
    expect(res.config.explicitPort).toBe(false);
    expect(res.config.host).toBe("0.0.0.0");
    expect(res.config.openBrowser).toBe(true);
    expect(res.config.dataFilePath).toBe(
      "/home/alice/.local/share/lan-teleprompter/studio-state.json",
    );
  });

  it("parses --port, --host, --data, and --no-open flags", () => {
    const res = parseCliArgs(
      [
        "--port",
        "8080",
        "--host",
        "127.0.0.1",
        "--data",
        "./show.json",
        "--no-open",
      ],
      {},
      {
        cwd: "/tmp/studio",
        isInteractive: true,
        version: "0.1.0",
      },
    );

    expect(res.kind).toBe("run");
    if (res.kind !== "run") return;
    expect(res.config.port).toBe(8080);
    expect(res.config.explicitPort).toBe(true);
    expect(res.config.host).toBe("127.0.0.1");
    expect(res.config.dataFilePath).toBe(
      path.resolve("/tmp/studio", "show.json"),
    );
    expect(res.config.openBrowser).toBe(false);
  });

  it("reads PORT, HOST, DATA_FILE, and CI environment variables", () => {
    const res = parseCliArgs(
      [],
      {
        PORT: "4321",
        HOST: "127.0.0.1",
        DATA_FILE: "/var/data/scripts.json",
        CI: "true",
      },
      {
        cwd: "/tmp/studio",
        isInteractive: true,
        version: "0.1.0",
      },
    );

    expect(res.kind).toBe("run");
    if (res.kind !== "run") return;
    expect(res.config.port).toBe(4321);
    expect(res.config.explicitPort).toBe(true);
    expect(res.config.host).toBe("127.0.0.1");
    expect(res.config.dataFilePath).toBe(
      path.resolve("/tmp/studio", "/var/data/scripts.json"),
    );
    expect(res.config.openBrowser).toBe(false);
  });

  it("returns help and version outputs cleanly", () => {
    const help = parseCliArgs(["--help"], {}, { version: "1.2.3" });
    expect(help.kind).toBe("help");
    if (help.kind === "help") {
      expect(help.text).toContain("LAN Teleprompter Studio v1.2.3");
      expect(help.text).toContain("--port");
    }

    const ver = parseCliArgs(["-v"], {}, { version: "1.2.3" });
    expect(ver).toEqual({ kind: "version", text: "1.2.3" });
  });

  it("rejects invalid ports, conflicting open flags, and unknown options", () => {
    expect(parseCliArgs(["--port", "99999"], {}).kind).toBe("error");
    expect(parseCliArgs(["--port", "abc"], {}).kind).toBe("error");
    expect(parseCliArgs(["--open", "--no-open"], {}).kind).toBe("error");
    expect(parseCliArgs(["--nope"], {}).kind).toBe("error");
  });
});

describe("Default data file path resolution", () => {
  it("computes platform-appropriate user data directories", () => {
    expect(
      getUserDataDir({
        platform: "win32",
        env: { LOCALAPPDATA: "C:\\Users\\Sam\\AppData\\Local" },
        homeDir: "C:\\Users\\Sam",
      }),
    ).toBe("C:\\Users\\Sam\\AppData\\Local\\lan-teleprompter");

    expect(
      getUserDataDir({
        platform: "darwin",
        env: {},
        homeDir: "/Users/sam",
      }),
    ).toBe("/Users/sam/Library/Application Support/lan-teleprompter");

    expect(
      getUserDataDir({
        platform: "linux",
        env: { XDG_DATA_HOME: "/custom/data" },
        homeDir: "/home/sam",
      }),
    ).toBe("/custom/data/lan-teleprompter");
  });

  it("keeps repo-local data/studio-state.json inside a source checkout but uses user data dir when standalone", async () => {
    const repoDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "lan-teleprompter-repo-"),
    );
    tempDirs.push(repoDir);
    await fs.mkdir(path.join(repoDir, "src", "server"), { recursive: true });
    await fs.writeFile(
      path.join(repoDir, "package.json"),
      JSON.stringify({ name: "lan-teleprompter", version: "0.1.0" }),
    );

    expect(
      resolveDefaultDataFilePath({
        cwd: repoDir,
        env: {},
        platform: "linux",
        homeDir: "/home/sam",
        isStandalone: false,
      }),
    ).toBe(path.resolve(repoDir, "data", "studio-state.json"));

    expect(
      resolveDefaultDataFilePath({
        cwd: repoDir,
        env: {},
        platform: "linux",
        homeDir: "/home/sam",
        isStandalone: true,
      }),
    ).toBe("/home/sam/.local/share/lan-teleprompter/studio-state.json");
  });
});

describe("Browser launch command helper", () => {
  it("builds safe platform launch commands for http/https URLs and rejects other schemes", () => {
    expect(getBrowserLaunchCommand("http://localhost:3000/", "win32")).toEqual({
      command: "cmd.exe",
      args: ["/c", "start", "", "http://localhost:3000/"],
      windowsHide: true,
    });
    expect(getBrowserLaunchCommand("http://localhost:3000/", "darwin")).toEqual(
      {
        command: "open",
        args: ["http://localhost:3000/"],
      },
    );
    expect(getBrowserLaunchCommand("http://localhost:3000/", "linux")).toEqual({
      command: "xdg-open",
      args: ["http://localhost:3000/"],
    });
    expect(getBrowserLaunchCommand("file:///etc/passwd", "linux")).toBeNull();
    expect(getBrowserLaunchCommand("not a url", "win32")).toBeNull();
  });
});
