import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  clampLinesPerScreen,
  computeCanvasVerticalLayout,
  computeMinLinesPerScreen,
  splitScriptParagraphs,
} from "../../shared/display.js";
import { clampProgress } from "../../shared/playback.js";
import type { DisplaySettings, DisplayTheme } from "../../shared/protocol.js";
import { getFontOption } from "../lib/fonts.js";

const THEME_STYLES: Record<
  DisplayTheme,
  {
    bg: string;
    text: string;
    muted: string;
    anchor: string;
    fadeColor: string;
  }
> = {
  "studio-dark": {
    bg: "bg-[#090a0c]",
    text: "text-[#e8eaee]",
    muted: "text-zinc-500",
    anchor: "text-red-500",
    fadeColor: "9, 10, 12",
  },
  "paper-light": {
    bg: "bg-[#f7f7f5]",
    text: "text-[#141518]",
    muted: "text-zinc-400",
    anchor: "text-red-600",
    fadeColor: "247, 247, 245",
  },
  "amber-contrast": {
    bg: "bg-[#090a0c]",
    text: "text-[#f2c14e]",
    muted: "text-amber-900",
    anchor: "text-[#f2c14e]",
    fadeColor: "9, 10, 12",
  },
};

export interface TeleprompterCanvasProps {
  content: string;
  display: DisplaySettings;
  progress: number;
  isPlaying: boolean;
  manualMode: boolean;
  /**
   * Optional fixed virtual stage dimensions (e.g. 1920x1080 for WYSIWYG Studio mini preview).
   * When omitted (e.g. fullscreen /display), the canvas measures its actual viewport.
   */
  virtualWidth?: number;
  virtualHeight?: number;
  /**
   * Visual scale applied by an ancestor CSS transform so pointer dragging matches cursor distance.
   */
  interactionScale?: number;
  onManualSeek?: (progress: number) => void;
  /**
   * Optional callbacks used by `TeleprompterStage` to keep out-of-frame Studio
   * crop continuation layers aligned pixel-for-pixel during resizing and dragging.
   */
  onTextHeightChange?: (textHeightPx: number) => void;
  onDragProgressChange?: (dragProgress: number | null) => void;
  className?: string;
}

