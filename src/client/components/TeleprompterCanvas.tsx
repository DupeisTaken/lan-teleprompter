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
  /** Scales typography subtly when rendered in a narrower preview container */
  previewScale?: number;
  onManualSeek?: (progress: number) => void;
  className?: string;
}

export function TeleprompterCanvas({
  content,
  display,
  progress,
  isPlaying,
  manualMode,
  previewScale = 1,
  onManualSeek,
  className = "",
}: TeleprompterCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);

  const [metrics, setMetrics] = useState({
    viewportHeight: 500,
    textHeight: 900,
  });
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const dragStateRef = useRef<{
    pointerId: number;
    startY: number;
    startProgress: number;
    lastSentMs: number;
  } | null>(null);

  const lastWheelSentMsRef = useRef(0);
  const wheelProgressRef = useRef<number | null>(null);
  const wheelReleaseTimerRef = useRef<number | null>(null);

  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    const text = textRef.current;
    if (!viewport || !text) return;
    setMetrics({
      viewportHeight: Math.max(160, viewport.clientHeight),
      textHeight: Math.max(1, text.scrollHeight),
    });
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [
    measure,
    content,
    display.fontSizePx,
    display.lineHeight,
    display.horizontalPaddingPct,
    display.fontFamily,
    previewScale,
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
    return () => {
      if (wheelReleaseTimerRef.current !== null) {
        window.clearTimeout(wheelReleaseTimerRef.current);
      }
    };
  }, []);

  const effectiveProgress = dragProgress ?? progress;
  const effectiveFontSize = Math.max(
    18,
    Math.round(display.fontSizePx * previewScale),
  );
  const lineHeightPx = effectiveFontSize * display.lineHeight;

  // Align the vertical midpoint of line 1 directly with the side anchors at progress = 0,
  // and the vertical midpoint of the final line directly with the side anchors at progress = 1.
  const anchorY =
    (metrics.viewportHeight * display.readingGuideOffsetPct) / 100;
  const topSpacerPx = Math.max(0, Math.round(anchorY - lineHeightPx / 2));
  const bottomSpacerPx = Math.max(
    0,
    Math.round(metrics.viewportHeight - anchorY - lineHeightPx / 2),
  );
  const maxScrollPx = Math.max(120, metrics.textHeight - lineHeightPx);
  const translateY = -(effectiveProgress * maxScrollPx);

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
      const deltaY = (drag.startY - event.clientY) * direction;
      const next = clampProgress(
        drag.startProgress + deltaY / Math.max(240, maxScrollPx),
      );
      setDragProgress(next);

      const now = performance.now();
      if (now - drag.lastSentMs >= 28) {
        drag.lastSentMs = now;
        onManualSeek(next);
      }
    },
    [display.mirrorVertical, maxScrollPx, onManualSeek],
  );

  const endPointerDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      dragStateRef.current = null;
      if (dragProgress !== null && onManualSeek) {
        onManualSeek(dragProgress);
      }
      setDragProgress(null);
    },
    [dragProgress, onManualSeek],
  );

  const paragraphs = useMemo(() => {
    const trimmed = content.replace(/\r\n/g, "\n");
    if (!trimmed.trim()) return [];
    return trimmed.split(/\n{2,}/);
  }, [content]);

  return (
    <div
      ref={viewportRef}
      data-testid="teleprompter-canvas"
      data-fade-depth={display.fadeDepthPct}
      data-font-family={display.fontFamily}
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
      {/* Side reading anchors only — no background shade over text */}
      {display.showReadingGuide && (
        <div
          aria-hidden="true"
          data-testid="teleprompter-side-anchors"
          className="pointer-events-none absolute inset-x-0 z-20 flex items-center justify-between px-2.5"
          style={{
            top: `${display.readingGuideOffsetPct}%`,
            transform: "translateY(-50%)",
          }}
        >
          <div className={`flex items-center gap-1 ${theme.anchor}`}>
            <svg
              width="10"
              height="12"
              viewBox="0 0 10 12"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M0 1L10 6L0 11V1Z" />
            </svg>
            <span className="h-[1.5px] w-2.5 bg-current opacity-55" />
          </div>

          <div className={`flex items-center gap-1 ${theme.anchor}`}>
            <span className="h-[1.5px] w-2.5 bg-current opacity-55" />
            <svg
              width="10"
              height="12"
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
            dir={display.textDirection}
            style={{
              fontFamily: fontOption.cssFamily,
              fontWeight: fontOption.weight,
              fontSize: `${effectiveFontSize}px`,
              lineHeight: display.lineHeight,
              lineBreak: display.fontFamily === "cjk-sans" ? "strict" : "auto",
              letterSpacing: fontOption.letterSpacing,
              fontOpticalSizing: "auto",
              fontKerning: "normal",
            }}
            className={`mx-auto max-w-4xl font-normal break-words whitespace-pre-wrap ${theme.text}`}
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
        <div className="pointer-events-none absolute right-3 bottom-3 z-20 rounded border border-zinc-700 bg-[#121318]/90 px-2 py-0.5 font-mono text-[10px] tracking-wider text-zinc-300 uppercase">
          Manual
        </div>
      )}
    </div>
  );
}
