import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  MAX_PREVIEW_CONTEXT_LINES,
  clampLinesPerScreen,
  computeCanvasVerticalLayout,
  computeMinLinesPerScreen,
  computePreviewContextLines,
  computeVirtualStageSize,
  fitAspectBox,
  formatAspectRatioLabel,
  resolveAspectRatioValue,
  splitScriptParagraphs,
} from "../../shared/display.js";
import type { DisplaySettings, DisplayTheme } from "../../shared/protocol.js";
import { getFontOption } from "../lib/fonts.js";
import { TeleprompterCanvas } from "./TeleprompterCanvas.js";

const OVERFLOW_TEXT_COLORS: Record<DisplayTheme, string> = {
  "studio-dark": "text-[#e8eaee]",
  "paper-light": "text-[#e8eaee]",
  "amber-contrast": "text-[#f2c14e]",
};

const BRIDGE_TEXT_COLORS: Record<DisplayTheme, string> = {
  "studio-dark": "text-[#e8eaee]",
  "paper-light": "text-[#141518]",
  "amber-contrast": "text-[#f2c14e]",
};

const OVERFLOW_BOUNDARY_OPACITY = 0.46;

export interface TeleprompterStageProps {
  content: string;
  display: DisplaySettings;
  progress: number;
  isPlaying: boolean;
  manualMode: boolean;
  onManualSeek?: (progress: number) => void;
  onTextHeightChange?: (textHeightPx: number) => void;
  /**
   * Inner margin around the fitted aspect-locked frame.
   * Use `0` for fullscreen `/display` (edge-to-edge on matching screens,
   * clean letterboxing/pillarboxing on mismatched screens) or `"responsive"`
   * for the Studio preview bezel.
   */
  mattePadding?: number | "responsive";
  /**
   * Controller-only option: reserve vertical matte space above and below the
   * preview frame and render the faded, unmirrored continuation of the script
   * so the preview looks like a crop window over the continuous teleprompter.
   * Always leave `false` on `/display`.
   */
  showOverflowContext?: boolean;
  /**
   * Fallback container dimensions before DOM layout measurement (e.g. jsdom).
   */
  defaultContainerSize?: { width: number; height: number };
  screenTestId?: string;
  matteClassName?: string;
  frameClassName?: string;
}

/**
 * Shared aspect-locked virtual stage used by both the Studio Preview and the
 * Dedicated Display (`/display`). Both render the exact same 1080-tall virtual
 * coordinate system scaled uniformly to fit their container so line breaks,
 * typography proportions, margins, side anchors, fade depth, mirroring, and
 * scroll positions match identically.
 */
