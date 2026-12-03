import crypto from "node:crypto";
import { WebSocket, type WebSocketServer } from "ws";
import { createDefaultPlaybackState } from "../shared/defaults.js";
import { analyzeSpeech } from "../shared/pace.js";
import {
  applyPlaybackSeek,
  applyPlaybackUpdate,
  clampProgress,
  computeCurrentProgress,
  rebasePlaybackAnchor,
} from "../shared/playback.js";
import {
  ClientMessageSchema,
  type ClientMessage,
  type ConnectedClient,
  type PlaybackState,
  type ServerMessage,
  type TeleprompterSnapshot,
} from "../shared/protocol.js";
import type { TeleprompterStore } from "./store.js";

export class TeleprompterHub {
  private playback: PlaybackState;
  private liveDraftId: string;
  private liveTitle: string;
  private liveContent: string;
  private readonly clients = new Map<WebSocket, ConnectedClient>();

  constructor(private readonly store: TeleprompterStore) {
    const active = store.getActiveDraft();
    this.liveDraftId = active.id;
    this.liveTitle = active.title;
    this.liveContent = active.content;
    this.playback = {
      ...createDefaultPlaybackState(Date.now()),
      wordsPerMinute: store.getWordsPerMinute(),
    };
  }

  attach(wss: WebSocketServer): void {
    wss.on("connection", (socket) => {
      const client: ConnectedClient = {
        id: crypto.randomUUID().slice(0, 8),
        role: "controller",
        name: "LAN Device",
        connectedAt: new Date().toISOString(),
      };
      this.clients.set(socket, client);
      this.broadcastSnapshot();

      socket.on("message", (raw) => {
        void this.handleRawMessage(socket, raw.toString());
      });

      socket.on("close", () => {
        this.clients.delete(socket);
        this.broadcastSnapshot();
      });

      socket.on("error", () => {
        this.clients.delete(socket);
      });
    });
  }

  getConnectedClientsCount(): number {
    return this.clients.size;
  }

  getSnapshot(nowMs = Date.now()): TeleprompterSnapshot {
    const weightedWords = analyzeSpeech(this.liveContent).weightedWords;
    const currentProgress = computeCurrentProgress(
      this.playback,
      weightedWords,
      nowMs,
    );

    // Auto-stop once playback reaches the end of the script
    if (this.playback.isPlaying && currentProgress >= 1) {
      this.playback = {
        ...this.playback,
        isPlaying: false,
        anchorProgress: 1,
        anchorServerTimeMs: nowMs,
      };
    }

    return {
      activeDraftId: this.store.getActiveDraftId(),
      activeSpeakerId: this.store.getActiveSpeakerId(),
      liveTitle: this.liveTitle,
      liveContent: this.liveContent,
      drafts: this.store.listDrafts(),
      speakers: this.store.listSpeakers(),
      playback: { ...this.playback },
      display: this.store.getDisplaySettings(),
      clients: Array.from(this.clients.values()),
      serverTimeMs: nowMs,
    };
  }

  syncActiveDraftFromStore(options?: { resetScroll?: boolean }): void {
    const nowMs = Date.now();
    const active = this.store.getActiveDraft();
    const nextWpm = this.store.getWordsPerMinute();
    this.liveDraftId = active.id;
    if (options?.resetScroll) {
      this.liveTitle = active.title;
      this.liveContent = active.content;
      this.playback = {
        ...applyPlaybackSeek(this.playback, nowMs, 0, true),
        wordsPerMinute: nextWpm,
      };
    } else {
      const prevWeightedWords = analyzeSpeech(this.liveContent).weightedWords;
      this.playback = applyPlaybackUpdate(
        this.playback,
        prevWeightedWords,
        nowMs,
        { wordsPerMinute: nextWpm },
      );
      this.liveTitle = active.title;
      this.liveContent = active.content;
    }
    this.broadcastSnapshot();
  }

  syncActiveSpeakerFromStore(): void {
    const activeDraftId = this.store.getActiveDraftId();
    if (this.liveDraftId !== activeDraftId) {
      this.syncActiveDraftFromStore({ resetScroll: true });
      return;
    }
    const nextWpm = this.store.getWordsPerMinute();
    if (this.playback.wordsPerMinute !== nextWpm) {
      const weightedWords = analyzeSpeech(this.liveContent).weightedWords;
      this.playback = applyPlaybackUpdate(
        this.playback,
        weightedWords,
        Date.now(),
        { wordsPerMinute: nextWpm },
      );
    }
    this.broadcastSnapshot();
  }

