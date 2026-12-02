import { calculateProgressPerSecond, clampWpm } from "./pace.js";
import type { PlaybackState } from "./protocol.js";

export function clampProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.min(1, Math.max(0, progress));
}

export function computeCurrentProgress(
  playback: PlaybackState,
  wordCount: number,
  serverNowMs: number,
): number {
  if (!playback.isPlaying) {
    return clampProgress(playback.anchorProgress);
  }
  const elapsedSeconds = Math.max(
    0,
    (serverNowMs - playback.anchorServerTimeMs) / 1000,
  );
  const rate = calculateProgressPerSecond(wordCount, playback.wordsPerMinute);
  return clampProgress(playback.anchorProgress + elapsedSeconds * rate);
}

/**
 * Commits the current interpolated progress into `anchorProgress` at `serverNowMs`
 * so subsequent speed or play/pause changes continue seamlessly without jumping.
 */
export function rebasePlaybackAnchor(
  playback: PlaybackState,
  wordCount: number,
  serverNowMs: number,
): PlaybackState {
  const currentProgress = computeCurrentProgress(
    playback,
    wordCount,
    serverNowMs,
  );
  return {
    ...playback,
    anchorProgress: currentProgress,
    anchorServerTimeMs: serverNowMs,
  };
}

export function applyPlaybackUpdate(
  playback: PlaybackState,
  wordCount: number,
  serverNowMs: number,
  update: {
    isPlaying?: boolean;
    manualMode?: boolean;
    wordsPerMinute?: number;
  },
): PlaybackState {
  const rebased = rebasePlaybackAnchor(playback, wordCount, serverNowMs);
  let nextIsPlaying = update.isPlaying ?? rebased.isPlaying;
  let nextManualMode = update.manualMode ?? rebased.manualMode;

  if (update.manualMode === true) {
    nextIsPlaying = false;
  } else if (update.isPlaying === true) {
    nextManualMode = false;
  }

  // If starting playback while already at the end, restart from the top smoothly
  const anchorProgress =
    nextIsPlaying && rebased.anchorProgress >= 0.999
      ? 0
      : rebased.anchorProgress;

  return {
    ...rebased,
    anchorProgress,
    isPlaying: nextIsPlaying,
    manualMode: nextManualMode,
    wordsPerMinute:
      update.wordsPerMinute !== undefined
        ? clampWpm(update.wordsPerMinute)
        : rebased.wordsPerMinute,
    scrollRevision: rebased.scrollRevision + 1,
  };
}

export function applyPlaybackSeek(
  playback: PlaybackState,
  serverNowMs: number,
  targetProgress: number,
  pauseIfPlaying = false,
): PlaybackState {
  return {
    ...playback,
    isPlaying: pauseIfPlaying ? false : playback.isPlaying,
    anchorProgress: clampProgress(targetProgress),
    anchorServerTimeMs: serverNowMs,
    scrollRevision: playback.scrollRevision + 1,
  };
}
