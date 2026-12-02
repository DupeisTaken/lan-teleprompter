import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  createTeleprompterServer,
  type TeleprompterServerInstance,
} from "../../src/server/app.js";
import type {
  ClientMessage,
  ServerMessage,
  TeleprompterSnapshot,
} from "../../src/shared/protocol.js";

let server: TeleprompterServerInstance | null = null;
const tempDirs: string[] = [];

afterEach(async () => {
  if (server) {
    await server.stop();
    server = null;
  }
  await Promise.all(
    tempDirs
      .splice(0)
      .map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

class TestWsClient {
  private readonly queue: ServerMessage[] = [];
  private readonly waiters: Array<(msg: ServerMessage) => void> = [];

  constructor(private readonly ws: WebSocket) {
    ws.on("message", (raw) => {
      const parsed = JSON.parse(raw.toString()) as ServerMessage;
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(parsed);
      } else {
        this.queue.push(parsed);
      }
    });
  }

  static async connect(url: string): Promise<TestWsClient> {
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    return new TestWsClient(ws);
  }

  send(message: ClientMessage): void {
    this.ws.send(JSON.stringify(message));
  }

  async nextMessage(timeoutMs = 3000): Promise<ServerMessage> {
    const queued = this.queue.shift();
    if (queued) return queued;
    return await new Promise<ServerMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error("Timed out waiting for WebSocket message"));
      }, timeoutMs);
      this.waiters.push((msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
    });
  }

  async waitForSnapshot(
    predicate: (snapshot: TeleprompterSnapshot) => boolean,
    timeoutMs = 3000,
  ): Promise<TeleprompterSnapshot> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const msg = await this.nextMessage(Math.max(100, deadline - Date.now()));
      if (msg.type === "state:snapshot" && predicate(msg.snapshot)) {
        return msg.snapshot;
      }
    }
    throw new Error("Timed out waiting for matching state:snapshot");
  }

  async waitForPong(clientSentAtMs: number, timeoutMs = 3000): Promise<number> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const msg = await this.nextMessage(Math.max(100, deadline - Date.now()));
      if (msg.type === "pong" && msg.clientSentAtMs === clientSentAtMs) {
        return msg.serverTimeMs;
      }
    }
    throw new Error("Timed out waiting for matching pong");
  }

  close(): void {
    this.ws.close();
  }
}

describe("LAN server HTTP + WebSocket synchronization", () => {
  it("synchronizes playback, speed, manual scroll, display fade, and draft copies across LAN peers", async () => {
    const dir = await fs.mkdtemp(
      path.join(os.tmpdir(), "lan-teleprompter-it-"),
    );
    tempDirs.push(dir);

    server = await createTeleprompterServer({
      dataFilePath: path.join(dir, "state.json"),
      host: "127.0.0.1",
      port: 0,
    });
    const { port } = await server.start();
    const baseUrl = `http://127.0.0.1:${port}`;
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    // Health and network endpoints respond cleanly
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    expect(healthJson.ok).toBe(true);

    const controller = await TestWsClient.connect(wsUrl);
    const display = await TestWsClient.connect(wsUrl);

    controller.send({
      type: "hello",
      role: "controller",
      name: "Laptop Studio",
    });
    display.send({
      type: "hello",
      role: "display",
      name: "iPad Prompter",
    });

    const initial = await display.waitForSnapshot(
      (s) =>
        s.clients.some((c) => c.name === "Laptop Studio") &&
        s.clients.some((c) => c.name === "iPad Prompter"),
    );
    expect(initial.clients).toHaveLength(2);

    // Controller starts playback at 168 WPM -> display receives synchronized snapshot
    controller.send({
      type: "playback:set",
      isPlaying: true,
      wordsPerMinute: 168,
    });
    const playingSnap = await display.waitForSnapshot(
      (s) => s.playback.isPlaying && s.playback.wordsPerMinute === 168,
    );
    expect(playingSnap.playback.isPlaying).toBe(true);

    // Controller manually seeks to 42% -> display syncs immediately
    controller.send({
      type: "playback:seek",
      progress: 0.42,
      pauseIfPlaying: true,
    });
    const soughtSnap = await display.waitForSnapshot(
      (s) =>
        !s.playback.isPlaying &&
        Math.abs(s.playback.anchorProgress - 0.42) < 0.001,
    );
    expect(soughtSnap.playback.anchorProgress).toBeCloseTo(0.42, 3);

    // Controller updates edge fade & horizontal mirror
    controller.send({
      type: "display:update",
      patch: { fadeDepthPct: 35, mirrorHorizontal: true },
    });
    const displaySnap = await display.waitForSnapshot(
      (s) => s.display.fadeDepthPct === 35 && s.display.mirrorHorizontal,
    );
    expect(displaySnap.display.fadeDepthPct).toBe(35);

    // Clock sync ping -> pong
    controller.send({ type: "ping", clientSentAtMs: 123456 });
    const pongServerTime = await controller.waitForPong(123456);
    expect(pongServerTime).toBeGreaterThan(0);

    // REST Save Copy broadcasts new active copy to connected display
    const copyRes = await fetch(
      `${baseUrl}/api/drafts/${encodeURIComponent(initial.activeDraftId)}/copy`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Rehearsal Backup",
          content: "Copied rehearsal text for stage check.",
        }),
      },
    );
    expect(copyRes.status).toBe(201);

    const copiedSnap = await display.waitForSnapshot(
      (s) => s.liveTitle === "Rehearsal Backup",
    );
    expect(copiedSnap.liveContent).toBe(
      "Copied rehearsal text for stage check.",
    );

    controller.close();
    display.close();
  });
});
