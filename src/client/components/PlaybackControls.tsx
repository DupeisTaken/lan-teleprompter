import {
  ArrowDown,
  ArrowUp,
  Hand,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import {
  analyzeSpeech,
  estimateDurationSeconds,
  formatDuration,
} from "../../shared/pace.js";
import { MAX_WPM, MIN_WPM, type PlaybackState } from "../../shared/protocol.js";

const SPEED_PRESETS = [100, 135, 165, 200] as const;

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
  const analysis = analyzeSpeech(liveContent);
  const totalSec = estimateDurationSeconds(
    analysis.weightedWords,
    playback.wordsPerMinute,
  );

  const adjustWpm = (delta: number) => {
    const next = Math.min(
      MAX_WPM,
      Math.max(MIN_WPM, playback.wordsPerMinute + delta),
    );
    onSetPlayback({ wordsPerMinute: next });
  };

  return (
    <div className="border-b border-[#22252e] px-4 py-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
          Playback
        </span>
        <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
          {analysis.rawWords}w · {formatDuration(totalSec)}
        </span>
      </div>

      {/* Primary Transport */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onSetPlayback({ isPlaying: !playback.isPlaying })}
          className={`flex items-center justify-center gap-1.5 rounded px-3 py-2 text-xs font-semibold transition ${
            playback.isPlaying
              ? "bg-red-600 text-white hover:bg-red-500"
              : "bg-zinc-100 text-zinc-950 hover:bg-white"
          }`}
        >
          {playback.isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5" />
              Pause
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              Play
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
          className={`flex items-center justify-center gap-1.5 rounded border px-3 py-2 text-xs font-medium transition ${
            playback.manualMode
              ? "border-zinc-200 bg-zinc-200 text-zinc-950"
              : "border-[#2a2d38] bg-[#171920] text-zinc-200 hover:border-zinc-500 hover:text-white"
          }`}
        >
          <Hand className="h-3.5 w-3.5" />
          Manual
        </button>

        <button
          type="button"
          onClick={onReset}
          className="flex items-center justify-center gap-1.5 rounded border border-[#2a2d38] bg-[#171920] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Top
        </button>
      </div>

      {/* Speed (WPM) */}
      <div className="mt-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="speed-wpm-slider" className="text-zinc-400">
            Speed
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustWpm(-5)}
              aria-label="Decrease scrolling speed by 5 WPM"
              className="rounded border border-[#2a2d38] bg-[#171920] p-1 text-zinc-300 transition hover:border-zinc-500 hover:text-white"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span
              data-testid="current-wpm-value"
              className="min-w-[68px] text-center font-mono text-xs font-semibold text-zinc-100 tabular-nums"
            >
              {playback.wordsPerMinute} WPM
            </span>
            <button
              type="button"
              onClick={() => adjustWpm(5)}
              aria-label="Increase scrolling speed by 5 WPM"
              className="rounded border border-[#2a2d38] bg-[#171920] p-1 text-zinc-300 transition hover:border-zinc-500 hover:text-white"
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
          className="studio-range w-full"
        />

        <div className="grid grid-cols-4 gap-1">
          {SPEED_PRESETS.map((wpm) => {
            const active = Math.abs(playback.wordsPerMinute - wpm) <= 2;
            return (
              <button
                key={wpm}
                type="button"
                onClick={() => onSetPlayback({ wordsPerMinute: wpm })}
                className={`rounded border py-1 font-mono text-[11px] tabular-nums transition ${
                  active
                    ? "border-zinc-300 bg-zinc-200 font-semibold text-zinc-950"
                    : "border-[#252832] bg-[#14161c] text-zinc-400 hover:border-zinc-500 hover:text-zinc-100"
                }`}
              >
                {wpm}
              </button>
            );
          })}
        </div>
      </div>

      {/* Manual Position Scrubber */}
      <div className="mt-3.5 space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="manual-scroll-slider" className="text-zinc-400">
            Position
          </label>
          <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
            {Math.round(progress * 100)}%
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onNudge(-0.06)}
            title="Scroll up 6%"
            aria-label="Scroll up"
            className="inline-flex items-center justify-center rounded border border-[#2a2d38] bg-[#171920] px-2 py-1 text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>

          <input
            id="manual-scroll-slider"
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => onSeek(Number(e.target.value) / 1000)}
            className="studio-range flex-1"
          />

          <button
            type="button"
            onClick={() => onNudge(0.06)}
            title="Scroll down 6%"
            aria-label="Scroll down"
            className="inline-flex items-center justify-center rounded border border-[#2a2d38] bg-[#171920] px-2 py-1 text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
