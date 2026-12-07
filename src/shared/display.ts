export const REFERENCE_STAGE_HEIGHT = 1080;

export const MIN_LINES_PER_SCREEN = 2;
export const MAX_LINES_PER_SCREEN = 24;
export const DEFAULT_LINES_PER_SCREEN = 6;

export const MIN_LINE_HEIGHT = 1.05;
export const MAX_LINE_HEIGHT = 2.2;

export const MIN_HORIZONTAL_PADDING_PCT = 2;
export const MAX_HORIZONTAL_PADDING_PCT = 28;

export const MIN_CUSTOM_ASPECT = 1;
export const MAX_CUSTOM_ASPECT = 10000;

export const MIN_ASPECT_RATIO_VALUE = 0.35;
export const MAX_ASPECT_RATIO_VALUE = 3.6;

/**
 * Average character advance width in `em` across bundled proportional & mono teleprompter fonts.
 */
export const AVERAGE_CHAR_WIDTH_EM = 0.58;

/**
 * Average visual width of one broadcast word (≈5 characters + space ≈ 6 chars × 0.58em)
 * so every allowed layout fits at least one typical word per line without mid-word shredding.
 */
export const AVERAGE_WORD_WIDTH_EM = 3.5;

export const MIN_AVERAGE_WORDS_PER_LINE = 1;

/**
 * Estimated visible words threshold below which Studio Preview reveals faded
 * out-of-frame script context above and below the crop window for the controller.
 */
export const LIMITED_CONTEXT_WORDS_THRESHOLD = 18;

/**
 * Target range of faded context lines shown above and below the Studio preview
 * crop frame when limited words fit on screen.
 */
export const MIN_PREVIEW_CONTEXT_LINES = 2;
export const MAX_PREVIEW_CONTEXT_LINES = 4;

export const LINES_PER_SCREEN_PRESETS = [3, 4, 5, 6, 8, 12] as const;

export const ASPECT_RATIO_VALUES = [
  "16:9",
  "16:10",
  "4:3",
  "21:9",
  "9:16",
  "3:4",
  "custom",
] as const;

export type AspectRatioPreset = (typeof ASPECT_RATIO_VALUES)[number];

export interface AspectRatioOption {
  id: AspectRatioPreset;
  label: string;
  width?: number;
  height?: number;
  note: string;
}

export const ASPECT_RATIO_OPTIONS: readonly AspectRatioOption[] = [
  { id: "16:9", label: "16:9", width: 16, height: 9, note: "Widescreen / TV" },
  {
    id: "16:10",
    label: "16:10",
    width: 16,
    height: 10,
    note: "Laptop / WUXGA",
  },
  { id: "4:3", label: "4:3", width: 4, height: 3, note: "iPad / Hood" },
  { id: "21:9", label: "21:9", width: 21, height: 9, note: "Ultrawide" },
  { id: "9:16", label: "9:16", width: 9, height: 16, note: "Vertical / Phone" },
  { id: "3:4", label: "3:4", width: 3, height: 4, note: "Portrait Tablet" },
  { id: "custom", label: "Custom", note: "Custom W : H" },
] as const;

export interface DisplayLayoutMetricsInput {
  aspectRatio: AspectRatioPreset;
  customAspectWidth?: number;
  customAspectHeight?: number;
  horizontalPaddingPct: number;
  lineHeight: number;
}

export interface DisplayDensityInput extends DisplayLayoutMetricsInput {
  linesPerScreen: number;
}

export interface CanvasVerticalLayout {
  effectiveFontSize: number;
  lineHeightPx: number;
  anchorY: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
  maxScrollPx: number;
  translateY: number;
  hasOverflowBefore: boolean;
  hasOverflowAfter: boolean;
}

export interface ScrollStepProgress {
  lineDeltaProgress: number;
  screenDeltaProgress: number;
}

function resolveSafeLineHeight(lineHeight: number, fallback = 1.35): number {
  return Number.isFinite(lineHeight) && lineHeight > 0
    ? Math.min(MAX_LINE_HEIGHT, Math.max(MIN_LINE_HEIGHT, lineHeight))
    : fallback;
}

