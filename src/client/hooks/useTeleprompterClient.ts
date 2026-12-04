import { useCallback, useEffect, useRef, useState } from "react";
import {
  ServerMessageSchema,
  type ClientMessage,
  type ClientRole,
  type DisplaySettingsPatch,
  type StudioConfigExport,
  type TeleprompterSnapshot,
} from "../../shared/protocol.js";
import {
  copyDraftApi,
  createDraftApi,
  createSpeakerApi,
  deleteDraftApi,
  deleteSpeakerApi,
  exportConfigApi,
  fetchInitialState,
  importConfigApi,
  selectDraftApi,
  selectSpeakerApi,
  updateDraftApi,
  updateSpeakerApi,
} from "../lib/api.js";

export type ConnectionStatus = "connecting" | "connected" | "reconnecting";

function detectDeviceName(role: ClientRole): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const label = role === "display" ? "Display" : "Controller";
  if (/iPad/i.test(ua)) return `iPad ${label}`;
  if (/iPhone/i.test(ua)) return `iPhone ${label}`;
  if (/Android/i.test(ua)) return `Android ${label}`;
  if (/Mac/i.test(ua)) return `Mac ${label}`;
  if (/Windows/i.test(ua)) return `Windows ${label}`;
  return `LAN ${label}`;
}

export interface TeleprompterClientApi {
  snapshot: TeleprompterSnapshot | null;
  status: ConnectionStatus;
  latencyMs: number | null;
  clockOffsetMs: number;
  errorMessage: string | null;
  setPlayback: (update: {
    isPlaying?: boolean;
    manualMode?: boolean;
    wordsPerMinute?: number;
  }) => void;
  seekProgress: (progress: number, pauseIfPlaying?: boolean) => void;
  nudgeProgress: (deltaProgress: number) => void;
  resetPlayback: () => void;
  updateDisplay: (patch: DisplaySettingsPatch) => void;
  pushLiveScript: (draftId: string, title: string, content: string) => void;
  selectDraft: (draftId: string, resetScroll?: boolean) => Promise<void>;
  createDraft: (
    title: string,
    content: string,
    speakerId?: string | null,
  ) => Promise<void>;
  saveDraft: (id: string, title: string, content: string) => Promise<void>;
  saveDraftCopy: (
    sourceId: string,
    options?: { title?: string; content?: string; selectImmediately?: boolean },
  ) => Promise<void>;
  deleteDraft: (id: string) => Promise<void>;
  assignDraftSpeaker: (
    draftId: string,
    speakerId: string | null,
  ) => Promise<void>;
  selectSpeaker: (speakerId: string) => Promise<void>;
  createSpeaker: (input: {
    name: string;
    copyFromSpeakerId?: string;
    selectImmediately?: boolean;
  }) => Promise<void>;
  updateSpeaker: (id: string, patch: { name?: string }) => Promise<void>;
  deleteSpeaker: (id: string) => Promise<void>;
  exportConfig: () => Promise<StudioConfigExport>;
  importConfig: (config: unknown) => Promise<void>;
}

