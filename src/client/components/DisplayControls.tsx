import { FlipHorizontal2, FlipVertical2 } from "lucide-react";
import {
  MAX_FADE_DEPTH_PCT,
  MAX_FONT_SIZE_PX,
  MIN_FADE_DEPTH_PCT,
  MIN_FONT_SIZE_PX,
  type DisplaySettings,
  type DisplaySettingsPatch,
  type DisplayTheme,
  type TextDirection,
} from "../../shared/protocol.js";
import { FONT_OPTIONS } from "../lib/fonts.js";

const THEMES: Array<{ id: DisplayTheme; label: string }> = [
  { id: "studio-dark", label: "Black" },
  { id: "paper-light", label: "Light" },
  { id: "amber-contrast", label: "Amber" },
];

const DIRECTIONS: Array<{ id: TextDirection; label: string }> = [
  { id: "auto", label: "Auto" },
  { id: "ltr", label: "LTR" },
  { id: "rtl", label: "RTL" },
];

export interface DisplayControlsProps {
  display: DisplaySettings;
  activeSpeakerName?: string;
  onUpdateDisplay: (patch: DisplaySettingsPatch) => void;
}

export function DisplayControls({
  display,
  activeSpeakerName,
  onUpdateDisplay,
}: DisplayControlsProps) {
  return (
    <div className="space-y-4 p-4 text-xs">
      {activeSpeakerName && (
        <div className="flex items-center justify-between rounded border border-[#22252e] bg-[#0e1014] px-2.5 py-1.5 text-[11px] text-zinc-400">
          <span>Saved to speaker</span>
          <span className="truncate font-medium text-zinc-200">
            {activeSpeakerName}
          </span>
        </div>
      )}

      {/* Multilanguage Font Family */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
          Font &amp; Script
        </span>
        <div className="space-y-1">
          {FONT_OPTIONS.map((font) => {
            const active = display.fontFamily === font.id;
            return (
              <button
                key={font.id}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdateDisplay({ fontFamily: font.id })}
                className={`flex w-full items-center justify-between gap-2 rounded border px-2.5 py-2 text-left transition ${
                  active
                    ? "border-zinc-200 bg-zinc-100 text-zinc-950"
                    : "border-[#262934] bg-[#15171d] text-zinc-200 hover:border-zinc-500"
                }`}
              >
                <div className="min-w-0">
                  <div
                    className="truncate text-xs font-medium"
                    style={{ fontFamily: font.cssFamily }}
                  >
                    {font.label}
                  </div>
                  <div
                    className={`truncate text-[10px] ${
                      active ? "text-zinc-700" : "text-zinc-500"
                    }`}
                  >
                    {font.note}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  style={{ fontFamily: font.cssFamily }}
                  className={`shrink-0 text-sm ${
                    active ? "text-zinc-900" : "text-zinc-400"
                  }`}
                >
                  Aa
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Text Direction (RTL/LTR/Auto) */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-zinc-400">Text Direction</span>
        <div className="grid grid-cols-3 gap-1">
          {DIRECTIONS.map((dir) => {
            const active = display.textDirection === dir.id;
            return (
              <button
                key={dir.id}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdateDisplay({ textDirection: dir.id })}
                className={`rounded border px-2.5 py-1 font-mono text-[11px] transition ${
                  active
                    ? "border-zinc-200 bg-zinc-100 font-semibold text-zinc-950"
                    : "border-[#262934] bg-[#15171d] text-zinc-400 hover:border-zinc-500 hover:text-zinc-100"
                }`}
              >
                {dir.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-px bg-[#22252e]" />

      {/* Sliders */}
      <div className="space-y-3">
        <div className="space-y-1">
          <div className="flex justify-between text-zinc-300">
            <label htmlFor="display-font-size">Text Size</label>
            <span className="font-mono text-zinc-400 tabular-nums">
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
            className="studio-range w-full"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-zinc-300">
            <label htmlFor="display-fade-depth">Top &amp; Bottom Fade</label>
            <span className="font-mono text-zinc-400 tabular-nums">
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
            className="studio-range w-full"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex justify-between text-zinc-300">
              <label htmlFor="display-line-height">Line Spacing</label>
              <span className="font-mono text-zinc-400 tabular-nums">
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
              className="studio-range w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-zinc-300">
              <label htmlFor="display-margins">Side Margins</label>
              <span className="font-mono text-zinc-400 tabular-nums">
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
              className="studio-range w-full"
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-zinc-300">
            <label htmlFor="display-anchor-offset">Anchor Height</label>
            <span className="font-mono text-zinc-400 tabular-nums">
              {display.readingGuideOffsetPct}%
            </span>
          </div>
          <input
            id="display-anchor-offset"
            type="range"
            min={20}
            max={55}
            step={1}
            value={display.readingGuideOffsetPct}
            onChange={(e) =>
              onUpdateDisplay({
                readingGuideOffsetPct: Number(e.target.value),
              })
            }
            className="studio-range w-full"
          />
        </div>
      </div>

      <div className="h-px bg-[#22252e]" />

      {/* Mirror & Anchors */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() =>
            onUpdateDisplay({ mirrorHorizontal: !display.mirrorHorizontal })
          }
          aria-pressed={display.mirrorHorizontal}
          className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 font-medium transition ${
            display.mirrorHorizontal
              ? "border-zinc-200 bg-zinc-100 text-zinc-950"
              : "border-[#262934] bg-[#15171d] text-zinc-300 hover:border-zinc-500"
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
          className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 font-medium transition ${
            display.mirrorVertical
              ? "border-zinc-200 bg-zinc-100 text-zinc-950"
              : "border-[#262934] bg-[#15171d] text-zinc-300 hover:border-zinc-500"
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
          className={`rounded border px-2 py-1.5 font-medium transition ${
            display.showReadingGuide
              ? "border-zinc-200 bg-zinc-100 text-zinc-950"
              : "border-[#262934] bg-[#15171d] text-zinc-300 hover:border-zinc-500"
          }`}
        >
          Side Anchors
        </button>
      </div>

      {/* Theme */}
      <div className="grid grid-cols-3 gap-1.5">
        {THEMES.map((item) => {
          const active = display.theme === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => onUpdateDisplay({ theme: item.id })}
              className={`rounded border px-2 py-1.5 font-medium transition ${
                active
                  ? "border-zinc-200 bg-zinc-100 text-zinc-950"
                  : "border-[#262934] bg-[#15171d] text-zinc-300 hover:border-zinc-500"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
