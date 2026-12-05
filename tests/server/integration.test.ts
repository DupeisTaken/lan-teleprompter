import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  createTeleprompterServer,
  type TeleprompterServerInstance,
} from "../../src/server/app.js";
import { computeMinLinesPerScreen } from "../../src/shared/display.js";
import {
  CONFIG_EXPORT_FORMAT,
  CONFIG_SCHEMA_VERSION,
  StudioConfigExportSchema,
  type ClientMessage,
  type ServerMessage,
  type SpeakerProfile,
  type StudioConfigExport,
  type TeleprompterSnapshot,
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

    // Switching to 9:16 with large text (3 lines/screen) clamps to the legible >=1 word/line minimum across LAN peers
    controller.send({
      type: "display:update",
      patch: { aspectRatio: "9:16", linesPerScreen: 3 },
    });
    const expectedPortraitMin = computeMinLinesPerScreen({
      aspectRatio: "9:16",
      horizontalPaddingPct: displaySnap.display.horizontalPaddingPct,
      lineHeight: displaySnap.display.lineHeight,
    });
    const clampedSnap = await display.waitForSnapshot(
      (s) =>
        s.display.aspectRatio === "9:16" &&
        s.display.linesPerScreen === expectedPortraitMin,
    );
    expect(clampedSnap.display.linesPerScreen).toBe(expectedPortraitMin);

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

  it("syncs per-speaker pace/fonts/formatting and supports full configuration export & import", async () => {
    const dir = await fs.mkdtemp(
      path.join(os.tmpdir(), "lan-teleprompter-it-cfg-"),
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

    const display = await TestWsClient.connect(wsUrl);
    display.send({ type: "hello", role: "display", name: "Stage Monitor" });
    const initial = await display.waitForSnapshot((s) =>
      s.clients.some((c) => c.name === "Stage Monitor"),
    );

    const firstSpeakerId = initial.activeSpeakerId;

    // Update default speaker pace & font via REST
    const patchDefaultRes = await fetch(
      `${baseUrl}/api/speakers/${encodeURIComponent(firstSpeakerId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Keynote Host",
          wordsPerMinute: 145,
          display: { fontFamily: "hyperlegible", linesPerScreen: 5 },
        }),
      },
    );
    expect(patchDefaultRes.status).toBe(200);

    // Create a second speaker with distinct pace, font, and formatting
    const createSpeakerRes = await fetch(`${baseUrl}/api/speakers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Speaker B",
        wordsPerMinute: 115,
        display: {
          fontFamily: "cjk-sans",
          linesPerScreen: 4,
          lineHeight: 1.8,
          theme: "amber-contrast",
          aspectRatio: "4:3",
        },
      }),
    });
    expect(createSpeakerRes.status).toBe(201);
    const createdBody = (await createSpeakerRes.json()) as {
      speaker: SpeakerProfile;
      snapshot: TeleprompterSnapshot;
    };
    const speakerBId = createdBody.speaker.id;

    // Display automatically receives Speaker B's pace, font, and formatting
    const speakerBSnap = await display.waitForSnapshot(
      (s) =>
        s.activeSpeakerId === speakerBId &&
        s.playback.wordsPerMinute === 115 &&
        s.display.fontFamily === "cjk-sans" &&
        s.display.theme === "amber-contrast",
    );
    expect(speakerBSnap.display.linesPerScreen).toBe(4);
    expect(speakerBSnap.display.aspectRatio).toBe("4:3");

    // Export full studio configuration to JSON
    const exportRes = await fetch(`${baseUrl}/api/config/export`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-disposition")).toContain(
      'attachment; filename="lan-teleprompter-config-',
    );
    const exportedJson = (await exportRes.json()) as StudioConfigExport;
    expect(StudioConfigExportSchema.safeParse(exportedJson).success).toBe(true);
    expect(exportedJson.format).toBe(CONFIG_EXPORT_FORMAT);
    expect(exportedJson.version).toBe(CONFIG_SCHEMA_VERSION);
    expect(exportedJson.speakers).toHaveLength(2);
    expect(
      exportedJson.speakers.find((s) => s.id === firstSpeakerId),
    ).toMatchObject({
      name: "Keynote Host",
      wordsPerMinute: 145,
      display: expect.objectContaining({
        fontFamily: "hyperlegible",
        linesPerScreen: 5,
      }),
    });
    expect(
      exportedJson.speakers.find((s) => s.id === speakerBId),
    ).toMatchObject({
      name: "Speaker B",
      wordsPerMinute: 115,
      display: expect.objectContaining({
        fontFamily: "cjk-sans",
        linesPerScreen: 4,
        lineHeight: 1.8,
        theme: "amber-contrast",
        aspectRatio: "4:3",
      }),
    });

    // Switch back to first speaker via WebSocket speaker:select
    display.send({ type: "speaker:select", speakerId: firstSpeakerId });
    const switchedSnap = await display.waitForSnapshot(
      (s) =>
        s.activeSpeakerId === firstSpeakerId &&
        s.playback.wordsPerMinute === 145 &&
        s.display.fontFamily === "hyperlegible",
    );
    expect(switchedSnap.display.linesPerScreen).toBe(5);

    // Delete Speaker B and verify import restores both speakers & broadcasts to display
    const delRes = await fetch(
      `${baseUrl}/api/speakers/${encodeURIComponent(speakerBId)}`,
      { method: "DELETE" },
    );
    expect(delRes.status).toBe(200);

    // Reject invalid import payload cleanly
    const badImportRes = await fetch(`${baseUrl}/api/config/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invalid: true }),
    });
    expect(badImportRes.status).toBe(400);

    // Import exported config back
    const importRes = await fetch(`${baseUrl}/api/config/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(exportedJson),
    });
    expect(importRes.status).toBe(200);

    const restoredSnap = await display.waitForSnapshot(
      (s) =>
        s.speakers.length === 2 &&
        s.activeSpeakerId === speakerBId &&
        s.playback.wordsPerMinute === 115 &&
        s.display.fontFamily === "cjk-sans",
    );
    expect(restoredSnap.display.theme).toBe("amber-contrast");

    // Link a draft to each speaker and verify selecting a speaker auto-switches the live draft & resets scroll
    const draftARes = await fetch(`${baseUrl}/api/drafts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Host Opening Script",
        content: "Good evening from Keynote Host.",
        speakerId: firstSpeakerId,
      }),
    });
    expect(draftARes.status).toBe(201);

    const draftBRes = await fetch(`${baseUrl}/api/drafts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Speaker B Technical Cut",
        content: "Deep dive from Speaker B.",
        speakerId: speakerBId,
      }),
    });
    expect(draftBRes.status).toBe(201);
    await display.waitForSnapshot(
      (s) => s.liveTitle === "Speaker B Technical Cut",
    );

    // Scroll partway down Speaker B's script before switching to Keynote Host
    display.send({ type: "playback:seek", progress: 0.5 });
    await display.waitForSnapshot(
      (s) => Math.abs(s.playback.anchorProgress - 0.5) < 0.01,
    );

    // Selecting Keynote Host via REST auto-switches draft, live content, display settings, and resets scroll
    const selectHostRes = await fetch(
      `${baseUrl}/api/speakers/${encodeURIComponent(firstSpeakerId)}/select`,
      { method: "POST" },
    );
    expect(selectHostRes.status).toBe(200);
    const hostSwitchedSnap = await display.waitForSnapshot(
      (s) =>
        s.activeSpeakerId === firstSpeakerId &&
        s.liveTitle === "Host Opening Script" &&
        s.liveContent === "Good evening from Keynote Host." &&
        s.playback.anchorProgress === 0,
    );
    expect(hostSwitchedSnap.playback.wordsPerMinute).toBe(145);
    expect(hostSwitchedSnap.display.fontFamily).toBe("hyperlegible");

    // Selecting Speaker B via WebSocket speaker:select also auto-switches back to Speaker B's draft
    display.send({ type: "speaker:select", speakerId: speakerBId });
    const wsSwitchedSnap = await display.waitForSnapshot(
      (s) =>
        s.activeSpeakerId === speakerBId &&
        s.liveTitle === "Speaker B Technical Cut" &&
        s.liveContent === "Deep dive from Speaker B.",
    );
    expect(wsSwitchedSnap.playback.wordsPerMinute).toBe(115);
    expect(wsSwitchedSnap.display.theme).toBe("amber-contrast");

    display.close();
  });
});