function resolveUsableWidthFraction(horizontalPaddingPct: number): number {
  const safePadding = Number.isFinite(horizontalPaddingPct)
    ? Math.min(
        MAX_HORIZONTAL_PADDING_PCT,
        Math.max(MIN_HORIZONTAL_PADDING_PCT, horizontalPaddingPct),
      )
    : 5;
  return Math.max(0.1, 1 - (2 * safePadding) / 100);
}

export function clampLinesPerScreen(
  value: number,
  minLines = MIN_LINES_PER_SCREEN,
): number {
  const safeMin = Number.isFinite(minLines)
    ? Math.min(MAX_LINES_PER_SCREEN, Math.max(MIN_LINES_PER_SCREEN, minLines))
    : MIN_LINES_PER_SCREEN;
  if (!Number.isFinite(value)) {
    return Math.max(safeMin, DEFAULT_LINES_PER_SCREEN);
  }
  return Math.min(MAX_LINES_PER_SCREEN, Math.max(safeMin, value));
}

/**
 * Deterministic minimum `linesPerScreen` so every allowed configuration fits at least
 * `MIN_AVERAGE_WORDS_PER_LINE` average word per line without shredding words mid-word.
 *
 * Since `fontSize = stageHeight / (linesPerScreen * lineHeight)` and
 * `usableWidth = stageHeight * aspectRatio * (1 - 2 * horizontalPaddingPct / 100)`,
 * the usable line width in `em` is independent of resolution:
 * `lineWidthEm = aspectRatio * usableWidthFraction * linesPerScreen * lineHeight`.
 */
export function computeMinLinesPerScreen(
  input: DisplayLayoutMetricsInput,
): number {
  const ratio = resolveAspectRatioValue(
    input.aspectRatio,
    input.customAspectWidth,
    input.customAspectHeight,
  );
  const usableWidthFraction = resolveUsableWidthFraction(
    input.horizontalPaddingPct,
  );
  const safeLineHeight = resolveSafeLineHeight(input.lineHeight);
  const requiredLineWidthEm =
    MIN_AVERAGE_WORDS_PER_LINE * AVERAGE_WORD_WIDTH_EM;
  const rawMin =
    requiredLineWidthEm / (ratio * usableWidthFraction * safeLineHeight);

  // Round up to the 0.1 slider step (with tiny epsilon to avoid float bumps on exact tenths)
  const stepped = Math.ceil(rawMin * 10 - 1e-9) / 10;
  return Math.min(
    MAX_LINES_PER_SCREEN,
    Math.max(MIN_LINES_PER_SCREEN, stepped),
  );
}

export function estimateLineWidthEm(input: DisplayDensityInput): number {
  const ratio = resolveAspectRatioValue(
    input.aspectRatio,
    input.customAspectWidth,
    input.customAspectHeight,
  );
  const usableWidthFraction = resolveUsableWidthFraction(
    input.horizontalPaddingPct,
  );
  const safeLineHeight = resolveSafeLineHeight(input.lineHeight);
  const safeLines = clampLinesPerScreen(input.linesPerScreen);
  return ratio * usableWidthFraction * safeLines * safeLineHeight;
}

export function estimateWordsPerLine(input: DisplayDensityInput): number {
  return estimateLineWidthEm(input) / AVERAGE_WORD_WIDTH_EM;
}

export function estimateWordsOnScreen(input: DisplayDensityInput): number {
  const safeLines = clampLinesPerScreen(input.linesPerScreen);
  return estimateWordsPerLine(input) * safeLines;
}

export function shouldShowPreviewContext(input: DisplayDensityInput): boolean {
  return estimateWordsOnScreen(input) < LIMITED_CONTEXT_WORDS_THRESHOLD;
}

/**
 * Computes how many faded context lines (~2–4) should be reserved both above
 * and below the Studio preview crop frame so narrow or large-text layouts
 * automatically scale the preview frame to reveal balanced reading context.
 * Returns `0` when plenty of words already fit on screen.
 */