export function TeleprompterStage({
  content,
  display,
  progress,
  isPlaying,
  manualMode,
  onManualSeek,
  onTextHeightChange,
  mattePadding = 0,
  showOverflowContext = false,
  defaultContainerSize = { width: 1280, height: 720 },
  screenTestId,
  matteClassName = "bg-[#050608]",
  frameClassName = "",
}: TeleprompterStageProps) {
  const wellRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState(defaultContainerSize);
  const [measuredTextHeight, setMeasuredTextHeight] = useState(900);
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const handleTextHeightChange = useCallback(
    (nextTextHeightPx: number) => {
      if (showOverflowContext) {
        setMeasuredTextHeight(nextTextHeightPx);
      }
      onTextHeightChange?.(nextTextHeightPx);
    },
    [onTextHeightChange, showOverflowContext],
  );

  const measure = useCallback(() => {
    const well = wellRef.current;
    if (!well) return;
    const width = well.clientWidth;
    const height = well.clientHeight;
    if (width > 0 && height > 0) {
      setContainerSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
    }
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const well = wellRef.current;
    const onResize = () => measure();
    window.addEventListener("resize", onResize);

    if (!well || typeof ResizeObserver === "undefined") {
      return () => window.removeEventListener("resize", onResize);
    }

    const observer = new ResizeObserver(onResize);
    observer.observe(well);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [measure]);

  const ratio = resolveAspectRatioValue(
    display.aspectRatio,
    display.customAspectWidth,
    display.customAspectHeight,
  );
  const aspectLabel = formatAspectRatioLabel(
    display.aspectRatio,
    display.customAspectWidth,
    display.customAspectHeight,
  );
  const stageSize = computeVirtualStageSize(ratio);
  const stageRatio = stageSize.width / stageSize.height;

  const effectiveLinesPerScreen = clampLinesPerScreen(
    display.linesPerScreen,
    computeMinLinesPerScreen(display),
  );
  const targetContextLines = showOverflowContext
    ? computePreviewContextLines({
        aspectRatio: display.aspectRatio,
        customAspectWidth: display.customAspectWidth,
        customAspectHeight: display.customAspectHeight,
        horizontalPaddingPct: display.horizontalPaddingPct,
        lineHeight: display.lineHeight,
        linesPerScreen: effectiveLinesPerScreen,
      })
    : 0;

  const pad =
    mattePadding === "responsive"
      ? containerSize.width < 480
        ? 12
        : 24
      : Math.max(0, mattePadding);
  const availWidth = Math.max(120, containerSize.width - pad * 2);
  const minFrameHeight = Math.min(
    120,
    Math.max(80, containerSize.height * 0.3),
  );
  const availHeight =
    targetContextLines > 0
      ? Math.max(
          minFrameHeight,
          Math.min(
            containerSize.height - pad * 2,
            containerSize.height *
              (effectiveLinesPerScreen /
                (effectiveLinesPerScreen + 2 * targetContextLines)),
          ),
        )
      : Math.max(120, containerSize.height - pad * 2);
  const fittedBox = fitAspectBox(availWidth, availHeight, stageRatio);
  const stageScale =
    fittedBox.height > 0 ? fittedBox.height / stageSize.height : 0.333;

  const frameTop = Math.max(0, (containerSize.height - fittedBox.height) / 2);
  const maxBleedPx =
    targetContextLines > 0
      ? (MAX_PREVIEW_CONTEXT_LINES / effectiveLinesPerScreen) * fittedBox.height
      : 0;
  const topBleedPx = Math.min(frameTop, maxBleedPx);
  const bottomBleedPx = Math.min(
    Math.max(0, containerSize.height - frameTop - fittedBox.height),
    maxBleedPx,
  );
  const visibleBleedLines =
    fittedBox.height > 0
      ? (topBleedPx / fittedBox.height) * effectiveLinesPerScreen
      : 0;

  const paragraphs = useMemo(() => splitScriptParagraphs(content), [content]);
  const fontOption = getFontOption(display.fontFamily);
  const effectiveProgress = dragProgress ?? progress;
  const scrollLayout = computeCanvasVerticalLayout({
    stageHeightPx: stageSize.height,
    linesPerScreen: effectiveLinesPerScreen,
    lineHeight: display.lineHeight,
    readingGuideOffsetPct: display.readingGuideOffsetPct,
    textHeightPx: measuredTextHeight,
    progress: effectiveProgress,
  });

  const renderOverflowLayers =
    showOverflowContext &&
    paragraphs.length > 0 &&
    topBleedPx > 0 &&
    bottomBleedPx > 0;
  const isMirrored = display.mirrorHorizontal || display.mirrorVertical;
  const clampedFadeDepthPct = Math.min(42, Math.max(0, display.fadeDepthPct));
  const fadeZonePx = (clampedFadeDepthPct / 100) * fittedBox.height;
  const renderEdgeBridge =
    renderOverflowLayers && !isMirrored && fadeZonePx > 1;
  const bleedTextColor = OVERFLOW_TEXT_COLORS[display.theme];
  const bridgeTextColor = BRIDGE_TEXT_COLORS[display.theme];
  const bleedColumnBg =
    display.theme === "paper-light" ? "bg-transparent" : "bg-[#090a0c]/55";

  const renderOverflowScript = (
    verticalOffsetPx: number,
    textColorClass: string,
  ) => (
    <div
      style={{
        position: "absolute",
        top: `${verticalOffsetPx.toFixed(2)}px`,
        left: 0,
        width: `${stageSize.width}px`,
        height: `${stageSize.height}px`,
        transform: `scale(${stageScale})`,
        transformOrigin: "top left",
        opacity: OVERFLOW_BOUNDARY_OPACITY,
      }}
    >
      <div
        style={{
          transform: `translate3d(0, ${scrollLayout.translateY.toFixed(2)}px, 0)`,
          willChange: isPlaying || dragProgress !== null ? "transform" : "auto",
          paddingTop: `${scrollLayout.topSpacerPx}px`,
          paddingBottom: `${scrollLayout.bottomSpacerPx}px`,
          paddingLeft: `${display.horizontalPaddingPct}%`,
          paddingRight: `${display.horizontalPaddingPct}%`,
        }}
      >
        <div
          dir={display.textDirection}
          style={{
            fontFamily: fontOption.cssFamily,
            fontWeight: fontOption.weight,
            fontSize: `${scrollLayout.effectiveFontSize.toFixed(2)}px`,
            lineHeight: display.lineHeight,
            lineBreak: display.fontFamily === "cjk-sans" ? "strict" : "auto",
            letterSpacing: fontOption.letterSpacing,
            fontOpticalSizing: "auto",
            fontKerning: "normal",
          }}
          className={`w-full break-words whitespace-pre-wrap ${textColorClass}`}
        >
          {paragraphs.map((paragraph, idx) => (
            <p
              key={idx}
              dir={display.textDirection}
              className="mb-[0.85em] last:mb-0"
            >
              {paragraph}
            </p>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={wellRef}
      className={`relative min-h-0 flex-1 overflow-hidden ${matteClassName}`}
    >
      {renderOverflowLayers && (
        <div
          data-testid="studio-preview-context-before"
          data-empty={scrollLayout.hasOverflowBefore ? "false" : "true"}
          data-context-lines={visibleBleedLines.toFixed(1)}
          aria-hidden="true"
          style={{
            width: `${fittedBox.width.toFixed(2)}px`,
            height: `${topBleedPx.toFixed(2)}px`,
            top: `${(frameTop - topBleedPx).toFixed(2)}px`,
            maskImage:
              "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.42) 28%, rgba(0,0,0,0.82) 62%, rgba(0,0,0,1) 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.42) 28%, rgba(0,0,0,0.82) 62%, rgba(0,0,0,1) 100%)",
          }}
          className={`pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 overflow-hidden select-none ${bleedColumnBg}`}
        >
          {renderOverflowScript(topBleedPx, bleedTextColor)}
        </div>
      )}

      <div
        data-testid={screenTestId}
        data-aspect-ratio={aspectLabel}
        data-virtual-width={stageSize.width}
        data-virtual-height={stageSize.height}
        data-stage-scale={stageScale.toFixed(4)}
        style={{
          width: `${fittedBox.width.toFixed(2)}px`,
          height: `${fittedBox.height.toFixed(2)}px`,
          top: `${frameTop.toFixed(2)}px`,
        }}
        className={`absolute left-1/2 z-20 -translate-x-1/2 overflow-hidden ${frameClassName}`}
      >
        <div
          style={{
            width: `${stageSize.width}px`,
            height: `${stageSize.height}px`,
            transform: `scale(${stageScale})`,
            transformOrigin: "top left",
          }}
        >
          <TeleprompterCanvas
            content={content}
            display={display}
            progress={progress}
            isPlaying={isPlaying}
            manualMode={manualMode}
            virtualWidth={stageSize.width}
            virtualHeight={stageSize.height}
            interactionScale={stageScale}
            onManualSeek={onManualSeek}
            onTextHeightChange={handleTextHeightChange}
            onDragProgressChange={
              showOverflowContext ? setDragProgress : undefined
            }
            className="h-full w-full"
          />
        </div>
      </div>

      {/* Seamless edge-fade bridge so text transitions monotonically across the crop border without a blackout gap */}
      {renderEdgeBridge && (
        <>
          <div
            data-testid="studio-preview-context-bridge-top"
            aria-hidden="true"
            style={{
              width: `${fittedBox.width.toFixed(2)}px`,
              height: `${fadeZonePx.toFixed(2)}px`,
              top: `${frameTop.toFixed(2)}px`,
              maskImage:
                "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.42) 55%, transparent 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.42) 55%, transparent 100%)",
            }}
            className="pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 overflow-hidden select-none"
          >
            {renderOverflowScript(0, bridgeTextColor)}
          </div>

          <div
            data-testid="studio-preview-context-bridge-bottom"
            aria-hidden="true"
            style={{
              width: `${fittedBox.width.toFixed(2)}px`,
              height: `${fadeZonePx.toFixed(2)}px`,
              top: `${(frameTop + fittedBox.height - fadeZonePx).toFixed(2)}px`,
              maskImage:
                "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.42) 45%, rgba(0,0,0,1) 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.42) 45%, rgba(0,0,0,1) 100%)",
            }}
            className="pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 overflow-hidden select-none"
          >
            {renderOverflowScript(
              -(fittedBox.height - fadeZonePx),
              bridgeTextColor,
            )}
          </div>
        </>
      )}

      {/* Subtle broadcast viewfinder corner ticks framing the live display crop */}
      {renderOverflowLayers && (
        <div
          aria-hidden="true"
          style={{
            width: `${fittedBox.width.toFixed(2)}px`,
            height: `${fittedBox.height.toFixed(2)}px`,
            top: `${frameTop.toFixed(2)}px`,
          }}
          className="pointer-events-none absolute left-1/2 z-40 -translate-x-1/2"
        >
          <span
            className={`absolute -top-px -left-px h-3 w-3 border-t-2 border-l-2 ${
              display.theme === "paper-light"
                ? "border-zinc-500/85"
                : "border-zinc-300/75"
            }`}
          />
          <span
            className={`absolute -top-px -right-px h-3 w-3 border-t-2 border-r-2 ${
              display.theme === "paper-light"
                ? "border-zinc-500/85"
                : "border-zinc-300/75"
            }`}
          />
          <span
            className={`absolute -bottom-px -left-px h-3 w-3 border-b-2 border-l-2 ${
              display.theme === "paper-light"
                ? "border-zinc-500/85"
                : "border-zinc-300/75"
            }`}
          />
          <span
            className={`absolute -right-px -bottom-px h-3 w-3 border-r-2 border-b-2 ${
              display.theme === "paper-light"
                ? "border-zinc-500/85"
                : "border-zinc-300/75"
            }`}
          />
        </div>
      )}

      {renderOverflowLayers && (
        <div
          data-testid="studio-preview-context-after"
          data-empty={scrollLayout.hasOverflowAfter ? "false" : "true"}
          data-context-lines={visibleBleedLines.toFixed(1)}
          aria-hidden="true"
          style={{
            width: `${fittedBox.width.toFixed(2)}px`,
            height: `${bottomBleedPx.toFixed(2)}px`,
            top: `${(frameTop + fittedBox.height).toFixed(2)}px`,
            maskImage:
              "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.82) 38%, rgba(0,0,0,0.42) 72%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.82) 38%, rgba(0,0,0,0.42) 72%, transparent 100%)",
          }}
          className={`pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 overflow-hidden select-none ${bleedColumnBg}`}
        >
          {renderOverflowScript(-fittedBox.height, bleedTextColor)}
        </div>
      )}
    </div>
  );
}
