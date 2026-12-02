import {
  ArrowLeft,
  FlipHorizontal2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { countWords } from "../../shared/pace.js";
import { MAX_WPM, MIN_WPM } from "../../shared/protocol.js";
import { useRafProgress } from "../hooks/useRafProgress.js";
import { useTeleprompterClient } from "../hooks/useTeleprompterClient.js";
import { useWakeLock } from "../hooks/useWakeLock.js";
import { TeleprompterCanvas } from "./TeleprompterCanvas.js";

export function DisplayPage() {
  const client = useTeleprompterClient("display");
  const { snapshot, status, latencyMs, clockOffsetMs } = client;

  const wordCount = snapshot ? countWords(snapshot.liveContent) : 0;
  const progress = useRafProgress(
    snapshot?.playback ?? null,
    wordCount,
    clockOffsetMs,
  );

  useWakeLock(true);

  const [hudVisible, setHudVisible] = useState(true);
  const hudTimerRef = useRef<number | null>(null);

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

  // Keyboard & presenter clicker controls on fullscreen display
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!snapshot) return;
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
      <div className="flex h-full items-center justify-center bg-black text-sm text-zinc-400">
        Connecting to LAN Teleprompter host...
      </div>
    );
  }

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
      <TeleprompterCanvas
        content={snapshot.liveContent}
        display={snapshot.display}
        progress={progress}
        isPlaying={snapshot.playback.isPlaying}
        manualMode={snapshot.playback.manualMode}
        previewScale={1}
        onManualSeek={(next) => client.seekProgress(next)}
        className="h-full w-full flex-1"
      />

      {/* Auto-hiding minimal HUD */}
      <div
        className={`pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between p-4 transition-opacity duration-300 ${
          hudVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-950/85 px-3 py-1.5 text-xs text-zinc-200 backdrop-blur-md">
          <a
            href="/"
            className="inline-flex items-center gap-1 text-zinc-300 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Studio
          </a>
          <span className="text-zinc-700">|</span>
          <span className="inline-flex items-center gap-1.5">
            {status === "connected" ? (
              <Wifi className="h-3 w-3 text-emerald-400" />
            ) : (
              <WifiOff className="h-3 w-3 text-amber-400" />
            )}
            <span className="tabular-nums">
              {snapshot.playback.wordsPerMinute} WPM
              {latencyMs !== null ? ` · ${latencyMs}ms` : ""}
            </span>
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950/85 p-1.5 backdrop-blur-md">
          <button
            type="button"
            onClick={() =>
              client.setPlayback({ isPlaying: !snapshot.playback.isPlaying })
            }
            title="Play / Pause (Space)"
            className="rounded-full bg-sky-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400"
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
            className="rounded-full p-1.5 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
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
            className={`rounded-full p-1.5 transition ${
              snapshot.display.mirrorHorizontal
                ? "bg-sky-500/20 text-sky-300"
                : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen (F)"
            className="rounded-full p-1.5 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