export function computePreviewContextLines(input: DisplayDensityInput): number {
  if (!shouldShowPreviewContext(input)) {
    return 0;
  }
  const safeLines = clampLinesPerScreen(
    input.linesPerScreen,
    computeMinLinesPerScreen(input),
  );
  const wordsPerLine = Math.max(
    1,
    estimateWordsPerLine({
      ...input,
      linesPerScreen: safeLines,
    }),
  );
  // Target ~8.5 extra words on each side, bounded cleanly to 2..4 lines
  // and capped at `safeLines` so very large 2–3 line frames remain prominent.
  const targetFromWords = 8.5 / wordsPerLine;
  const maxForFrame = Math.min(
    MAX_PREVIEW_CONTEXT_LINES,
    Math.max(MIN_PREVIEW_CONTEXT_LINES, safeLines),
  );
  const clamped = Math.min(
    maxForFrame,
    Math.max(MIN_PREVIEW_CONTEXT_LINES, targetFromWords),
  );
  return Math.round(clamped * 10) / 10;
}

export function legacyFontSizePxToLinesPerScreen(
  fontSizePx: number,
  lineHeight = 1.55,
): number {
  if (!Number.isFinite(fontSizePx) || fontSizePx <= 0) {
    return DEFAULT_LINES_PER_SCREEN;
  }
  const safeLineHeight = resolveSafeLineHeight(lineHeight, 1.55);
  const raw = REFERENCE_STAGE_HEIGHT / (fontSizePx * safeLineHeight);
  const clamped = clampLinesPerScreen(raw);
  return Math.round(clamped * 10) / 10;
}

export function computeFontSizePx(
  stageHeightPx: number,
  linesPerScreen: number,
  lineHeight: number,
): number {
  const safeHeight =
    Number.isFinite(stageHeightPx) && stageHeightPx > 0
      ? stageHeightPx
      : REFERENCE_STAGE_HEIGHT;
  const safeLines = clampLinesPerScreen(linesPerScreen);
  const safeLineHeight = resolveSafeLineHeight(lineHeight, 1.35);
  return Math.max(8, safeHeight / (safeLines * safeLineHeight));
}

export function resolveAspectRatioValue(
  aspectRatio: AspectRatioPreset,
  customAspectWidth = 16,
  customAspectHeight = 9,
): number {
  const preset = ASPECT_RATIO_OPTIONS.find((item) => item.id === aspectRatio);
  if (preset && preset.width && preset.height) {
    return preset.width / preset.height;
  }
  const w =
    Number.isFinite(customAspectWidth) && customAspectWidth > 0
      ? customAspectWidth
      : 16;
  const h =
    Number.isFinite(customAspectHeight) && customAspectHeight > 0
      ? customAspectHeight
      : 9;
  const raw = w / h;
  return Math.min(
    MAX_ASPECT_RATIO_VALUE,
    Math.max(MIN_ASPECT_RATIO_VALUE, raw),
  );
}

export function formatAspectRatioLabel(
  aspectRatio: AspectRatioPreset,
  customAspectWidth = 16,
  customAspectHeight = 9,
): string {
  if (aspectRatio !== "custom") return aspectRatio;
  const w =
    Number.isFinite(customAspectWidth) && customAspectWidth > 0
      ? Math.round(customAspectWidth * 10) / 10
      : 16;
  const h =
    Number.isFinite(customAspectHeight) && customAspectHeight > 0
      ? Math.round(customAspectHeight * 10) / 10
      : 9;
  return `${w}:${h}`;
}

export function computeVirtualStageSize(
  ratio: number,
  referenceHeight = REFERENCE_STAGE_HEIGHT,
): { width: number; height: number } {
  const safeRatio =
    Number.isFinite(ratio) && ratio > 0
      ? Math.min(
          MAX_ASPECT_RATIO_VALUE,
          Math.max(MIN_ASPECT_RATIO_VALUE, ratio),
        )
      : 16 / 9;
  const height = Math.max(160, Math.round(referenceHeight));
  return {
    width: Math.max(160, Math.round(height * safeRatio)),
    height,
  };
}

