import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  computeVirtualStageSize,
  fitAspectBox,
  formatAspectRatioLabel,
  resolveAspectRatioValue,
} from "../../shared/display.js";
import type { DisplaySettings } from "../../shared/protocol.js";
import { TeleprompterCanvas } from "./TeleprompterCanvas.js";

export interface TeleprompterStageProps {
  content: string;
  display: DisplaySettings;
  progress: number;
  isPlaying: boolean;
  manualMode: boolean;
  onManualSeek?: (progress: number) => void;
  /**
   * Inner margin around the fitted aspect-locked frame.
   * Use `0` for fullscreen `/display` (edge-to-edge on matching screens,
   * clean letterboxing/pillarboxing on mismatched screens) or `"responsive"`
   * for the Studio preview bezel.
   */
  mattePadding?: number | "responsive";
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
  mattePadding = 0,
  defaultContainerSize = { width: 1280, height: 720 },
  screenTestId,
  matteClassName = "bg-[#050608]",
  frameClassName = "",
}: TeleprompterStageProps) {
  const wellRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState(defaultContainerSize);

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

  const pad =
    mattePadding === "responsive"
      ? containerSize.width < 480
        ? 12
        : 24
      : Math.max(0, mattePadding);
  const availWidth = Math.max(120, containerSize.width - pad * 2);
  const availHeight = Math.max(120, containerSize.height - pad * 2);
  const fittedBox = fitAspectBox(availWidth, availHeight, stageRatio);
  const stageScale =
    fittedBox.height > 0 ? fittedBox.height / stageSize.height : 0.333;

  return (
    <div
      ref={wellRef}
      className={`relative min-h-0 flex-1 overflow-hidden ${matteClassName}`}
    >
      <div
        data-testid={screenTestId}
        data-aspect-ratio={aspectLabel}
        data-virtual-width={stageSize.width}
        data-virtual-height={stageSize.height}
        data-stage-scale={stageScale.toFixed(4)}
        style={{
          width: `${fittedBox.width.toFixed(2)}px`,
          height: `${fittedBox.height.toFixed(2)}px`,
        }}
        className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden ${frameClassName}`}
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
            className="h-full w-full"
          />
        </div>
      </div>
    </div>
  );
}
