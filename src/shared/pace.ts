import { MAX_WPM, MIN_WPM } from "./protocol.js";

const WORD_OR_CJK_REGEX =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

const CJK_CHAR_REGEX = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;
const LATIN_WORD_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ'-]+$/;
const ABJAD_WORD_REGEX = /[\u0590-\u06ff\u0750-\u077f\u08a0-\u08ff]/;
const INDIC_THAI_REGEX = /[\u0900-\u0dff\u0e00-\u0e7f]/;
const NUMERIC_TOKEN_REGEX = /^\d+(?:[.,:/-]\d+)*$/;

const CLAUSE_PAUSE_REGEX = /[,;:—–、，；：]/g;
const SENTENCE_PAUSE_REGEX = /[.!?。！？]+/g;
const PARAGRAPH_BREAK_REGEX = /\n{2,}/g;

/** Standard English/broadcast baseline: ~1.5 spoken syllables or ~5.0 letters per standard word */
const SYLLABLES_PER_STANDARD_WORD = 1.5;

export interface SpeechAnalysis {
  /** Raw token count (whitespace words + individual CJK/Kana/Hangul characters) */
  rawWords: number;
  /**
   * Length-, syllable-, script-, number-, and pause-adjusted equivalent word count.
   * Calibrated so standard English prose (~5 chars/word, ~1.5 syllables/word) scores ~1.0x,
   * short words score <1.0x, long technical/compound words score >1.0x, and CJK characters
   * map accurately to spoken syllable duration.
   */
  weightedWords: number;
  /** Non-whitespace character count */
  nonSpaceChars: number;
  /** Average character length per raw word/token */
  avgWordLength: number;
  /** Ratio of weightedWords / rawWords (1.0 = typical prose) */
  complexityFactor: number;
  /** Equivalent word-weight contributed by punctuation & paragraph pauses */
  pauseUnits: number;
  /** Proportion of CJK/Kana/Hangul tokens (0..1) */
  cjkRatio: number;
}

