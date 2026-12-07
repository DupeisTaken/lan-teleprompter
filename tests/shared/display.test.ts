import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINES_PER_SCREEN,
  LIMITED_CONTEXT_WORDS_THRESHOLD,
  MAX_HORIZONTAL_PADDING_PCT,
  MAX_LINES_PER_SCREEN,
  MAX_PREVIEW_CONTEXT_LINES,
  MIN_AVERAGE_WORDS_PER_LINE,
  MIN_LINE_HEIGHT,
  MIN_LINES_PER_SCREEN,
  MIN_PREVIEW_CONTEXT_LINES,
  REFERENCE_STAGE_HEIGHT,
  computeCanvasVerticalLayout,
  computeFontSizePx,
  computeMinLinesPerScreen,
  computePreviewContextLines,
  computeScrollStepProgress,
  computeVirtualStageSize,
  estimateWordsOnScreen,
  estimateWordsPerLine,
  fitAspectBox,
  formatAspectRatioLabel,
  formatLinesPerScreen,
  legacyFontSizePxToLinesPerScreen,
  resolveAspectRatioValue,
  shouldShowPreviewContext,
  splitScriptParagraphs,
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

  it("computes deterministic minimum linesPerScreen guaranteeing at least 1 average word per line", () => {
    // Wide 16:9 default stays at the base floor of 2 lines/screen
    const wideMin = computeMinLinesPerScreen({
      aspectRatio: "16:9",
      horizontalPaddingPct: 5,
      lineHeight: 1.35,
    });
    expect(wideMin).toBe(MIN_LINES_PER_SCREEN);

    // Narrow portrait 9:16 requires higher lines/screen so words do not shred mid-word
    const portraitMin = computeMinLinesPerScreen({
      aspectRatio: "9:16",
      horizontalPaddingPct: 5,
      lineHeight: 1.35,
    });
    expect(portraitMin).toBeGreaterThan(5);
    expect(
      estimateWordsPerLine({
        aspectRatio: "9:16",
        horizontalPaddingPct: 5,
        lineHeight: 1.35,
        linesPerScreen: portraitMin,
      }),
    ).toBeGreaterThanOrEqual(MIN_AVERAGE_WORDS_PER_LINE);

    // Monotonicity: narrower aspect, wider margins, or tighter line spacing raise the minimum
    const portrait34Min = computeMinLinesPerScreen({
      aspectRatio: "3:4",
      horizontalPaddingPct: 5,
      lineHeight: 1.35,
    });
    expect(portraitMin).toBeGreaterThan(portrait34Min);
    expect(portrait34Min).toBeGreaterThan(wideMin);

    const wideMarginsMin = computeMinLinesPerScreen({
      aspectRatio: "16:9",
      horizontalPaddingPct: MAX_HORIZONTAL_PADDING_PCT,
      lineHeight: 1.35,
    });
    expect(wideMarginsMin).toBeGreaterThan(wideMin);

    const tightSpacingMin = computeMinLinesPerScreen({
      aspectRatio: "9:16",
      horizontalPaddingPct: 5,
      lineHeight: MIN_LINE_HEIGHT,
    });
    expect(tightSpacingMin).toBeGreaterThan(portraitMin);

    // Even the narrowest extreme allowed configuration stays <= MAX_LINES_PER_SCREEN and >= 1 word/line
    const extremeMin = computeMinLinesPerScreen({
      aspectRatio: "custom",
      customAspectWidth: 35,
      customAspectHeight: 100,
      horizontalPaddingPct: MAX_HORIZONTAL_PADDING_PCT,
      lineHeight: MIN_LINE_HEIGHT,
    });
    expect(extremeMin).toBeLessThanOrEqual(MAX_LINES_PER_SCREEN);
    expect(
      estimateWordsPerLine({
        aspectRatio: "custom",
        customAspectWidth: 35,
        customAspectHeight: 100,
        horizontalPaddingPct: MAX_HORIZONTAL_PADDING_PCT,
        lineHeight: MIN_LINE_HEIGHT,
        linesPerScreen: extremeMin,
      }),
    ).toBeGreaterThanOrEqual(MIN_AVERAGE_WORDS_PER_LINE);
  });

  it("enforces the legible minimum linesPerScreen inside DisplaySettingsSchema", () => {
    const portraitClamped = DisplaySettingsSchema.parse({
      ...DEFAULT_DISPLAY_SETTINGS,
      aspectRatio: "9:16",
      linesPerScreen: 3,
    });
    const expectedPortraitMin = computeMinLinesPerScreen({
      aspectRatio: "9:16",
      horizontalPaddingPct: DEFAULT_DISPLAY_SETTINGS.horizontalPaddingPct,
      lineHeight: DEFAULT_DISPLAY_SETTINGS.lineHeight,
    });
    expect(portraitClamped.linesPerScreen).toBe(expectedPortraitMin);

    // Widening margins on 16:9 with very large text clamps automatically
    const wideMarginsClamped = DisplaySettingsSchema.parse({
      ...DEFAULT_DISPLAY_SETTINGS,
      aspectRatio: "16:9",
      horizontalPaddingPct: 28,
      lineHeight: 1.1,
      linesPerScreen: 2.5,
    });
    const expectedWideMarginsMin = computeMinLinesPerScreen({
      aspectRatio: "16:9",
      horizontalPaddingPct: 28,
      lineHeight: 1.1,
    });
    expect(wideMarginsClamped.linesPerScreen).toBe(expectedWideMarginsMin);
    expect(estimateWordsPerLine(wideMarginsClamped)).toBeGreaterThanOrEqual(
      MIN_AVERAGE_WORDS_PER_LINE,
    );
  });

  it("toggles Studio preview context strips based on estimated words visible on screen", () => {
    // Default 16:9 at 6 lines fits plenty of words -> hide extra context strips
    expect(
      estimateWordsOnScreen(DEFAULT_DISPLAY_SETTINGS),
    ).toBeGreaterThanOrEqual(LIMITED_CONTEXT_WORDS_THRESHOLD);
    expect(shouldShowPreviewContext(DEFAULT_DISPLAY_SETTINGS)).toBe(false);

    // Large text on 16:9 (3 or 4 lines) -> show context strips
    expect(
      shouldShowPreviewContext({
        ...DEFAULT_DISPLAY_SETTINGS,
        linesPerScreen: 3,
      }),
    ).toBe(true);
    expect(
      shouldShowPreviewContext({
        ...DEFAULT_DISPLAY_SETTINGS,
        linesPerScreen: 4,
      }),
    ).toBe(true);

    // Narrow portrait 9:16 at 6 lines -> show context strips; at 12 lines -> hide
    expect(
      shouldShowPreviewContext({
        ...DEFAULT_DISPLAY_SETTINGS,
        aspectRatio: "9:16",
        linesPerScreen: 6,
      }),
    ).toBe(true);
    expect(
      shouldShowPreviewContext({
        ...DEFAULT_DISPLAY_SETTINGS,
        aspectRatio: "9:16",
        linesPerScreen: 12,
      }),
    ).toBe(false);

    // Target context lines auto-adjust within [2, 4] for limited-word configs and return 0 otherwise
    expect(computePreviewContextLines(DEFAULT_DISPLAY_SETTINGS)).toBe(0);
    for (const limitedConfig of [
      { ...DEFAULT_DISPLAY_SETTINGS, linesPerScreen: 2 },
      { ...DEFAULT_DISPLAY_SETTINGS, linesPerScreen: 3 },
      { ...DEFAULT_DISPLAY_SETTINGS, linesPerScreen: 5 },
      {
        ...DEFAULT_DISPLAY_SETTINGS,
        aspectRatio: "9:16" as const,
        linesPerScreen: 6,
      },
      {
        ...DEFAULT_DISPLAY_SETTINGS,
        aspectRatio: "3:4" as const,
        linesPerScreen: 6,
      },
    ]) {
      const ctxLines = computePreviewContextLines(limitedConfig);
      expect(ctxLines).toBeGreaterThanOrEqual(MIN_PREVIEW_CONTEXT_LINES);
      expect(ctxLines).toBeLessThanOrEqual(MAX_PREVIEW_CONTEXT_LINES);
    }
  });

  it("computes aligned vertical scroll layout and overflow flags across 0% to 100%", () => {
    const base = {
      stageHeightPx: REFERENCE_STAGE_HEIGHT,
      linesPerScreen: 6,
      lineHeight: 1.35,
      readingGuideOffsetPct: 36,
      textHeightPx: 3600,
    };

    const atStart = computeCanvasVerticalLayout({ ...base, progress: 0 });
    expect(atStart.translateY).toBe(-0);
    expect(atStart.hasOverflowBefore).toBe(false);
    expect(atStart.hasOverflowAfter).toBe(true);

    const atMid = computeCanvasVerticalLayout({ ...base, progress: 0.5 });
    expect(atMid.translateY).toBeLessThan(0);
    expect(atMid.hasOverflowBefore).toBe(true);
    expect(atMid.hasOverflowAfter).toBe(true);

    const atEnd = computeCanvasVerticalLayout({ ...base, progress: 1 });
    expect(atEnd.hasOverflowBefore).toBe(true);
    expect(atEnd.hasOverflowAfter).toBe(false);

    // Paragraph splitting normalizes CRLF and returns empty for blank content
    expect(splitScriptParagraphs("   \r\n\n  ")).toEqual([]);
    expect(splitScriptParagraphs("One\r\n\r\nTwo\n\nThree")).toEqual([
      "One",
      "Two",
      "Three",
    ]);
  });

  it("computes exact 1-line and 1-screen scroll progress deltas matching canvas translateY geometry", () => {
    const base = {
      stageHeightPx: REFERENCE_STAGE_HEIGHT,
      linesPerScreen: 6,
      lineHeight: 1.35,
      textHeightPx: 5400, // 30 lines at 180px each
    };

    const steps = computeScrollStepProgress(base);
    // lineHeightPx = 1080 / 6 = 180, maxScrollPx = 5400 - 180 = 5220
    expect(steps.lineDeltaProgress).toBeCloseTo(180 / 5220, 8);
    expect(steps.screenDeltaProgress).toBeCloseTo(1080 / 5220, 8);
    expect(steps.screenDeltaProgress).toBeCloseTo(
      steps.lineDeltaProgress * 6,
      8,
    );

    // Applying those deltas moves translateY by exactly -1 line and -1 full screen
    const atStart = computeCanvasVerticalLayout({
      ...base,
      readingGuideOffsetPct: 36,
      progress: 0,
    });
    const afterOneLine = computeCanvasVerticalLayout({
      ...base,
      readingGuideOffsetPct: 36,
      progress: steps.lineDeltaProgress,
    });
    const afterOneScreen = computeCanvasVerticalLayout({
      ...base,
      readingGuideOffsetPct: 36,
      progress: steps.screenDeltaProgress,
    });

    expect(atStart.translateY - afterOneLine.translateY).toBeCloseTo(
      atStart.lineHeightPx,
      6,
    );
    expect(atStart.translateY - afterOneScreen.translateY).toBeCloseTo(
      REFERENCE_STAGE_HEIGHT,
      6,
    );

    // Short scripts clamp progress deltas cleanly within (0, 1] for playback:nudge protocol validity
    const shortSteps = computeScrollStepProgress({
      stageHeightPx: REFERENCE_STAGE_HEIGHT,
      linesPerScreen: 6,
      lineHeight: 1.35,
      textHeightPx: 720, // 4 lines -> maxScrollPx = 540 < 1080
    });
    expect(shortSteps.lineDeltaProgress).toBeCloseTo(180 / 540, 8);
    expect(shortSteps.screenDeltaProgress).toBe(1);

    const tinySteps = computeScrollStepProgress({
      stageHeightPx: REFERENCE_STAGE_HEIGHT,
      linesPerScreen: 6,
      lineHeight: 1.35,
      textHeightPx: 1,
    });
    expect(tinySteps.lineDeltaProgress).toBe(1);
    expect(tinySteps.screenDeltaProgress).toBe(1);
  });
});