export function fitAspectBox(
  containerWidth: number,
  containerHeight: number,
  ratio: number,
): { width: number; height: number } {
  if (
    !Number.isFinite(containerWidth) ||
    !Number.isFinite(containerHeight) ||
    !Number.isFinite(ratio) ||
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    ratio <= 0
  ) {
    return { width: 0, height: 0 };
  }

  const containerRatio = containerWidth / containerHeight;
  if (containerRatio > ratio) {
    const height = containerHeight;
    return { width: height * ratio, height };
  }
  const width = containerWidth;
  return { width, height: width / ratio };
}

export function formatLinesPerScreen(linesPerScreen: number): string {
  const rounded = Math.round(linesPerScreen * 100) / 100;
  return String(rounded);
}

export function splitScriptParagraphs(content: string): string[] {
  const trimmed = content.replace(/\r\n/g, "\n");
  if (!trimmed.trim()) return [];
  return trimmed.split(/\n{2,}/);
}

/**
 * Shared vertical scroll geometry used by both `TeleprompterCanvas` and the
 * Studio preview's out-of-frame crop continuation layers so text above and below
 * the preview frame aligns pixel-for-pixel with the live canvas.
 */
export function computeCanvasVerticalLayout(options: {
  stageHeightPx: number;
  linesPerScreen: number;
  lineHeight: number;
  readingGuideOffsetPct: number;
  textHeightPx: number;
  progress: number;
}): CanvasVerticalLayout {
  const safeHeight =
    Number.isFinite(options.stageHeightPx) && options.stageHeightPx > 0
      ? options.stageHeightPx
      : REFERENCE_STAGE_HEIGHT;
  const safeLineHeight = resolveSafeLineHeight(options.lineHeight, 1.35);
  const safeProgress = Number.isFinite(options.progress)
    ? Math.min(1, Math.max(0, options.progress))
    : 0;
  const safeTextHeight =
    Number.isFinite(options.textHeightPx) && options.textHeightPx > 0
      ? options.textHeightPx
      : 1;

  const effectiveFontSize = computeFontSizePx(
    safeHeight,
    options.linesPerScreen,
    safeLineHeight,
  );
  const lineHeightPx = effectiveFontSize * safeLineHeight;
  const anchorY = (safeHeight * options.readingGuideOffsetPct) / 100;
  const topSpacerPx = Math.max(0, Math.round(anchorY - lineHeightPx / 2));
  const bottomSpacerPx = Math.max(
    0,
    Math.round(safeHeight - anchorY - lineHeightPx / 2),
  );
  const maxScrollPx = Math.max(120, safeTextHeight - lineHeightPx);
  const translateY = -(safeProgress * maxScrollPx);

  const textTopEdge = topSpacerPx + translateY;
  const textBottomEdge = topSpacerPx + safeTextHeight + translateY;

  return {
    effectiveFontSize,
    lineHeightPx,
    anchorY,
    topSpacerPx,
    bottomSpacerPx,
    maxScrollPx,
    translateY,
    hasOverflowBefore: textTopEdge < -1,
    hasOverflowAfter: textBottomEdge > safeHeight + 1,
  };
}

/**
 * Computes normalized progress deltas (`(0, 1]`) for stepping the teleprompter
 * by one line (`lineHeightPx`) or one full screen (`stageHeightPx`) using the
 * exact same vertical scroll geometry as `TeleprompterCanvas`.
 */
export function computeScrollStepProgress(options: {
  stageHeightPx: number;
  linesPerScreen: number;
  lineHeight: number;
  textHeightPx: number;
}): ScrollStepProgress {
  const safeStageHeight =
    Number.isFinite(options.stageHeightPx) && options.stageHeightPx > 0
      ? options.stageHeightPx
      : REFERENCE_STAGE_HEIGHT;
  const layout = computeCanvasVerticalLayout({
    stageHeightPx: safeStageHeight,
    linesPerScreen: options.linesPerScreen,
    lineHeight: options.lineHeight,
    readingGuideOffsetPct: 36,
    textHeightPx: options.textHeightPx,
    progress: 0,
  });

  return {
    lineDeltaProgress: Math.min(1, layout.lineHeightPx / layout.maxScrollPx),
    screenDeltaProgress: Math.min(1, safeStageHeight / layout.maxScrollPx),
  };
}
