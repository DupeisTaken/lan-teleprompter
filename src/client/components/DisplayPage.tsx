import {
  ArrowLeft,
  FlipHorizontal2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { analyzeSpeech } from "../../shared/pace.js";
import { MAX_WPM, MIN_WPM } from "../../shared/protocol.js";
import { useRafProgress } from "../hooks/useRafProgress.js";
import {
  useTeleprompterClient,
  type TeleprompterClientApi,
} from "../hooks/useTeleprompterClient.js";
import { useWakeLock } from "../hooks/useWakeLock.js";
import {
  handleTeleprompterEnterKey,
  isEditableEventTarget,
} from "../lib/keyboard.js";
import { TeleprompterStage } from "./TeleprompterStage.js";

export interface DisplayWorkspaceProps {
  client: TeleprompterClientApi;
}

export function DisplayWorkspace({ client }: DisplayWorkspaceProps) {
  const { snapshot, status, latencyMs, clockOffsetMs } = client;

  const weightedWords = snapshot
    ? analyzeSpeech(snapshot.liveContent).weightedWords
    : 0;
  const progress = useRafProgress(
    snapshot?.playback ?? null,
    weightedWords,
    clockOffsetMs,
  );

  useWakeLock(true);

  const [hudVisible, setHudVisible] = useState(true);
  const hudTimerRef = useRef<number | null>(null);
  const textHeightRef = useRef(900);
  const handleTextHeightChange = useCallback((heightPx: number) => {
    textHeightRef.current = heightPx;
  }, []);

  const revealHud = useCallback(() => {
    setHudVisible(true);
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      setHudVisible(false);
    }, 2600);
  }, []);

  useEffect(() => {
    revealHud();
    return () => {
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
      }
    };
  }, [revealHud]);

  // Keyboard & clicker controls on fullscreen display
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!snapshot || event.defaultPrevented || event.isComposing) return;
      if (isEditableEventTarget(event.target)) return;

      if (
        handleTeleprompterEnterKey(event, {
          display: snapshot.display,
          textHeightPx: textHeightRef.current,
          onNudge: client.nudgeProgress,
        })
      ) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        client.setPlayback({ isPlaying: !snapshot.playback.isPlaying });
      } else if (event.code === "ArrowUp") {
        event.preventDefault();
        client.nudgeProgress(-0.04);
      } else if (event.code === "ArrowDown") {
        event.preventDefault();
        client.nudgeProgress(0.04);
      } else if (event.code === "ArrowRight") {
        event.preventDefault();
        client.setPlayback({
          wordsPerMinute: Math.min(
            MAX_WPM,
            snapshot.playback.wordsPerMinute + 5,
          ),
        });
      } else if (event.code === "ArrowLeft") {
        event.preventDefault();
        client.setPlayback({
          wordsPerMinute: Math.max(
            MIN_WPM,
            snapshot.playback.wordsPerMinute - 5,
          ),
        });
      } else if (event.key.toLowerCase() === "r") {
        client.resetPlayback();
      } else if (event.key.toLowerCase() === "m") {
        client.updateDisplay({
          mirrorHorizontal: !snapshot.display.mirrorHorizontal,
        });
      } else if (event.key.toLowerCase() === "f") {
        if (document.fullscreenElement) {
          void document.exitFullscreen();
        } else {
          void document.documentElement
            .requestFullscreen?.()
            .catch(() => undefined);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [client, snapshot]);

  if (!snapshot) {
    return (
      <div className="flex h-full items-center justify-center bg-[#08090b] font-mono text-xs text-zinc-400">
        Connecting...
      </div>
    );
  }

  const activeSpeaker =
    snapshot.speakers.find((s) => s.id === snapshot.activeSpeakerId) ??
    snapshot.speakers[0];

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void document.documentElement
        .requestFullscreen?.()
        .catch(() => undefined);
    }
  };

  return (
    <div
      onMouseMove={revealHud}
      onTouchStart={revealHud}
      className="relative flex h-full w-full flex-col overflow-hidden bg-black"
    >
      <TeleprompterStage
        content={snapshot.liveContent}
        display={snapshot.display}
        progress={progress}
        isPlaying={snapshot.playback.isPlaying}
        manualMode={snapshot.playback.manualMode}
        onManualSeek={(next) => client.seekProgress(next)}
        onTextHeightChange={handleTextHeightChange}
        mattePadding={0}
        defaultContainerSize={{ width: 1280, height: 720 }}
        screenTestId="display-screen"
        matteClassName="bg-black"
      />

      {/* Minimal auto-hiding HUD */}
      <div
        className={`pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between p-3.5 transition-opacity duration-300 ${
          hudVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="pointer-events-auto flex items-center gap-2.5 rounded border border-[#262934] bg-[#101116]/90 px-3 py-1.5 text-xs text-zinc-200">
          <a
            href="/"
            className="inline-flex items-center gap-1 text-zinc-300 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Studio
          </a>
          <span className="h-3 w-px bg-[#2a2d38]" />
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                status === "connected" ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {activeSpeaker ? `${activeSpeaker.name} · ` : ""}
            {snapshot.playback.wordsPerMinute} WPM
            {latencyMs !== null ? ` · ${latencyMs}ms` : ""}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded border border-[#262934] bg-[#101116]/90 p-1">
          <button
            type="button"
            onClick={() =>
              client.setPlayback({ isPlaying: !snapshot.playback.isPlaying })
            }
            title="Play / Pause (Space)"
            className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
              snapshot.playback.isPlaying
                ? "bg-red-600 text-white hover:bg-red-500"
                : "bg-zinc-100 text-zinc-950 hover:bg-white"
            }`}
          >
            {snapshot.playback.isPlaying ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => client.resetPlayback()}
            title="Reset to Top (R)"
            className="rounded p-1.5 text-zinc-300 transition hover:bg-[#1a1d26] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              client.updateDisplay({
                mirrorHorizontal: !snapshot.display.mirrorHorizontal,
              })
            }
            title="Mirror Horizontal (M)"
            className={`rounded p-1.5 transition ${
              snapshot.display.mirrorHorizontal
                ? "bg-zinc-200 text-zinc-950"
                : "text-zinc-300 hover:bg-[#1a1d26] hover:text-white"
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen (F)"
            className="rounded p-1.5 text-zinc-300 transition hover:bg-[#1a1d26] hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function DisplayPage() {
  const client = useTeleprompterClient("display");
  return <DisplayWorkspace client={client} />;
}
