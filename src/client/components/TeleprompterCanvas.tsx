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

const THEME_STYLES: Record<
  DisplayTheme,
  {
    bg: string;
    text: string;
    muted: string;
    guideBand: string;
    guideLine: string;
    chevron: string;
    fadeColor: string;
  }
> = {
  "studio-dark": {
    bg: "bg-black",
    text: "text-zinc-50",
    muted: "text-zinc-500",
    guideBand: "bg-sky-400/[0.06]",
    guideLine: "border-sky-400/35",
    chevron: "text-sky-400",
    fadeColor: "0, 0, 0",
  },
  "paper-light": {
    bg: "bg-zinc-50",
    text: "text-zinc-950",
    muted: "text-zinc-400",
    guideBand: "bg-sky-600/[0.07]",
    guideLine: "border-sky-600/35",
    chevron: "text-sky-600",
    fadeColor: "250, 250, 250",
  },
  "amber-contrast": {
    bg: "bg-black",
    text: "text-amber-300",
    muted: "text-amber-900",
    guideBand: "bg-amber-400/[0.08]",
    guideLine: "border-amber-400/40",
    chevron: "text-amber-400",
    fadeColor: "0, 0, 0",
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

  // Scroll span moves the text from first line on the reading guide to last line on the reading guide
  const maxScrollPx = Math.max(120, metrics.textHeight - effectiveFontSize);
  const translateY = -(effectiveProgress * maxScrollPx);

  const theme = THEME_STYLES[display.theme];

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
      // Ignore secondary mouse buttons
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
      {/* Reading focus guide */}
      {display.showReadingGuide && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
          style={{ top: `${display.readingGuideOffsetPct}%` }}
        >
          <div
            className={`relative flex w-full items-center border-y ${theme.guideBand} ${theme.guideLine}`}
            style={{
              height: `${Math.round(effectiveFontSize * display.lineHeight * 1.15)}px`,
              transform: "translateY(-15%)",
            }}
          >
            <span
              className={`ml-2 text-lg leading-none font-bold opacity-85 ${theme.chevron}`}
            >
              ▸
            </span>
            <div className="flex-1" />
            <span
              className={`mr-2 text-lg leading-none font-bold opacity-85 ${theme.chevron}`}
            >
              ◂
            </span>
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
            paddingTop: `${Math.round((metrics.viewportHeight * display.readingGuideOffsetPct) / 100)}px`,
            paddingBottom: `${Math.round((metrics.viewportHeight * (100 - display.readingGuideOffsetPct)) / 100)}px`,
            paddingLeft: `${display.horizontalPaddingPct}%`,
            paddingRight: `${display.horizontalPaddingPct}%`,
          }}
        >
          <div
            ref={textRef}
            style={{
              fontSize: `${effectiveFontSize}px`,
              lineHeight: display.lineHeight,
            }}
            className={`mx-auto max-w-5xl font-medium tracking-tight break-words whitespace-pre-wrap ${theme.text}`}
          >
            {paragraphs.length === 0 ? (
              <p className={`italic ${theme.muted}`}>
                Your speech script is empty. Start typing in the Draft Editor to
                preview it live here.
              </p>
            ) : (
              paragraphs.map((paragraph, idx) => (
                <p key={idx} className="mb-[0.85em] last:mb-0">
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
              background: `linear-gradient(to bottom, rgba(${theme.fadeColor}, 0.88) 0%, rgba(${theme.fadeColor}, 0.35) 55%, rgba(${theme.fadeColor}, 0) 100%)`,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10"
            style={{
              height: `${Math.min(40, Math.round(display.fadeDepthPct * 0.95))}%`,
              background: `linear-gradient(to top, rgba(${theme.fadeColor}, 0.88) 0%, rgba(${theme.fadeColor}, 0.35) 55%, rgba(${theme.fadeColor}, 0) 100%)`,
            }}
          />
        </>
      )}

      {/* Subtle hint badge in manual scroll mode */}
      {manualMode && (
        <div className="pointer-events-none absolute right-3 bottom-3 z-20 rounded-full border border-amber-400/40 bg-zinc-950/80 px-2.5 py-1 text-[11px] font-medium text-amber-300 backdrop-blur-sm">
          Manual Scroll — Drag or Wheel
        </div>
      )}
    </div>
  );
}
