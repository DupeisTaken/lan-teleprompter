import { describe, expect, it } from "vitest";
import {
  analyzeSpeech,
  calculateProgressPerSecond,
  calculateReadTestResult,
  classifyPace,
  countWords,
  estimateDurationSeconds,
  estimateLatinSyllables,
  extractReadTestExcerpt,
  formatDuration,
} from "../../src/shared/pace.js";

describe("pace utilities & word-length modeling", () => {
  it("counts Latin words, contractions, and CJK characters accurately", () => {
    expect(countWords("Hello world, don't stop moving!")).toBe(5);
    expect(countWords("大家好欢迎来到今晚的发布会")).toBe(13);
    expect(countWords("Hello 世界 2026")).toBe(4);
    expect(countWords("   ")).toBe(0);
  });

  it("estimates syllables and weights longer polysyllabic words higher than short words", () => {
    expect(estimateLatinSyllables("cat")).toBe(1);
    expect(estimateLatinSyllables("simple")).toBe(2);
    expect(estimateLatinSyllables("teleprompter")).toBeGreaterThanOrEqual(4);

    const shortWords = analyzeSpeech(
      "I am so glad you can be here with us now",
    );
    const longWords = analyzeSpeech(
      "Interdisciplinary telecommunication infrastructure standardization significantly revolutionized multinational collaborative organizations",
    );

    expect(shortWords.rawWords).toBe(11);
    expect(longWords.rawWords).toBe(9);
    // Fewer raw words, yet dramatically heavier spoken weight
    expect(longWords.weightedWords).toBeGreaterThan(
      shortWords.weightedWords * 2,
    );
    expect(shortWords.complexityFactor).toBeLessThan(0.95);
    expect(longWords.complexityFactor).toBeGreaterThan(2.0);
  });

  it("accounts for multi-digit numbers, punctuation pauses, and CJK syllable density", () => {
    const plain = analyzeSpeech("Welcome to the event");
    const withNumberAndPauses = analyzeSpeech(
      "Welcome to 2026, everyone.\n\nLet us begin!",
    );
    expect(withNumberAndPauses.pauseUnits).toBeGreaterThan(0);
    expect(withNumberAndPauses.weightedWords).toBeGreaterThan(
      plain.weightedWords,
    );

    const cjk = analyzeSpeech("大家好欢迎来到今晚的发布会");
    expect(cjk.cjkRatio).toBe(1);
    // 13 CJK syllables ≈ 8.67 standardized broadcast words (~0.67x per char)
    expect(cjk.weightedWords).toBeCloseTo(13 / 1.5, 1);
  });

  it("estimates and formats speech duration cleanly", () => {
    expect(estimateDurationSeconds(150, 150)).toBe(60);
    expect(estimateDurationSeconds(0, 150)).toBe(0);
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(125.4)).toBe("2:05");
  });

  it("calculates progress rate per second with a minimum effective floor", () => {
    const rate = calculateProgressPerSecond(120, 120);
    expect(rate).toBeCloseTo(1 / 60, 5);

    const shortRate = calculateProgressPerSecond(5, 120);
    expect(shortRate).toBeCloseTo(2 / 18, 5);
  });

  it("adjusts read-test WPM for word length so dense and simple passages calibrate consistently", () => {
    const shortSample =
      "We can go now and do it well if we try hard on this day";
    const denseSample =
      "Implementing deterministic synchronization across heterogeneous telecommunication infrastructure requires architectural standardization and multidisciplinary accountability";

    // Reading 15 short words in 6 seconds => 150 raw WPM, but length-adjusted pace is lower
    const shortResult = calculateReadTestResult(
      shortSample,
      6_000,
      shortSample,
    );
    expect(shortResult.rawWpm).toBe(150);
    expect(shortResult.measuredWpm).toBeLessThan(shortResult.rawWpm);

    // Reading 13 dense technical words in 8 seconds => ~98 raw WPM, adjusted UP to reflect long syllables
    const denseResult = calculateReadTestResult(
      denseSample,
      8_000,
      denseSample,
    );
    expect(denseResult.rawWpm).toBeLessThan(105);
    expect(denseResult.measuredWpm).toBeGreaterThan(denseResult.rawWpm + 40);
    expect(denseResult.charsPerSecond).toBeGreaterThan(10);

    // Clamping extremes
    const tooFast = calculateReadTestResult(denseSample, 1_000, denseSample);
    expect(tooFast.recommendedWpm).toBe(320);

    const tooSlow = calculateReadTestResult("hi", 30_000, shortSample);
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
