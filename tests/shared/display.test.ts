import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINES_PER_SCREEN,
  MAX_LINES_PER_SCREEN,
  MIN_LINES_PER_SCREEN,
  REFERENCE_STAGE_HEIGHT,
  computeFontSizePx,
  computeVirtualStageSize,
  fitAspectBox,
  formatAspectRatioLabel,
  formatLinesPerScreen,
  legacyFontSizePxToLinesPerScreen,
  resolveAspectRatioValue,
} from "../../src/shared/display.js";
import { DEFAULT_DISPLAY_SETTINGS } from "../../src/shared/defaults.js";
import { DisplaySettingsSchema } from "../../src/shared/protocol.js";

describe("display geometry and lines-per-screen sizing", () => {
  it("computes font size so exactly linesPerScreen lines fill any screen height", () => {
    for (const height of [720, 1080, 1440, 2160]) {
      const fontSize = computeFontSizePx(height, 4, 1.35);
      expect(fontSize * 1.35 * 4).toBeCloseTo(height, 5);
    }

    // 4 lines/screen at 1080p, 1.35 line height -> 200px (large stage readability)
    expect(computeFontSizePx(1080, 4, 1.35)).toBeCloseTo(200, 5);
    // 4 lines/screen at 4K -> 400px (identical physical height on a 27" monitor)
    expect(computeFontSizePx(2160, 4, 1.35)).toBeCloseTo(400, 5);
  });

  it("clamps linesPerScreen within valid bounds", () => {
    expect(computeFontSizePx(1080, 0.5, 1.2)).toBeCloseTo(
      1080 / (MIN_LINES_PER_SCREEN * 1.2),
      5,
    );
    expect(computeFontSizePx(1080, 99, 1.2)).toBeCloseTo(
      1080 / (MAX_LINES_PER_SCREEN * 1.2),
      5,
    );
    expect(computeFontSizePx(1080, Number.NaN, 1.35)).toBeCloseTo(
      1080 / (DEFAULT_LINES_PER_SCREEN * 1.35),
      5,
    );
  });

  it("resolves preset and custom aspect ratios and computes virtual stage sizes", () => {
    expect(resolveAspectRatioValue("16:9")).toBeCloseTo(16 / 9, 5);
    expect(resolveAspectRatioValue("4:3")).toBeCloseTo(4 / 3, 5);
    expect(resolveAspectRatioValue("9:16")).toBeCloseTo(9 / 16, 5);
    expect(resolveAspectRatioValue("custom", 32, 9)).toBeCloseTo(32 / 9, 5);
    expect(resolveAspectRatioValue("custom", 1920, 1200)).toBeCloseTo(1.6, 5);

    expect(computeVirtualStageSize(16 / 9)).toEqual({
      width: 1920,
      height: REFERENCE_STAGE_HEIGHT,
    });
    expect(computeVirtualStageSize(4 / 3)).toEqual({
      width: 1440,
      height: REFERENCE_STAGE_HEIGHT,
    });
    expect(computeVirtualStageSize(9 / 16)).toEqual({
      width: 608,
      height: REFERENCE_STAGE_HEIGHT,
    });
  });

  it("fits aspect boxes cleanly inside wide and tall containers without overflow", () => {
    // 16:9 inside a square 600x600 container -> constrained by width
    const wideInSquare = fitAspectBox(600, 600, 16 / 9);
    expect(wideInSquare.width).toBeCloseTo(600, 5);
    expect(wideInSquare.height).toBeCloseTo(337.5, 5);

    // 9:16 inside a wide 800x400 container -> constrained by height
    const tallInWide = fitAspectBox(800, 400, 9 / 16);
    expect(tallInWide.height).toBeCloseTo(400, 5);
    expect(tallInWide.width).toBeCloseTo(225, 5);

    expect(fitAspectBox(0, 400, 16 / 9)).toEqual({ width: 0, height: 0 });
  });

  it("formats aspect ratio labels and lines-per-screen values cleanly", () => {
    expect(formatAspectRatioLabel("16:9")).toBe("16:9");
    expect(formatAspectRatioLabel("custom", 21, 10)).toBe("21:10");
    expect(formatLinesPerScreen(5)).toBe("5");
    expect(formatLinesPerScreen(4.5)).toBe("4.5");
    expect(formatLinesPerScreen(4.25)).toBe("4.25");
    expect(formatLinesPerScreen(4.2)).toBe("4.2");
  });

  it("migrates legacy fontSizePx display payloads into linesPerScreen with 16:9 default", () => {
    const legacy = {
      fontSizePx: 50,
      lineHeight: 1.55,
      horizontalPaddingPct: 12,
      fadeDepthPct: 28,
      mirrorHorizontal: false,
      mirrorVertical: false,
      showReadingGuide: true,
      readingGuideOffsetPct: 36,
      theme: "studio-dark",
      fontFamily: "system-sans",
      textDirection: "auto",
    };

    const parsed = DisplaySettingsSchema.parse(legacy);
    expect(parsed.linesPerScreen).toBe(
      legacyFontSizePxToLinesPerScreen(50, 1.55),
    );
    expect(parsed.aspectRatio).toBe("16:9");
    expect(parsed.customAspectWidth).toBe(16);
    expect(parsed.customAspectHeight).toBe(9);
    expect("fontSizePx" in parsed).toBe(false);

    // Current schema passes through unchanged
    expect(DisplaySettingsSchema.parse(DEFAULT_DISPLAY_SETTINGS)).toEqual(
      DEFAULT_DISPLAY_SETTINGS,
    );
  });
});
