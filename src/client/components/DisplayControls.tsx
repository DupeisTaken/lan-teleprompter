import {
  ChevronDown,
  ChevronUp,
  FlipHorizontal2,
  FlipVertical2,
  SlidersHorizontal,
} from "lucide-react";
import { useState } from "react";
import {
  MAX_FADE_DEPTH_PCT,
  MAX_FONT_SIZE_PX,
  MIN_FADE_DEPTH_PCT,
  MIN_FONT_SIZE_PX,
  type DisplaySettings,
  type DisplaySettingsPatch,
  type DisplayTheme,
} from "../../shared/protocol.js";

const THEMES: Array<{ id: DisplayTheme; label: string }> = [
  { id: "studio-dark", label: "Studio Black" },
  { id: "paper-light", label: "Paper Light" },
  { id: "amber-contrast", label: "Amber Contrast" },
];

export interface DisplayControlsProps {
  display: DisplaySettings;
  onUpdateDisplay: (patch: DisplaySettingsPatch) => void;
}

export function DisplayControls({
  display,
  onUpdateDisplay,
}: DisplayControlsProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between text-left"
      >
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Display, Fade &amp; Mirror
          </h2>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-zinc-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-zinc-400" />
        )}
      </button>

      {expanded && (
        <div className="mt-3.5 space-y-3 border-t border-zinc-800/80 pt-3.5 text-xs">
          {/* Font Size */}
          <div className="space-y-1">
            <div className="flex justify-between text-zinc-300">
              <label htmlFor="display-font-size">Text Size</label>
              <span className="text-zinc-400 tabular-nums">
                {display.fontSizePx}px
              </span>
            </div>
            <input
              id="display-font-size"
              type="range"
              min={MIN_FONT_SIZE_PX}
              max={MAX_FONT_SIZE_PX}
              value={display.fontSizePx}
              onChange={(e) =>
                onUpdateDisplay({ fontSizePx: Number(e.target.value) })
              }
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-sky-400"
            />
          </div>

          {/* Top & Bottom Row Fade */}
          <div className="space-y-1">
            <div className="flex justify-between text-zinc-300">
              <label htmlFor="display-fade-depth">
                Top &amp; Bottom Edge Fade
              </label>
              <span className="text-zinc-400 tabular-nums">
                {display.fadeDepthPct}%
              </span>
            </div>
            <input
              id="display-fade-depth"
              type="range"
              min={MIN_FADE_DEPTH_PCT}
              max={MAX_FADE_DEPTH_PCT}
              value={display.fadeDepthPct}
              onChange={(e) =>
                onUpdateDisplay({ fadeDepthPct: Number(e.target.value) })
              }
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-sky-400"
            />
          </div>

          {/* Line Height & Side Margins */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-zinc-300">
                <label htmlFor="display-line-height">Line Spacing</label>
                <span className="text-zinc-400 tabular-nums">
                  {display.lineHeight.toFixed(2)}
                </span>
              </div>
              <input
                id="display-line-height"
                type="range"
                min={1.15}
                max={2.2}
                step={0.05}
                value={display.lineHeight}
                onChange={(e) =>
                  onUpdateDisplay({ lineHeight: Number(e.target.value) })
                }
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-sky-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-zinc-300">
                <label htmlFor="display-margins">Side Margins</label>
                <span className="text-zinc-400 tabular-nums">
                  {display.horizontalPaddingPct}%
                </span>
              </div>
              <input
                id="display-margins"
                type="range"
                min={4}
                max={28}
                step={1}
                value={display.horizontalPaddingPct}
                onChange={(e) =>
                  onUpdateDisplay({
                    horizontalPaddingPct: Number(e.target.value),
                  })
                }
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-sky-400"
              />
            </div>
          </div>

          {/* Mirror & Guide Toggles */}
          <div className="grid grid-cols-3 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() =>
                onUpdateDisplay({ mirrorHorizontal: !display.mirrorHorizontal })
              }
              aria-pressed={display.mirrorHorizontal}
              className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 font-medium transition ${
                display.mirrorHorizontal
                  ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                  : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              Mirror X
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateDisplay({ mirrorVertical: !display.mirrorVertical })
              }
              aria-pressed={display.mirrorVertical}
              className={`flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 font-medium transition ${
                display.mirrorVertical
                  ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                  : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
              Mirror Y
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateDisplay({ showReadingGuide: !display.showReadingGuide })
              }
              aria-pressed={display.showReadingGuide}
              className={`rounded-md border px-2 py-1.5 font-medium transition ${
                display.showReadingGuide
                  ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                  : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              }`}
            >
              Focus Guide
            </button>
          </div>

          {/* Theme Selector */}
          <div className="grid grid-cols-3 gap-1.5">
            {THEMES.map((item) => {
              const active = display.theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdateDisplay({ theme: item.id })}
                  className={`rounded-md border px-2 py-1.5 font-medium transition ${
                    active
                      ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                      : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