  syncAllFromStore(options?: { resetScroll?: boolean }): void {
    this.syncActiveDraftFromStore({
      resetScroll: options?.resetScroll ?? true,
    });
  }

  broadcastSnapshot(): void {
    const message: ServerMessage = {
      type: "state:snapshot",
      snapshot: this.getSnapshot(),
    };
    const encoded = JSON.stringify(message);
    for (const socket of this.clients.keys()) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(encoded);
      }
    }
  }

  private sendTo(socket: WebSocket, message: ServerMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  private async handleRawMessage(
    socket: WebSocket,
    raw: string,
  ): Promise<void> {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      this.sendTo(socket, { type: "error", message: "Invalid JSON payload" });
      return;
    }

    const parsed = ClientMessageSchema.safeParse(json);
    if (!parsed.success) {
      this.sendTo(socket, {
        type: "error",
        message: "Unsupported or invalid command payload",
      });
      return;
    }

    await this.handleMessage(socket, parsed.data);
  }

  private async handleMessage(
    socket: WebSocket,
    message: ClientMessage,
  ): Promise<void> {
    const nowMs = Date.now();
    const weightedWords = analyzeSpeech(this.liveContent).weightedWords;

    switch (message.type) {
      case "hello": {
        const existing = this.clients.get(socket);
        if (existing) {
          existing.role = message.role;
          existing.name =
            message.name ??
            (message.role === "display"
              ? "Teleprompter Display"
              : "Controller");
        }
        this.broadcastSnapshot();
        return;
      }

      case "ping": {
        this.sendTo(socket, {
          type: "pong",
          clientSentAtMs: message.clientSentAtMs,
          serverTimeMs: nowMs,
        });
        return;
      }

      case "playback:set": {
        this.playback = applyPlaybackUpdate(
          this.playback,
          weightedWords,
          nowMs,
          message,
        );
        if (message.wordsPerMinute !== undefined) {
          await this.store.setWordsPerMinute(this.playback.wordsPerMinute);
        }
        this.broadcastSnapshot();
        return;
      }

      case "playback:seek": {
        this.playback = applyPlaybackSeek(
          this.playback,
          nowMs,
          message.progress,
          message.pauseIfPlaying ?? false,
        );
        this.broadcastSnapshot();
        return;
      }

      case "playback:nudge": {
        const rebased = rebasePlaybackAnchor(
          this.playback,
          weightedWords,
          nowMs,
        );
        this.playback = applyPlaybackSeek(
          rebased,
          nowMs,
          clampProgress(rebased.anchorProgress + message.deltaProgress),
          false,
        );
        this.broadcastSnapshot();
        return;
      }

      case "playback:reset": {
        this.playback = applyPlaybackSeek(this.playback, nowMs, 0, true);
        this.broadcastSnapshot();
        return;
      }

      case "display:update": {
        await this.store.updateDisplay(message.patch);
        this.broadcastSnapshot();
        return;
      }

      case "script:live-update": {
        if (message.draftId === this.store.getActiveDraftId()) {
          // Rebase anchor before spoken weight changes so reading position stays stable
          this.playback = rebasePlaybackAnchor(
            this.playback,
            weightedWords,
            nowMs,
          );
          this.liveTitle = message.title;
          this.liveContent = message.content;
          this.broadcastSnapshot();
        }
        return;
      }

      case "draft:select": {
        const selected = await this.store.selectDraft(message.draftId);
        if (!selected) {
          this.sendTo(socket, { type: "error", message: "Draft not found" });
          return;
        }
        this.syncActiveDraftFromStore({
          resetScroll: message.resetScroll ?? true,
        });
        return;
      }

      case "speaker:select": {
        const selected = await this.store.selectSpeaker(message.speakerId);
        if (!selected) {
          this.sendTo(socket, { type: "error", message: "Speaker not found" });
          return;
        }
        this.syncActiveSpeakerFromStore();
        return;
      }
    }
  }
}