export interface ReadTestMetrics {
  rawWordsRead: number;
  weightedWordsRead: number;
  elapsedSeconds: number;
  /** Naive raw words/min without word-length adjustment */
  rawWpm: number;
  /** Word-length & pause normalized WPM used to drive the teleprompter */
  measuredWpm: number;
  recommendedWpm: number;
  charsPerSecond: number;
  avgWordLength: number;
  sampleComplexity: number;
  activeScriptComplexity: number;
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

/**
 * Estimates spoken syllable count for a Latin-script word using vowel-group
 * heuristics combined with compound/hyphen decomposition.
 */
export function estimateLatinSyllables(word: string): number {
  const parts = word
    .toLowerCase()
    .split(/['’-]/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return 1;

  let total = 0;
  for (const part of parts) {
    const letters = part.replace(/[^a-zà-öø-ÿ]/g, "");
    if (!letters) continue;
    if (letters.length <= 3) {
      total += 1;
      continue;
    }

    // Strip silent trailing 'e' / 'ed' while preserving consonant+'le' endings (e.g. "simple", "table")
    const normalized = letters
      .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
      .replace(/^y/, "");
    const vowelGroups = normalized.match(/[aeiouyà-öø-ÿ]{1,2}/g);
    const syllables = vowelGroups ? vowelGroups.length : 1;

    total += Math.max(1, syllables);
  }

  return Math.max(1, total);
}

/**
 * Returns the spoken duration weight of a single token relative to 1 standard
 * broadcast word (~5 Latin chars / ~1.5 spoken syllables).
 */
export function estimateTokenWeight(token: string): number {
  if (!token) return 0;

  // Individual CJK ideograph / Kana / Hangul syllable block (~1 syllable)
  if (token.length === 1 && CJK_CHAR_REGEX.test(token)) {
    return 1 / SYLLABLES_PER_STANDARD_WORD; // ~0.667 std words per syllable
  }

  // Numeric tokens take significantly longer to vocalize than 1 short word
  if (NUMERIC_TOKEN_REGEX.test(token)) {
    const digits = token.replace(/\D/g, "").length;
    return Math.min(4.5, 0.75 + digits * 0.45);
  }

  // Latin words: blend syllable estimate (65%) and character-length ratio (35%)
  // so both English polysyllables and long European compound words scale smoothly
  if (LATIN_WORD_REGEX.test(token)) {
    const cleanLen = token.replace(/['’-]/g, "").length;
    const syllables = estimateLatinSyllables(token);
    const syllableWeight = syllables / SYLLABLES_PER_STANDARD_WORD;
    const lengthWeight = 0.42 + cleanLen * 0.115;
    return Math.max(0.55, syllableWeight * 0.65 + lengthWeight * 0.35);
  }

  // Arabic/Hebrew abjads omit short vowels, so fewer written characters carry more syllables
  if (ABJAD_WORD_REGEX.test(token)) {
    return Math.max(0.65, 0.4 + token.length * 0.16);
  }

  // Devanagari/Indic/Thai clusters
  if (INDIC_THAI_REGEX.test(token)) {
    return Math.max(0.65, 0.4 + token.length * 0.14);
  }

  // Cyrillic, Greek, and other alphabetic scripts: character-length scaling
  return Math.max(0.6, 0.42 + token.length * 0.115);
}

export function analyzeSpeech(text: string): SpeechAnalysis {
  const normalized = text.replace(/\r\n/g, "\n");
  const tokens = tokenizeSpeech(normalized);
  const rawWords = tokens.length;

  if (rawWords === 0) {
    return {
      rawWords: 0,
      weightedWords: 0,
      nonSpaceChars: 0,
      avgWordLength: 0,
      complexityFactor: 1,
      pauseUnits: 0,
      cjkRatio: 0,
    };
  }

  let tokenWeightSum = 0;
  let tokenCharSum = 0;
  let cjkCount = 0;

  for (const token of tokens) {
    tokenWeightSum += estimateTokenWeight(token);
    tokenCharSum += token.length;
    if (token.length === 1 && CJK_CHAR_REGEX.test(token)) {
      cjkCount += 1;
    }
  }

  // Subtle spoken pause weights for punctuation & paragraph breaks
  const clausePauses = (normalized.match(CLAUSE_PAUSE_REGEX) ?? []).length;
  const sentencePauses = (normalized.match(SENTENCE_PAUSE_REGEX) ?? []).length;
  const paragraphBreaks = (normalized.match(PARAGRAPH_BREAK_REGEX) ?? [])
    .length;

  const pauseUnits =
    clausePauses * 0.25 + sentencePauses * 0.55 + paragraphBreaks * 0.9;

  const weightedWords = Number((tokenWeightSum + pauseUnits).toFixed(2));
  const nonSpaceChars = normalized.replace(/\s+/g, "").length;
  const avgWordLength = Number((tokenCharSum / rawWords).toFixed(1));
  const complexityFactor = Number((weightedWords / rawWords).toFixed(2));
  const cjkRatio = Number((cjkCount / rawWords).toFixed(2));

  return {
    rawWords,
    weightedWords,
    nonSpaceChars,
    avgWordLength,
    complexityFactor,
    pauseUnits: Number(pauseUnits.toFixed(2)),
    cjkRatio,
  };
}

export function clampWpm(wpm: number): number {
  if (!Number.isFinite(wpm)) return 135;
  return Math.round(Math.min(MAX_WPM, Math.max(MIN_WPM, wpm)));
}

/**
 * Effective spoken unit count floors short scripts so progress speed stays
 * predictable even for brief test lines.
 */
export function effectiveSpokenUnits(weightedWords: number): number {
  return Math.max(18, weightedWords);
}

export function estimateDurationSeconds(
  weightedWords: number,
  wordsPerMinute: number,
): number {
  if (weightedWords <= 0) return 0;
  const safeWpm = Math.max(MIN_WPM, wordsPerMinute);
  return (weightedWords / safeWpm) * 60;
}

export function calculateProgressPerSecond(
  weightedWords: number,
  wordsPerMinute: number,
): number {
  const safeWpm = clampWpm(wordsPerMinute);
  const units = effectiveSpokenUnits(weightedWords);
  return safeWpm / 60 / units;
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

/**
 * Computes word-length-aware speaker pace from the exact text read aloud and elapsed time,
 * then projects estimated duration onto the active script's own weighted spoken units.
 */
export function calculateReadTestResult(
  spokenTextRead: string,
  elapsedMs: number,
  activeScriptText: string,
): ReadTestMetrics {
  const sample = analyzeSpeech(spokenTextRead);
  const active = analyzeSpeech(activeScriptText);

  const safeRawWords = Math.max(1, sample.rawWords);
  const safeWeightedWords = Math.max(0.8, sample.weightedWords);
  const safeElapsedSeconds = Math.max(0.5, elapsedMs / 1000);

  const rawWpm = Math.round((safeRawWords / safeElapsedSeconds) * 60);
  const measuredWpm = Math.round((safeWeightedWords / safeElapsedSeconds) * 60);
  const recommendedWpm = clampWpm(measuredWpm);
  const charsPerSecond = Number(
    (sample.nonSpaceChars / safeElapsedSeconds).toFixed(1),
  );

  const targetUnits =
    active.weightedWords > 0 ? active.weightedWords : safeWeightedWords;

  return {
    rawWordsRead: safeRawWords,
    weightedWordsRead: sample.weightedWords,
    elapsedSeconds: Number(safeElapsedSeconds.toFixed(1)),
    rawWpm,
    measuredWpm,
    recommendedWpm,
    charsPerSecond,
    avgWordLength: sample.avgWordLength,
    sampleComplexity: sample.complexityFactor,
    activeScriptComplexity: active.complexityFactor,
    estimatedScriptSeconds: estimateDurationSeconds(
      targetUnits,
      recommendedWpm,
    ),
    paceLabel: classifyPace(measuredWpm),
  };
}

/**
 * Extracts a clean excerpt of roughly `targetWords` raw words from the active script,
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

  const rawTokens = cleaned.split(/\s+/);
  return rawTokens.slice(0, targetWords).join(" ");
}
