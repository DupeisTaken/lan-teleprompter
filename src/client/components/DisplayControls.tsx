import { FlipHorizontal2, FlipVertical2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  ASPECT_RATIO_OPTIONS,
  LINES_PER_SCREEN_PRESETS,
  MAX_CUSTOM_ASPECT,
  MAX_HORIZONTAL_PADDING_PCT,
  MAX_LINE_HEIGHT,
  MAX_LINES_PER_SCREEN,
  MIN_CUSTOM_ASPECT,
  MIN_HORIZONTAL_PADDING_PCT,
  MIN_LINE_HEIGHT,
  MIN_LINES_PER_SCREEN,
  clampLinesPerScreen,
  computeMinLinesPerScreen,
  formatAspectRatioLabel,
  formatLinesPerScreen,
} from "../../shared/display.js";
import {
  MAX_FADE_DEPTH_PCT,
  MIN_FADE_DEPTH_PCT,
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
  const minLinesPerScreen = computeMinLinesPerScreen(display);
  const effectiveLinesPerScreen = clampLinesPerScreen(
    display.linesPerScreen,
    minLinesPerScreen,
  );
  const minLinesConstrained = minLinesPerScreen > MIN_LINES_PER_SCREEN;
  const aspectLabel = formatAspectRatioLabel(
    display.aspectRatio,
    display.customAspectWidth,
    display.customAspectHeight,
  );
  const formattedMinLines = formatLinesPerScreen(minLinesPerScreen);

  const [linesInput, setLinesInput] = useState(() =>
    formatLinesPerScreen(effectiveLinesPerScreen),
  );
  const [editingLines, setEditingLines] = useState(false);

  useEffect(() => {
    if (!editingLines) {
      setLinesInput(formatLinesPerScreen(effectiveLinesPerScreen));
    }
  }, [effectiveLinesPerScreen, editingLines]);

  const handleLinesInputChange = (raw: string) => {
    setLinesInput(raw);
    const parsed = Number(raw);
    if (
      raw.trim() !== "" &&
      Number.isFinite(parsed) &&
      parsed >= minLinesPerScreen &&
      parsed <= MAX_LINES_PER_SCREEN
    ) {
      onUpdateDisplay({ linesPerScreen: Math.round(parsed * 100) / 100 });
    }
  };

  const commitLinesInput = () => {
    setEditingLines(false);
    const parsed = Number(linesInput);
    if (linesInput.trim() === "" || !Number.isFinite(parsed)) {
      setLinesInput(formatLinesPerScreen(effectiveLinesPerScreen));
      return;
    }
    const clamped =
      Math.round(clampLinesPerScreen(parsed, minLinesPerScreen) * 100) / 100;
    setLinesInput(formatLinesPerScreen(clamped));
    if (clamped !== display.linesPerScreen) {
      onUpdateDisplay({ linesPerScreen: clamped });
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
    <div className="space-y-4 p-4 text-xs">
      {activeSpeakerName && (
        <div className="flex items-center justify-between rounded border border-[#22252e] bg-[#0e1014] px-2.5 py-1.5 text-[11px] text-zinc-400">
          <span>Saved to speaker</span>
          <span className="truncate font-medium text-zinc-200">
            {activeSpeakerName}
          </span>
        </div>
      )}

      {/* Lines per Screen (resolution-independent text sizing) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-zinc-300">
          <label
            htmlFor="display-lines-per-screen"
            className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase"
          >
            Lines per Screen
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              inputMode="decimal"
              aria-label="Exact lines per screen"
              min={minLinesPerScreen}
              max={MAX_LINES_PER_SCREEN}
              step="any"
              value={linesInput}
              onFocus={() => setEditingLines(true)}
              onChange={(e) => handleLinesInputChange(e.target.value)}
              onBlur={commitLinesInput}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                } else if (e.key === "Escape") {
                  setEditingLines(false);
                  setLinesInput(formatLinesPerScreen(effectiveLinesPerScreen));
                  e.currentTarget.blur();
                }
              }}
              className="w-16 rounded border border-[#2a2d38] bg-[#0c0d10] px-1.5 py-0.5 text-right font-mono text-xs text-zinc-100 tabular-nums focus:border-zinc-400 focus:outline-none"
            />
            <span className="font-mono text-[11px] text-zinc-400">lines</span>
          </div>
        </div>

        <input
          id="display-lines-per-screen"
          type="range"
          min={minLinesPerScreen}
          max={MAX_LINES_PER_SCREEN}
          step={0.1}
          value={effectiveLinesPerScreen}
          onChange={(e) =>
            onUpdateDisplay({
              linesPerScreen: clampLinesPerScreen(
                Number(e.target.value),
                minLinesPerScreen,
              ),
            })
          }
          className="studio-range w-full"
        />

        <div className="flex justify-between text-[10px] text-zinc-500">
          <span>Larger text ({formattedMinLines})</span>
          <span>More lines ({MAX_LINES_PER_SCREEN})</span>
        </div>

        <div className="grid grid-cols-6 gap-1">
          {LINES_PER_SCREEN_PRESETS.map((lines) => {
            const isDisabled = lines < minLinesPerScreen;
            const active =
              !isDisabled && Math.abs(effectiveLinesPerScreen - lines) < 0.005;
            const presetTitle = isDisabled
              ? `Requires at least ${formattedMinLines} lines/screen for ${aspectLabel} (${display.horizontalPaddingPct}% margins, ${display.lineHeight.toFixed(2)} spacing) to fit at least 1 word per line`
              : `${lines} lines per screen`;
            return (
              <button
                key={lines}
                type="button"
                disabled={isDisabled}
                title={presetTitle}
                aria-pressed={active}
                aria-label={`${lines} lines per screen`}
                onClick={() => {
                  if (!isDisabled) {
                    onUpdateDisplay({ linesPerScreen: lines });
                  }
                }}
                className={`rounded border py-1 font-mono text-[11px] tabular-nums transition ${
                  isDisabled
                    ? "cursor-not-allowed border-[#1e2029] bg-[#101217] text-zinc-600 opacity-55"
                    : active
                      ? "border-zinc-200 bg-zinc-100 font-semibold text-zinc-950"
                      : "border-[#262934] bg-[#15171d] text-zinc-300 hover:border-zinc-500 hover:text-white"
                }`}
              >
                {lines}
              </button>
            );
          })}
        </div>

        {minLinesConstrained && (
          <p
            data-testid="lines-per-screen-min-hint"
            className="text-[10px] leading-snug text-zinc-500"
          >
            Min {formattedMinLines} lines/screen for {aspectLabel} (
            {display.horizontalPaddingPct}% margins,{" "}
            {display.lineHeight.toFixed(2)} spacing) so each line fits at least
            1 word on average.
          </p>
        )}
      </div>

      {/* Screen Aspect Ratio */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            Screen Aspect Ratio
          </span>
          <span className="text-[10px] text-zinc-500">
            Applies to preview &amp; display
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {ASPECT_RATIO_OPTIONS.map((option) => {
            const active = display.aspectRatio === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                title={option.note}
                onClick={() => onUpdateDisplay({ aspectRatio: option.id })}
                className={`rounded border px-1.5 py-1 font-mono text-[11px] transition ${
                  active
                    ? "border-zinc-200 bg-zinc-100 font-semibold text-zinc-950"
                    : "border-[#262934] bg-[#15171d] text-zinc-300 hover:border-zinc-500 hover:text-white"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {display.aspectRatio === "custom" && (
          <div className="flex items-center gap-2 pt-1">
            <label className="flex flex-1 items-center gap-1.5 text-[11px] text-zinc-400">
              <span>W</span>
              <input
                type="number"
                aria-label="Display custom aspect width"
                min={MIN_CUSTOM_ASPECT}
                max={MAX_CUSTOM_ASPECT}
                value={display.customAspectWidth}
                onChange={(e) =>
                  handleCustomDimension("customAspectWidth", e.target.value)
                }
                className="w-full rounded border border-[#2a2d38] bg-[#0c0d10] px-2 py-1 font-mono text-xs text-zinc-100 tabular-nums focus:border-zinc-400 focus:outline-none"
              />
            </label>
            <span className="font-mono text-zinc-600">:</span>
            <label className="flex flex-1 items-center gap-1.5 text-[11px] text-zinc-400">
              <span>H</span>
              <input
                type="number"
                aria-label="Display custom aspect height"
                min={MIN_CUSTOM_ASPECT}
                max={MAX_CUSTOM_ASPECT}
                value={display.customAspectHeight}
                onChange={(e) =>
                  handleCustomDimension("customAspectHeight", e.target.value)
                }
                className="w-full rounded border border-[#2a2d38] bg-[#0c0d10] px-2 py-1 font-mono text-xs text-zinc-100 tabular-nums focus:border-zinc-400 focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>

      <div className="h-px bg-[#22252e]" />

      {/* Sliders */}
      <div className="space-y-3">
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
              min={MIN_LINE_HEIGHT}
              max={MAX_LINE_HEIGHT}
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
              min={MIN_HORIZONTAL_PADDING_PCT}
              max={MAX_HORIZONTAL_PADDING_PCT}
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
