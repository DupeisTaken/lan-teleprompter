import { useEffect, useState } from "react";
import { computeCurrentProgress } from "../../shared/playback.js";
import type { PlaybackState } from "../../shared/protocol.js";

/**
 * Computes smooth 60-120fps local playback progress from the server-authoritative
 * playback anchor and estimated clock offset.
 */
export function useRafProgress(
  playback: PlaybackState | null,
  wordCount: number,
  clockOffsetMs: number,
): number {
  const [progress, setProgress] = useState<number>(() =>
    playback
      ? computeCurrentProgress(playback, wordCount, Date.now() + clockOffsetMs)
      : 0,
  );

  useEffect(() => {
    if (!playback) return;

    const update = () => {
      const next = computeCurrentProgress(
        playback,
        wordCount,
        Date.now() + clockOffsetMs,
      );
      setProgress(next);
    };

    update();

    if (!playback.isPlaying) {
      return;
    }

    let rafId = 0;
    const tick = () => {
      const next = computeCurrentProgress(
        playback,
        wordCount,
        Date.now() + clockOffsetMs,
      );
      setProgress(next);
      if (next < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [playback, wordCount, clockOffsetMs]);

  return progress;
}
