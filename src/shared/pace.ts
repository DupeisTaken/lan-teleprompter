import { MAX_WPM, MIN_WPM } from "./protocol.js";

const WORD_OR_CJK_REGEX =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

export interface ReadTestMetrics {
  wordsRead: number;
  elapsedSeconds: number;
  measuredWpm: number;
  recommendedWpm: number;
  estimatedScriptSeconds: number;
  paceLabel: "Deliberate" | "Measured" | "Conversational" | "Brisk" | "Rapid";
}

export function tokenizeSpeech(text: string): string[] {
  const matches = text.match(WORD_OR_CJK_REGEX);
  return matches ?? [];
}

export function countWords(text: string): number {
  return tokenizeSpeech(text).length;
}

export function clampWpm(wpm: number): number {
  if (!Number.isFinite(wpm)) return 135;
  return Math.round(Math.min(MAX_WPM, Math.max(MIN_WPM, wpm)));
}

/**
 * Effective word count floors short scripts so progress speed stays predictable
 * even for brief test lines.
 */
export function effectiveWordCount(wordCount: number): number {
  return Math.max(20, wordCount);
}

export function estimateDurationSeconds(
  wordCount: number,
  wordsPerMinute: number,
): number {
  if (wordCount <= 0) return 0;
  const safeWpm = Math.max(MIN_WPM, wordsPerMinute);
  return (wordCount / safeWpm) * 60;
}

export function calculateProgressPerSecond(
  wordCount: number,
  wordsPerMinute: number,
): number {
  const safeWpm = clampWpm(wordsPerMinute);
  const words = effectiveWordCount(wordCount);
  return safeWpm / 60 / words;
}

export function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.round(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function classifyPace(wpm: number): ReadTestMetrics["paceLabel"] {
  if (wpm < 105) return "Deliberate";
  if (wpm < 128) return "Measured";
  if (wpm < 155) return "Conversational";
  if (wpm < 185) return "Brisk";
  return "Rapid";
}

export function calculateReadTestResult(
  wordsRead: number,
  elapsedMs: number,
  activeScriptWordCount: number,
): ReadTestMetrics {
  const safeWords = Math.max(1, wordsRead);
  const safeElapsedSeconds = Math.max(0.5, elapsedMs / 1000);
  const rawWpm = Math.round((safeWords / safeElapsedSeconds) * 60);
  const recommendedWpm = clampWpm(rawWpm);
  return {
    wordsRead: safeWords,
    elapsedSeconds: Number(safeElapsedSeconds.toFixed(1)),
    measuredWpm: rawWpm,
    recommendedWpm,
    estimatedScriptSeconds: estimateDurationSeconds(
      activeScriptWordCount,
      recommendedWpm,
    ),
    paceLabel: classifyPace(rawWpm),
  };
}

/**
 * Extracts a clean excerpt of roughly `targetWords` words from the active script,
 * preferring sentence boundaries when close to the target.
 */
export function extractReadTestExcerpt(text: string, targetWords = 80): string {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return "";

  const total = countWords(cleaned);
  if (total <= targetWords + 15) return cleaned;

  const sentences = cleaned
    .split(/(?<=[.!?。！？])\s+|\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);

  const selected: string[] = [];
  let runningWords = 0;

  for (const sentence of sentences) {
    const sentenceWords = countWords(sentence);
    if (
      selected.length > 0 &&
      runningWords >= targetWords * 0.75 &&
      runningWords + sentenceWords > targetWords * 1.25
    ) {
      break;
    }
    selected.push(sentence);
    runningWords += sentenceWords;
    if (runningWords >= targetWords) break;
  }

  if (selected.length > 0 && runningWords >= Math.min(20, targetWords)) {
    return selected.join(" ");
  }

  // Fallback for texts without sentence punctuation: slice by whitespace tokens
  const rawTokens = cleaned.split(/\s+/);
  return rawTokens.slice(0, targetWords).join(" ");
}