export function useTeleprompterClient(role: ClientRole): TeleprompterClientApi {
  const [snapshot, setSnapshot] = useState<TeleprompterSnapshot | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);

  const sendMessage = useCallback((message: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let hasPong = false;

    const fetchStartedAt = Date.now();
    void fetchInitialState()
      .then((initial) => {
        if (disposed) return;
        setSnapshot((prev) => prev ?? initial);
        if (!hasPong) {
          const now = Date.now();
          const rtt = Math.max(0, now - fetchStartedAt);
          setClockOffsetMs(initial.serverTimeMs + rtt / 2 - now);
        }
      })
      .catch(() => {
        // WebSocket connect will hydrate state once server is reachable
      });

    const connect = () => {
      if (disposed) return;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let localPingInterval: number | null = null;
      const clearLocalPing = () => {
        if (localPingInterval !== null) {
          window.clearInterval(localPingInterval);
          if (pingIntervalRef.current === localPingInterval) {
            pingIntervalRef.current = null;
          }
          localPingInterval = null;
        }
      };

      ws.addEventListener("open", () => {
        if (disposed || wsRef.current !== ws) return;
        setStatus("connected");
        setErrorMessage(null);

        ws.send(
          JSON.stringify({
            type: "hello",
            role,
            name: detectDeviceName(role),
          } satisfies ClientMessage),
        );

        const sendPing = () => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: "ping",
                clientSentAtMs: Date.now(),
              } satisfies ClientMessage),
            );
          }
        };

        sendPing();
        clearLocalPing();
        localPingInterval = window.setInterval(sendPing, 5000);
        pingIntervalRef.current = localPingInterval;
      });

      ws.addEventListener("message", (event) => {
        if (disposed || wsRef.current !== ws) return;
        try {
          const parsed = ServerMessageSchema.safeParse(
            JSON.parse(String(event.data)),
          );
          if (!parsed.success) return;

          const msg = parsed.data;
          if (msg.type === "state:snapshot") {
            setSnapshot(msg.snapshot);
          } else if (msg.type === "pong") {
            const now = Date.now();
            const rtt = Math.max(0, now - msg.clientSentAtMs);
            const estimatedOffset = msg.serverTimeMs + rtt / 2 - now;
            setLatencyMs(Math.round(rtt));
            if (!hasPong) {
              hasPong = true;
              setClockOffsetMs(estimatedOffset);
            } else {
              setClockOffsetMs((prev) => prev * 0.7 + estimatedOffset * 0.3);
            }
          } else if (msg.type === "error") {
            setErrorMessage(msg.message);
          }
        } catch {
          // ignore malformed messages
        }
      });

      ws.addEventListener("close", () => {
        clearLocalPing();
        if (disposed || wsRef.current !== ws) return;
        wsRef.current = null;
        setStatus("reconnecting");
        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
        }
        reconnectTimerRef.current = window.setTimeout(connect, 1200);
      });

      ws.addEventListener("error", () => {
        if (disposed || wsRef.current !== ws) return;
        ws.close();
      });
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pingIntervalRef.current !== null) {
        window.clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
      const activeWs = wsRef.current;
      wsRef.current = null;
      activeWs?.close();
    };
  }, [role]);

  const setPlayback = useCallback(
    (update: {
      isPlaying?: boolean;
      manualMode?: boolean;
      wordsPerMinute?: number;
    }) => {
      sendMessage({ type: "playback:set", ...update });
    },
    [sendMessage],
  );

  const seekProgress = useCallback(
    (progress: number, pauseIfPlaying = false) => {
      const clamped = Math.min(1, Math.max(0, progress));
      sendMessage({
        type: "playback:seek",
        progress: clamped,
        pauseIfPlaying,
      });
    },
    [sendMessage],
  );

  const nudgeProgress = useCallback(
    (deltaProgress: number) => {
      sendMessage({ type: "playback:nudge", deltaProgress });
    },
    [sendMessage],
  );

  const resetPlayback = useCallback(() => {
    sendMessage({ type: "playback:reset" });
  }, [sendMessage]);

  const updateDisplay = useCallback(
    (patch: DisplaySettingsPatch) => {
      sendMessage({ type: "display:update", patch });
    },
    [sendMessage],
  );

  const pushLiveScript = useCallback(
    (draftId: string, title: string, content: string) => {
      sendMessage({
        type: "script:live-update",
        draftId,
        title,
        content,
      });
    },
    [sendMessage],
  );

  const selectDraft = useCallback(
    async (draftId: string, resetScroll = true) => {
      const result = await selectDraftApi(draftId, resetScroll);
      setSnapshot(result.snapshot);
    },
    [],
  );

  const createDraft = useCallback(
    async (title: string, content: string, speakerId?: string | null) => {
      const result = await createDraftApi({
        title,
        content,
        selectImmediately: true,
        ...(speakerId !== undefined ? { speakerId } : {}),
      });
      setSnapshot(result.snapshot);
    },
    [],
  );

  const saveDraft = useCallback(
    async (id: string, title: string, content: string) => {
      const result = await updateDraftApi(id, { title, content });
      setSnapshot(result.snapshot);
    },
    [],
  );

  const saveDraftCopy = useCallback(
    async (
      sourceId: string,
      options?: {
        title?: string;
        content?: string;
        selectImmediately?: boolean;
      },
    ) => {
      const result = await copyDraftApi(sourceId, options);
      setSnapshot(result.snapshot);
    },
    [],
  );

  const deleteDraft = useCallback(async (id: string) => {
    const result = await deleteDraftApi(id);
    setSnapshot(result.snapshot);
  }, []);

  const assignDraftSpeaker = useCallback(
    async (draftId: string, speakerId: string | null) => {
      const result = await updateDraftApi(draftId, { speakerId });
      setSnapshot(result.snapshot);
    },
    [],
  );

  const selectSpeaker = useCallback(async (speakerId: string) => {
    const result = await selectSpeakerApi(speakerId);
    setSnapshot(result.snapshot);
  }, []);

  const createSpeaker = useCallback(
    async (input: {
      name: string;
      copyFromSpeakerId?: string;
      selectImmediately?: boolean;
    }) => {
      const result = await createSpeakerApi({
        selectImmediately: true,
        ...input,
      });
      setSnapshot(result.snapshot);
    },
    [],
  );

  const updateSpeaker = useCallback(
    async (id: string, patch: { name?: string }) => {
      const result = await updateSpeakerApi(id, patch);
      setSnapshot(result.snapshot);
    },
    [],
  );

  const deleteSpeaker = useCallback(async (id: string) => {
    const result = await deleteSpeakerApi(id);
    setSnapshot(result.snapshot);
  }, []);

  const exportConfig = useCallback(async () => {
    return await exportConfigApi();
  }, []);

  const importConfig = useCallback(async (config: unknown) => {
    const result = await importConfigApi(config);
    setSnapshot(result.snapshot);
  }, []);

  return {
    snapshot,
    status,
    latencyMs,
    clockOffsetMs,
    errorMessage,
    setPlayback,
    seekProgress,
    nudgeProgress,
    resetPlayback,
    updateDisplay,
    pushLiveScript,
    selectDraft,
    createDraft,
    saveDraft,
    saveDraftCopy,
    deleteDraft,
    assignDraftSpeaker,
    selectSpeaker,
    createSpeaker,
    updateSpeaker,
    deleteSpeaker,
    exportConfig,
    importConfig,
  };
}
