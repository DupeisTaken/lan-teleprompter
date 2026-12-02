import { ExternalLink, Maximize2, Pause, Play, RotateCcw } from "lucide-react";
import { useRef } from "react";
import {
  countWords,
  estimateDurationSeconds,
  formatDuration,
} from "../../shared/pace.js";
import type { TeleprompterSnapshot } from "../../shared/protocol.js";
import { TeleprompterCanvas } from "./TeleprompterCanvas.js";

export interface StudioPreviewPaneProps {
  snapshot: TeleprompterSnapshot;
  progress: number;
  onTogglePlay: () => void;
  onReset: () => void;
  onManualSeek: (progress: number) => void;
}

export function StudioPreviewPane({
  snapshot,
  progress,
  onTogglePlay,
  onReset,
  onManualSeek,
}: StudioPreviewPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wordCount = countWords(snapshot.liveContent);
  const totalSeconds = estimateDurationSeconds(
    wordCount,
    snapshot.playback.wordsPerMinute,
  );
  const elapsedSeconds = totalSeconds * progress;
  const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.().catch(() => undefined);
    }
  };

  return (
    <section
      ref={containerRef}
      aria-label="Live Teleprompter Preview"
      className="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-xl border border-zinc-800 bg-black shadow-2xl"
    >
      {/* Preview top status strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950/95 px-3.5 py-2 text-xs">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold tracking-wide uppercase ${
              snapshot.playback.isPlaying
                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                : snapshot.playback.manualMode
                  ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                  : "bg-zinc-800 text-zinc-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                snapshot.playback.isPlaying
                  ? "animate-pulse bg-emerald-400"
                  : snapshot.playback.manualMode
                    ? "bg-amber-400"
                    : "bg-zinc-400"
              }`}
            />
            {snapshot.playback.isPlaying
              ? "Scrolling Live"
              : snapshot.playback.manualMode
                ? "Manual Scroll"
                : "Paused"}
          </span>

          <span className="max-w-[200px] truncate font-medium text-zinc-200 sm:max-w-[280px]">
            {snapshot.liveTitle || "Untitled Draft"}
          </span>
        </div>

        <div className="flex items-center gap-2 text-zinc-400">
          <span className="hidden tabular-nums sm:inline">
            {snapshot.playback.wordsPerMinute} WPM
          </span>
          <span className="hidden text-zinc-700 sm:inline">•</span>
          <span className="tabular-nums">
            {formatDuration(elapsedSeconds)} / {formatDuration(totalSeconds)}
          </span>
          <span className="text-zinc-700">•</span>
          <span className="text-zinc-300 tabular-nums">
            -{formatDuration(remainingSeconds)}
          </span>

          <div className="ml-1 flex items-center gap-1">
            <button
              type="button"
              onClick={onTogglePlay}
              title={
                snapshot.playback.isPlaying ? "Pause (Space)" : "Play (Space)"
              }
              className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
            >
              {snapshot.playback.isPlaying ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onReset}
              title="Reset to top"
              className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFullscreen}
              title="Fullscreen preview"
              className="rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <a
              href="/display"
              target="_blank"
              rel="noreferrer"
              title="Open dedicated Fullscreen Display window (/display)"
              className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/20"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="hidden md:inline">Display</span>
            </a>
          </div>
        </div>
      </div>

      {/* Live Teleprompter Viewport */}
      <TeleprompterCanvas
        content={snapshot.liveContent}
        display={snapshot.display}
        progress={progress}
        isPlaying={snapshot.playback.isPlaying}
        manualMode={snapshot.playback.manualMode}
        previewScale={0.82}
        onManualSeek={onManualSeek}
        className="min-h-[340px] flex-1"
      />

      {/* Interactive bottom progress bar */}
      <div className="flex items-center gap-3 border-t border-zinc-800/90 bg-zinc-950/95 px-3.5 py-2">
        <span className="w-10 text-right text-[11px] font-medium text-zinc-400 tabular-nums">
          {Math.round(progress * 100)}%
        </span>
        <input
          type="range"
          min={0}
          max={1000}
          value={Math.round(progress * 1000)}
          onChange={(e) => onManualSeek(Number(e.target.value) / 1000)}
          aria-label="Teleprompter preview scroll position"
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-zinc-800 accent-sky-400"
        />
        <span className="hidden text-[11px] text-zinc-500 sm:inline">
          Scroll wheel or drag canvas to scrub
        </span>
      </div>
    </section>
  );
}
