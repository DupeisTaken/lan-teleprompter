import { describe, expect, it } from "vitest";
import { createDefaultPlaybackState } from "../../src/shared/defaults.js";
import {
  applyPlaybackSeek,
  applyPlaybackUpdate,
  computeCurrentProgress,
} from "../../src/shared/playback.js";

describe("deterministic playback math", () => {
  it("stays stationary while paused and advances smoothly while playing", () => {
    const base = createDefaultPlaybackState(1000);
    expect(computeCurrentProgress(base, 120, 15_000)).toBe(0);

    const playing = applyPlaybackUpdate(base, 120, 1000, {
      isPlaying: true,
      wordsPerMinute: 120,
    });

    // At 120 WPM on a 120-word script, 30 seconds = 50% progress
    expect(computeCurrentProgress(playing, 120, 31_000)).toBeCloseTo(0.5, 4);
    // Clamps at 1.0 past the end
    expect(computeCurrentProgress(playing, 120, 90_000)).toBe(1);
  });

  it("rebases progress seamlessly when changing speed mid-playback", () => {
    const start = applyPlaybackUpdate(createDefaultPlaybackState(0), 120, 0, {
      isPlaying: true,
      wordsPerMinute: 120,
    });

    // At t = 15s (progress = 0.25), double speed to 240 WPM
    const faster = applyPlaybackUpdate(start, 120, 15_000, {
      wordsPerMinute: 240,
    });
    expect(faster.anchorProgress).toBeCloseTo(0.25, 4);

    // After 15 more seconds at 240 WPM (+0.5), should be at 0.75 without jumping
    expect(computeCurrentProgress(faster, 120, 30_000)).toBeCloseTo(0.75, 4);
  });

  it("pauses auto-scroll when entering manual mode and exits manual mode on play", () => {
    const playing = applyPlaybackUpdate(createDefaultPlaybackState(0), 100, 0, {
      isPlaying: true,
    });
    const manual = applyPlaybackUpdate(playing, 100, 5000, {
      manualMode: true,
    });
    expect(manual.isPlaying).toBe(false);
    expect(manual.manualMode).toBe(true);

    const resumed = applyPlaybackUpdate(manual, 100, 6000, {
      isPlaying: true,
    });
    expect(resumed.isPlaying).toBe(true);
    expect(resumed.manualMode).toBe(false);
  });

  it("clamps manual seeks and increments scrollRevision", () => {
    const base = createDefaultPlaybackState(0);
    const sought = applyPlaybackSeek(base, 500, 1.4, true);
    expect(sought.anchorProgress).toBe(1);
    expect(sought.isPlaying).toBe(false);
    expect(sought.scrollRevision).toBe(1);

    const clampedLow = applyPlaybackSeek(sought, 800, -0.5);
    expect(clampedLow.anchorProgress).toBe(0);
  });
});
