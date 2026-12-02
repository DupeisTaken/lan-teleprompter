import { describe, expect, it } from "vitest";
import {
  calculateProgressPerSecond,
  calculateReadTestResult,
  classifyPace,
  countWords,
  estimateDurationSeconds,
  extractReadTestExcerpt,
  formatDuration,
} from "../../src/shared/pace.js";

describe("pace utilities", () => {
  it("counts Latin words, contractions, and CJK characters accurately", () => {
    expect(countWords("Hello world, don't stop moving!")).toBe(5);
    expect(countWords("大家好欢迎来到今晚的发布会")).toBe(13);
    expect(countWords("Hello 世界 2026")).toBe(4);
    expect(countWords("   ")).toBe(0);
  });

  it("estimates and formats speech duration cleanly", () => {
    expect(estimateDurationSeconds(150, 150)).toBe(60);
    expect(estimateDurationSeconds(0, 150)).toBe(0);
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(125.4)).toBe("2:05");
  });

  it("calculates progress rate per second with a minimum effective word floor", () => {
    const rate = calculateProgressPerSecond(120, 120);
    expect(rate).toBeCloseTo(1 / 60, 5);

    // Very short script uses effective floor of 20 words
    const shortRate = calculateProgressPerSecond(5, 120);
    expect(shortRate).toBeCloseTo(2 / 20, 5);
  });

  it("computes read-test pace metrics and clamps extreme results", () => {
    const result = calculateReadTestResult(80, 32_000, 300);
    expect(result.measuredWpm).toBe(150);
    expect(result.recommendedWpm).toBe(150);
    expect(result.paceLabel).toBe("Conversational");
    expect(result.estimatedScriptSeconds).toBeCloseTo(120, 2);

    const tooFast = calculateReadTestResult(200, 5_000, 200);
    expect(tooFast.recommendedWpm).toBe(320);

    const tooSlow = calculateReadTestResult(5, 30_000, 200);
    expect(tooSlow.recommendedWpm).toBe(40);
  });

  it("classifies speaking pace bands", () => {
    expect(classifyPace(95)).toBe("Deliberate");
    expect(classifyPace(115)).toBe("Measured");
    expect(classifyPace(140)).toBe("Conversational");
    expect(classifyPace(170)).toBe("Brisk");
    expect(classifyPace(210)).toBe("Rapid");
  });

  it("extracts sentence-aligned read test excerpts from longer drafts", () => {
    const draft = [
      "First sentence introduces the topic clearly for everyone in the room.",
      "Second sentence expands on the idea with concrete details and rhythm.",
      "Third sentence gives a practical example that listeners remember easily.",
      "Fourth sentence wraps up with a strong call to action for the whole team.",
    ].join(" ");

    const excerpt = extractReadTestExcerpt(draft, 22);
    expect(countWords(excerpt)).toBeGreaterThanOrEqual(20);
    expect(countWords(excerpt)).toBeLessThan(countWords(draft));
    expect(excerpt.endsWith(".")).toBe(true);
  });
});
