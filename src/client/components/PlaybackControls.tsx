import {
  ArrowDown,
  ArrowUp,
  Gauge,
  Hand,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import {
  countWords,
  estimateDurationSeconds,
  formatDuration,
} from "../../shared/pace.js";
import { MAX_WPM, MIN_WPM, type PlaybackState } from "../../shared/protocol.js";

const SPEED_PRESETS = [
  { label: "Slow", wpm: 100 },
  { label: "Natural", wpm: 135 },
  { label: "Brisk", wpm: 165 },
  { label: "Fast", wpm: 200 },
] as const;

export interface PlaybackControlsProps {
  playback: PlaybackState;
  liveContent: string;
  progress: number;
  onSetPlayback: (update: {
    isPlaying?: boolean;
    manualMode?: boolean;
    wordsPerMinute?: number;
  }) => void;
  onSeek: (progress: number) => void;
  onNudge: (deltaProgress: number) => void;
  onReset: () => void;
}

export function PlaybackControls({
  playback,
  liveContent,
  progress,
  onSetPlayback,
  onSeek,
  onNudge,
  onReset,
}: PlaybackControlsProps) {
  const words = countWords(liveContent);
  const totalSec = estimateDurationSeconds(words, playback.wordsPerMinute);

  const adjustWpm = (delta: number) => {
    const next = Math.min(
      MAX_WPM,
      Math.max(MIN_WPM, playback.wordsPerMinute + delta),
    );
    onSetPlayback({ wordsPerMinute: next });
  };

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Playback &amp; Scrolling
          </h2>
        </div>
        <span className="text-xs text-zinc-400 tabular-nums">
          {words} words • ~{formatDuration(totalSec)}
        </span>
      </div>

      {/* Primary Transport Row */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onSetPlayback({ isPlaying: !playback.isPlaying })}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
            playback.isPlaying
              ? "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
              : "bg-sky-500 text-zinc-950 hover:bg-sky-400"
          }`}
        >
          {playback.isPlaying ? (
            <>
              <Pause className="h-4 w-4" />
              Pause
            </>
          ) : (
            <>
              <Play className="h-4 w-4" />
              Auto-Scroll
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() =>
            onSetPlayback({
              manualMode: !playback.manualMode,
              isPlaying: false,
            })
          }
          aria-pressed={playback.manualMode}
          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
            playback.manualMode
              ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
              : "border-zinc-700 bg-zinc-800/80 text-zinc-200 hover:bg-zinc-800"
          }`}
        >
          <Hand className="h-4 w-4" />
          Manual
        </button>

        <button
          type="button"
          onClick={onReset}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
        >
          <RotateCcw className="h-4 w-4" />
          Top
        </button>
      </div>

      {/* Scrolling Speed (WPM) */}
      <div className="mt-4 space-y-2 border-t border-zinc-800/80 pt-3.5">
        <div className="flex items-center justify-between text-xs">
          <label
            htmlFor="speed-wpm-slider"
            className="font-medium text-zinc-300"
          >
            Scrolling Speed
          </label>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustWpm(-5)}
              aria-label="Decrease scrolling speed by 5 WPM"
              className="rounded border border-zinc-700 bg-zinc-800 p-1 text-zinc-300 transition hover:bg-zinc-700"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span
              data-testid="current-wpm-value"
              className="min-w-[64px] text-center font-semibold text-sky-300 tabular-nums"
            >
              {playback.wordsPerMinute} WPM
            </span>
            <button
              type="button"
              onClick={() => adjustWpm(5)}
              aria-label="Increase scrolling speed by 5 WPM"
              className="rounded border border-zinc-700 bg-zinc-800 p-1 text-zinc-300 transition hover:bg-zinc-700"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>

        <input
          id="speed-wpm-slider"
          type="range"
          min={MIN_WPM}
          max={MAX_WPM}
          step={1}
          value={playback.wordsPerMinute}
          onChange={(e) =>
            onSetPlayback({ wordsPerMinute: Number(e.target.value) })
          }
          className="h-2 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-sky-400"
        />

        <div className="grid grid-cols-4 gap-1.5 pt-0.5">
          {SPEED_PRESETS.map((preset) => {
            const active = Math.abs(playback.wordsPerMinute - preset.wpm) <= 2;
            return (
              <button
                key={preset.wpm}
                type="button"
                onClick={() => onSetPlayback({ wordsPerMinute: preset.wpm })}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                    : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {preset.label} · {preset.wpm}
              </button>
            );
          })}
        </div>
      </div>

      {/* Manual Scrubbing & Nudge */}
      <div className="mt-4 space-y-2 border-t border-zinc-800/80 pt-3.5">
        <div className="flex items-center justify-between text-xs">
          <label
            htmlFor="manual-scroll-slider"
            className="font-medium text-zinc-300"
          >
            Manual Scroll Position
          </label>
          <span className="font-mono text-zinc-400 tabular-nums">
            {Math.round(progress * 100)}%
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNudge(-0.06)}
            title="Scroll up 6%"
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs text-zinc-200 transition hover:bg-zinc-700"
          >
            <ArrowUp className="h-3.5 w-3.5" />
            Up
          </button>

          <input
            id="manual-scroll-slider"
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => onSeek(Number(e.target.value) / 1000)}
            className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-zinc-800 accent-amber-400"
          />

          <button
            type="button"
            onClick={() => onNudge(0.06)}
            title="Scroll down 6%"
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs text-zinc-200 transition hover:bg-zinc-700"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            Down
          </button>
        </div>
      </div>
    </div>
  );
}