export function TeleprompterCanvas({
  content,
  display,
  progress,
  isPlaying,
  manualMode,
  virtualWidth,
  virtualHeight,
  interactionScale = 1,
  onManualSeek,
  onTextHeightChange,
  onDragProgressChange,
  className = "",
}: TeleprompterCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);

  const [metrics, setMetrics] = useState({
    viewportWidth: virtualWidth ?? 1280,
    viewportHeight: virtualHeight ?? 720,
    textHeight: 900,
  });
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startProgress: number;
    latestProgress: number;
    moved: boolean;
    lastSentMs: number;
  } | null>(null);

  const lastWheelSentMsRef = useRef(0);
  const wheelProgressRef = useRef<number | null>(null);
  const wheelReleaseTimerRef = useRef<number | null>(null);

  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    const text = textRef.current;
    if (!viewport || !text) return;
    const measuredWidth =
      virtualWidth ?? (viewport.clientWidth > 0 ? viewport.clientWidth : 1280);
    const measuredHeight =
      virtualHeight ??
      (viewport.clientHeight > 0 ? viewport.clientHeight : 720);
    const nextViewportWidth = Math.max(160, measuredWidth);
    const nextViewportHeight = Math.max(160, measuredHeight);
    const nextTextHeight = Math.max(1, text.scrollHeight);
    setMetrics((prev) =>
      prev.viewportWidth === nextViewportWidth &&
      prev.viewportHeight === nextViewportHeight &&
      prev.textHeight === nextTextHeight
        ? prev
        : {
            viewportWidth: nextViewportWidth,
            viewportHeight: nextViewportHeight,
            textHeight: nextTextHeight,
          },
    );
  }, [virtualHeight, virtualWidth]);

  useLayoutEffect(() => {
    measure();
  }, [
    measure,
    content,
    display.linesPerScreen,
    display.lineHeight,
    display.horizontalPaddingPct,
    display.fontFamily,
    display.textDirection,
    virtualWidth,
    virtualHeight,
  ]);

  useEffect(() => {
    const viewport = viewportRef.current;
    const text = textRef.current;
    if (!viewport || !text || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => measure());
    observer.observe(viewport);
    observer.observe(text);
    return () => observer.disconnect();
  }, [measure]);

  useEffect(() => {
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts) return;

    let cancelled = false;
    const handleFontLoad = () => {
      if (!cancelled) {
        measure();
      }
    };

    void fonts.ready.then(handleFontLoad).catch(() => undefined);
    fonts.addEventListener?.("loadingdone", handleFontLoad);
    return () => {
      cancelled = true;
      fonts.removeEventListener?.("loadingdone", handleFontLoad);
    };
  }, [measure]);

  useEffect(() => {
    return () => {
      if (wheelReleaseTimerRef.current !== null) {
        window.clearTimeout(wheelReleaseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    onTextHeightChange?.(metrics.textHeight);
  }, [metrics.textHeight, onTextHeightChange]);

  useEffect(() => {
    onDragProgressChange?.(dragProgress);
  }, [dragProgress, onDragProgressChange]);

  const stageWidth = virtualWidth ?? metrics.viewportWidth;
  const stageHeight = virtualHeight ?? metrics.viewportHeight;

  const effectiveProgress = dragProgress ?? progress;
  const effectiveLinesPerScreen = clampLinesPerScreen(
    display.linesPerScreen,
    computeMinLinesPerScreen(display),
  );
  // Align the vertical midpoint of line 1 directly with the side anchors at progress = 0,
  // and the vertical midpoint of the final line directly with the side anchors at progress = 1.
  const {
    effectiveFontSize,
    topSpacerPx,
    bottomSpacerPx,
    maxScrollPx,
    translateY,
  } = computeCanvasVerticalLayout({
    stageHeightPx: stageHeight,
    linesPerScreen: effectiveLinesPerScreen,
    lineHeight: display.lineHeight,
    readingGuideOffsetPct: display.readingGuideOffsetPct,
    textHeightPx: metrics.textHeight,
    progress: effectiveProgress,
  });

  const minStageDim = Math.min(stageWidth, stageHeight);
  const anchorHeightPx = Math.round(
    Math.min(34, Math.max(12, minStageDim * 0.025)),
  );
  const anchorWidthPx = Math.round(anchorHeightPx * 0.8);
  const anchorInsetPx = Math.round(
    Math.min(18, Math.max(6, minStageDim * 0.008)),
  );
  const manualBadgeFontPx = Math.round(
    Math.min(20, Math.max(10, stageHeight * 0.015)),
  );

  const theme = THEME_STYLES[display.theme];
  const fontOption = getFontOption(display.fontFamily);

  const fadeMaskStyle = useMemo<CSSProperties>(() => {
    const fade = Math.min(42, Math.max(0, display.fadeDepthPct));
    if (fade <= 0) {
      return {};
    }
    const softStop = Math.max(2, Math.round(fade * 0.42));
    const gradient = `linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.28) ${softStop}%, rgba(0,0,0,1) ${fade}%, rgba(0,0,0,1) ${100 - fade}%, rgba(0,0,0,0.28) ${100 - softStop}%, transparent 100%)`;
    return {
      maskImage: gradient,
      WebkitMaskImage: gradient,
    };
  }, [display.fadeDepthPct]);

  const mirrorTransform = useMemo(() => {
    const scaleX = display.mirrorHorizontal ? -1 : 1;
    const scaleY = display.mirrorVertical ? -1 : 1;
    if (scaleX === 1 && scaleY === 1) return undefined;
    return `scale(${scaleX}, ${scaleY})`;
  }, [display.mirrorHorizontal, display.mirrorVertical]);

  const emitThrottledSeek = useCallback(
    (nextProgress: number, force = false) => {
      if (!onManualSeek) return;
      const now = performance.now();
      if (force || now - lastWheelSentMsRef.current >= 28) {
        lastWheelSentMsRef.current = now;
        onManualSeek(nextProgress);
      }
    },
    [onManualSeek],
  );

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      if (!onManualSeek) return;
      event.preventDefault();
      const direction = display.mirrorVertical ? -1 : 1;
      const base = wheelProgressRef.current ?? effectiveProgress;
      const deltaProgress =
        (event.deltaY * direction) / Math.max(260, maxScrollPx);
      const next = clampProgress(base + deltaProgress);

      wheelProgressRef.current = next;
      setDragProgress(next);
      emitThrottledSeek(next, false);

      if (wheelReleaseTimerRef.current !== null) {
        window.clearTimeout(wheelReleaseTimerRef.current);
      }
      wheelReleaseTimerRef.current = window.setTimeout(() => {
        if (wheelProgressRef.current !== null) {
          emitThrottledSeek(wheelProgressRef.current, true);
        }
        wheelProgressRef.current = null;
        setDragProgress(null);
      }, 140);
    },
    [
      display.mirrorVertical,
      effectiveProgress,
      emitThrottledSeek,
      maxScrollPx,
      onManualSeek,
    ],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!onManualSeek) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      event.currentTarget.setPointerCapture(event.pointerId);
      dragStateRef.current = {
        pointerId: event.pointerId,
        startY: event.clientY,
        startProgress: effectiveProgress,
        latestProgress: effectiveProgress,
        moved: false,
        lastSentMs: 0,
      };
      setDragProgress(effectiveProgress);
    },
    [effectiveProgress, onManualSeek],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== event.pointerId || !onManualSeek) return;

      const direction = display.mirrorVertical ? -1 : 1;
      const safeScale = Math.max(0.05, interactionScale);
      const deltaY = ((drag.startY - event.clientY) * direction) / safeScale;
      const next = clampProgress(
        drag.startProgress + deltaY / Math.max(240, maxScrollPx),
      );
      drag.moved = true;
      drag.latestProgress = next;
      setDragProgress(next);

      const now = performance.now();
      if (now - drag.lastSentMs >= 28) {
        drag.lastSentMs = now;
        onManualSeek(next);
      }
    },
    [display.mirrorVertical, interactionScale, maxScrollPx, onManualSeek],
  );

  const endPointerDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      dragStateRef.current = null;
      if (drag.moved && onManualSeek) {
        onManualSeek(drag.latestProgress);
      }
      setDragProgress(null);
    },
    [onManualSeek],
  );

  const paragraphs = useMemo(() => splitScriptParagraphs(content), [content]);

  return (
    <div
      ref={viewportRef}
      data-testid="teleprompter-canvas"
      data-fade-depth={display.fadeDepthPct}
      data-font-family={display.fontFamily}
      data-lines-per-screen={effectiveLinesPerScreen}
      onScroll={(e) => {
        if (e.currentTarget.scrollTop !== 0) {
          e.currentTarget.scrollTop = 0;
        }
      }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointerDrag}
      onPointerCancel={endPointerDrag}
      className={`relative touch-none overflow-hidden select-none ${theme.bg} ${
        onManualSeek ? "cursor-grab active:cursor-grabbing" : ""
      } ${className}`}
      aria-label="Teleprompter live text display"
    >
      {/* Side reading anchors only — scaled proportionally so they stay visible from stage distance */}
      {display.showReadingGuide && (
        <div
          aria-hidden="true"
          data-testid="teleprompter-side-anchors"
          className="pointer-events-none absolute inset-x-0 z-20 flex items-center justify-between"
          style={{
            top: `${display.readingGuideOffsetPct}%`,
            transform: "translateY(-50%)",
            paddingLeft: `${anchorInsetPx}px`,
            paddingRight: `${anchorInsetPx}px`,
          }}
        >
          <div className={`flex items-center ${theme.anchor}`}>
            <svg
              width={anchorWidthPx}
              height={anchorHeightPx}
              viewBox="0 0 10 12"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M0 1L10 6L0 11V1Z" />
            </svg>
          </div>

          <div className={`flex items-center ${theme.anchor}`}>
            <svg
              width={anchorWidthPx}
              height={anchorHeightPx}
              viewBox="0 0 10 12"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M10 1L0 6L10 11V1Z" />
            </svg>
          </div>
        </div>
      )}

      {/* Masked scrolling script layer with top & bottom edge fade */}
      <div
        data-testid="teleprompter-fade-layer"
        className="relative h-full w-full"
        style={{
          ...fadeMaskStyle,
          transform: mirrorTransform,
        }}
      >
        <div
          style={{
            transform: `translate3d(0, ${translateY.toFixed(2)}px, 0)`,
            willChange:
              isPlaying || dragProgress !== null ? "transform" : "auto",
            paddingTop: `${topSpacerPx}px`,
            paddingBottom: `${bottomSpacerPx}px`,
            paddingLeft: `${display.horizontalPaddingPct}%`,
            paddingRight: `${display.horizontalPaddingPct}%`,
          }}
        >
          <div
            ref={textRef}
            data-testid="teleprompter-text-column"
            dir={display.textDirection}
            style={{
              fontFamily: fontOption.cssFamily,
              fontWeight: fontOption.weight,
              fontSize: `${effectiveFontSize.toFixed(2)}px`,
              lineHeight: display.lineHeight,
              lineBreak: display.fontFamily === "cjk-sans" ? "strict" : "auto",
              letterSpacing: fontOption.letterSpacing,
              fontOpticalSizing: "auto",
              fontKerning: "normal",
            }}
            className={`w-full break-words whitespace-pre-wrap ${theme.text}`}
          >
            {paragraphs.length === 0 ? (
              <p className={`italic ${theme.muted}`}>
                Empty draft. Type in the Script tab to preview it live.
              </p>
            ) : (
              paragraphs.map((paragraph, idx) => (
                <p
                  key={idx}
                  dir={display.textDirection}
                  className="mb-[0.85em] last:mb-0"
                >
                  {paragraph}
                </p>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Subtle top & bottom ambient edge fade overlays reinforcing the mask */}
      {display.fadeDepthPct > 0 && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10"
            style={{
              height: `${Math.min(40, Math.round(display.fadeDepthPct * 0.95))}%`,
              background: `linear-gradient(to bottom, rgba(${theme.fadeColor}, 0.9) 0%, rgba(${theme.fadeColor}, 0.35) 55%, rgba(${theme.fadeColor}, 0) 100%)`,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10"
            style={{
              height: `${Math.min(40, Math.round(display.fadeDepthPct * 0.95))}%`,
              background: `linear-gradient(to top, rgba(${theme.fadeColor}, 0.9) 0%, rgba(${theme.fadeColor}, 0.35) 55%, rgba(${theme.fadeColor}, 0) 100%)`,
            }}
          />
        </>
      )}

      {manualMode && (
        <div
          style={{ fontSize: `${manualBadgeFontPx}px` }}
          className="pointer-events-none absolute right-4 bottom-4 z-20 rounded border border-zinc-700 bg-[#121318]/90 px-2.5 py-0.5 font-mono tracking-wider text-zinc-300 uppercase"
        >
          Manual
        </div>
      )}
    </div>
  );
}
