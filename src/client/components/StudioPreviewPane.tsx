import {
  ExternalLink,
  Maximize2,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  User,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ASPECT_RATIO_OPTIONS,
  MAX_CUSTOM_ASPECT,
  MIN_CUSTOM_ASPECT,
  computeVirtualStageSize,
  fitAspectBox,
  formatAspectRatioLabel,
  formatLinesPerScreen,
  resolveAspectRatioValue,
} from "../../shared/display.js";
import {
  analyzeSpeech,
  estimateDurationSeconds,
  formatDuration,
} from "../../shared/pace.js";
import type {
  DisplaySettingsPatch,
  TeleprompterSnapshot,
} from "../../shared/protocol.js";
import { TeleprompterCanvas } from "./TeleprompterCanvas.js";

export interface StudioPreviewPaneProps {
  snapshot: TeleprompterSnapshot;
  progress: number;
  onTogglePlay: () => void;
  onReset: () => void;
  onManualSeek: (progress: number) => void;
  onUpdateDisplay: (patch: DisplaySettingsPatch) => void;
}

export function StudioPreviewPane({
  snapshot,
  progress,
  onTogglePlay,
  onReset,
  onManualSeek,
  onUpdateDisplay,
}: StudioPreviewPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageWellRef = useRef<HTMLDivElement | null>(null);
  const [matteSize, setMatteSize] = useState({ width: 640, height: 360 });

  const activeSpeaker =
    snapshot.speakers.find((s) => s.id === snapshot.activeSpeakerId) ??
    snapshot.speakers[0];
  const analysis = analyzeSpeech(snapshot.liveContent);
  const totalSeconds = estimateDurationSeconds(
    analysis.weightedWords,
    snapshot.playback.wordsPerMinute,
  );
  const elapsedSeconds = totalSeconds * progress;
  const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);

  const measureMatte = () => {
    const well = stageWellRef.current;
    if (!well) return;
    if (well.clientWidth > 0 && well.clientHeight > 0) {
      setMatteSize({
        width: well.clientWidth,
        height: well.clientHeight,
      });
    }
  };

  useLayoutEffect(() => {
    measureMatte();
  }, []);

  useEffect(() => {
    const well = stageWellRef.current;
    if (!well || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureMatte());
    observer.observe(well);
    return () => observer.disconnect();
  }, []);

  const ratio = resolveAspectRatioValue(
    snapshot.display.aspectRatio,
    snapshot.display.customAspectWidth,
    snapshot.display.customAspectHeight,
  );
  const aspectLabel = formatAspectRatioLabel(
    snapshot.display.aspectRatio,
    snapshot.display.customAspectWidth,
    snapshot.display.customAspectHeight,
  );
  const stageSize = computeVirtualStageSize(ratio);

  const mattePadding = matteSize.width < 480 ? 12 : 24;
  const availWidth = Math.max(120, matteSize.width - mattePadding * 2);
  const availHeight = Math.max(120, matteSize.height - mattePadding * 2);
  const previewBox = fitAspectBox(availWidth, availHeight, ratio);
  const previewScale =
    previewBox.height > 0 ? previewBox.height / stageSize.height : 0.333;

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.().catch(() => undefined);
    }
  };

  const handleCustomDimension = (
    field: "customAspectWidth" | "customAspectHeight",
    raw: string,
  ) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(
      MAX_CUSTOM_ASPECT,
      Math.max(MIN_CUSTOM_ASPECT, parsed),
    );
    onUpdateDisplay({ aspectRatio: "custom", [field]: clamped });
  };

  return (
    <section
      ref={containerRef}
      aria-label="Live Teleprompter Preview"
      className="flex min-h-[420px] flex-1 flex-col overflow-hidden bg-[#08090b]"
    >
      {/* Slim broadcast preview bar */}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-[#22252e] bg-[#101116] px-3.5 py-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium tracking-wider uppercase">
            <span
              className={`h-2 w-2 rounded-full ${
                snapshot.playback.isPlaying
                  ? "bg-red-500"
                  : snapshot.playback.manualMode
                    ? "bg-zinc-200"
                    : "bg-zinc-600"
              }`}
            />
            <span
              className={
                snapshot.playback.isPlaying ? "text-red-400" : "text-zinc-400"
              }
            >
              {snapshot.playback.isPlaying
                ? "Live"
                : snapshot.playback.manualMode
                  ? "Manual"
                  : "Standby"}
            </span>
          </span>

          <span className="text-zinc-700">/</span>

          <span
            data-testid="preview-live-title"
            className="truncate font-medium text-zinc-200"
          >
            {snapshot.liveTitle || "Untitled"}
          </span>
        </div>

        <div className="flex items-center gap-2.5 font-mono text-[11px] text-zinc-400 tabular-nums">
          {activeSpeaker && (
            <span
              data-testid="preview-active-speaker"
              className="inline-flex max-w-[160px] items-center gap-1 rounded border border-[#262934] bg-[#171920] px-2 py-0.5 font-sans text-[11px] font-medium text-zinc-200"
            >
              <User className="h-3 w-3 shrink-0 text-zinc-400" />
              <span className="truncate">{activeSpeaker.name}</span>
            </span>
          )}
          <span className="hidden sm:inline">
            {snapshot.playback.wordsPerMinute} WPM
          </span>
          <span className="text-zinc-700">|</span>
          <span>
            {formatDuration(elapsedSeconds)} / {formatDuration(totalSeconds)}
          </span>
          <span className="text-zinc-500">
            (-{formatDuration(remainingSeconds)})
          </span>

          <div className="ml-1 flex items-center gap-1">
            <button
              type="button"
              onClick={onTogglePlay}
              title={
                snapshot.playback.isPlaying ? "Pause (Space)" : "Play (Space)"
              }
              className="rounded border border-[#2a2d38] bg-[#171920] p-1 text-zinc-200 transition hover:border-zinc-500 hover:text-white"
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
              className="rounded border border-[#2a2d38] bg-[#171920] p-1 text-zinc-300 transition hover:border-zinc-500 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFullscreen}
              title="Fullscreen preview"
              className="rounded border border-[#2a2d38] bg-[#171920] p-1 text-zinc-300 transition hover:border-zinc-500 hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <a
              href="/display"
              target="_blank"
              rel="noreferrer"
              title="Open dedicated Fullscreen Display (/display)"
              className="inline-flex items-center gap-1 rounded border border-[#2a2d38] bg-[#171920] px-2 py-1 font-sans text-[11px] font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="hidden md:inline">Display</span>
            </a>
          </div>
        </div>
      </div>

      {/* Aspect-locked WYSIWYG mini stage monitor inside dark studio matte */}
      <div
        ref={stageWellRef}
        className="relative min-h-[260px] flex-1 overflow-hidden bg-[#050608]"
      >
        <div
          data-testid="studio-preview-screen"
          data-aspect-ratio={aspectLabel}
          data-virtual-width={stageSize.width}
          data-virtual-height={stageSize.height}
          style={{
            width: `${Math.round(previewBox.width)}px`,
            height: `${Math.round(previewBox.height)}px`,
          }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[3px] border border-[#2b303c] shadow-[0_14px_40px_rgba(0,0,0,0.72)] ring-1 ring-white/[0.04]"
        >
          <div
            style={{
              width: `${stageSize.width}px`,
              height: `${stageSize.height}px`,
              transform: `scale(${previewScale})`,
              transformOrigin: "top left",
            }}
          >
            <TeleprompterCanvas
              content={snapshot.liveContent}
              display={snapshot.display}
              progress={progress}
              isPlaying={snapshot.playback.isPlaying}
              manualMode={snapshot.playback.manualMode}
              virtualWidth={stageSize.width}
              virtualHeight={stageSize.height}
              interactionScale={previewScale}
              onManualSeek={onManualSeek}
              className="h-full w-full"
            />
          </div>
        </div>
      </div>

      {/* Preview screen aspect ratio & geometry strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1e212b] bg-[#0c0d12] px-3.5 py-1.5 text-[11px]">
        <div className="flex items-center gap-2 font-mono text-zinc-400 tabular-nums">
          <Monitor className="h-3.5 w-3.5 text-zinc-500" />
          <span className="text-zinc-300">{aspectLabel}</span>
          <span className="text-zinc-700">·</span>
          <span>
            {formatLinesPerScreen(snapshot.display.linesPerScreen)} lines/screen
          </span>
        </div>

        <div
          role="group"
          aria-label="Preview screen aspect ratio"
          className="flex flex-wrap items-center gap-1"
        >
          {ASPECT_RATIO_OPTIONS.map((option) => {
            const active = snapshot.display.aspectRatio === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                title={option.note}
                onClick={() => onUpdateDisplay({ aspectRatio: option.id })}
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition ${
                  active
                    ? "border-zinc-200 bg-zinc-100 font-semibold text-zinc-950"
                    : "border-[#262934] bg-[#14161c] text-zinc-400 hover:border-zinc-500 hover:text-zinc-100"
                }`}
              >
                {option.label}
              </button>
            );
          })}

          {snapshot.display.aspectRatio === "custom" && (
            <div className="ml-1 flex items-center gap-1 font-mono text-[10px] text-zinc-400">
              <input
                type="number"
                aria-label="Custom aspect width"
                min={MIN_CUSTOM_ASPECT}
                max={MAX_CUSTOM_ASPECT}
                value={snapshot.display.customAspectWidth}
                onChange={(e) =>
                  handleCustomDimension("customAspectWidth", e.target.value)
                }
                className="w-12 rounded border border-[#2a2d38] bg-[#0a0b0e] px-1.5 py-0.5 text-center text-zinc-100 tabular-nums focus:border-zinc-400 focus:outline-none"
              />
              <span className="text-zinc-600">:</span>
              <input
                type="number"
                aria-label="Custom aspect height"
                min={MIN_CUSTOM_ASPECT}
                max={MAX_CUSTOM_ASPECT}
                value={snapshot.display.customAspectHeight}
                onChange={(e) =>
                  handleCustomDimension("customAspectHeight", e.target.value)
                }
                className="w-12 rounded border border-[#2a2d38] bg-[#0a0b0e] px-1.5 py-0.5 text-center text-zinc-100 tabular-nums focus:border-zinc-400 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Minimal scrub bar */}
      <div className="flex h-9 items-center gap-3 border-t border-[#22252e] bg-[#101116] px-3.5">
        <span className="w-9 text-right font-mono text-[11px] text-zinc-400 tabular-nums">
          {Math.round(progress * 100)}%
        </span>
        <input
          type="range"
          min={0}
          max={1000}
          value={Math.round(progress * 1000)}
          onChange={(e) => onManualSeek(Number(e.target.value) / 1000)}
          aria-label="Teleprompter preview scroll position"
          className="studio-range flex-1"
        />
        <span className="hidden text-[11px] text-zinc-500 sm:inline">
          Wheel or drag to scrub
        </span>
      </div>
    </section>
  );
}
