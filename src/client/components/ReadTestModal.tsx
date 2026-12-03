import { Check, Clock, Play, RotateCcw, Square, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CALIBRATION_PASSAGES } from "../../shared/defaults.js";
import {
  analyzeSpeech,
  calculateReadTestResult,
  clampWpm,
  countWords,
  extractReadTestExcerpt,
  formatDuration,
  type ReadTestMetrics,
} from "../../shared/pace.js";
import type { FontFamily, TextDirection } from "../../shared/protocol.js";
import { getFontCssFamily } from "../lib/fonts.js";

type PassageSource = "draft" | "calibration" | "custom";
type TestPhase = "idle" | "countdown" | "reading" | "result";

interface PassageSegment {
  text: string;
  isWord: boolean;
  /** Inclusive end character index in `passageText` */
  endOffset: number;
  cumulativeWordIndex: number;
}

function buildPassageSegments(text: string): {
  segments: PassageSegment[];
  totalWords: number;
} {
  const parts = text.split(/(\s+)/);
  const segments: PassageSegment[] = [];
  let offset = 0;
  let words = 0;

  for (const part of parts) {
    offset += part.length;
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      segments.push({
        text: part,
        isWord: false,
        endOffset: offset,
        cumulativeWordIndex: words,
      });
      continue;
    }

    const partWords = countWords(part);
    if (partWords > 0) {
      words += partWords;
      segments.push({
        text: part,
        isWord: true,
        endOffset: offset,
        cumulativeWordIndex: words,
      });
    } else {
      segments.push({
        text: part,
        isWord: false,
        endOffset: offset,
        cumulativeWordIndex: words,
      });
    }
  }

  return { segments, totalWords: words };
}

export interface ReadTestModalProps {
  open: boolean;
  activeScriptContent: string;
  activeSpeakerName?: string;
  currentWpm: number;
  fontFamily: FontFamily;
  textDirection: TextDirection;
  onApplyWpm: (wpm: number) => void;
  onClose: () => void;
}

export function ReadTestModal({
  open,
  activeScriptContent,
  activeSpeakerName,
  currentWpm,
  fontFamily,
  textDirection,
  onApplyWpm,
  onClose,
}: ReadTestModalProps) {
  const activeAnalysis = useMemo(
    () => analyzeSpeech(activeScriptContent),
    [activeScriptContent],
  );

  const [source, setSource] = useState<PassageSource>(
    activeAnalysis.rawWords >= 20 ? "draft" : "calibration",
  );
  const [excerptLength, setExcerptLength] = useState<number>(80);
  const [calibrationId, setCalibrationId] = useState<string>(
    CALIBRATION_PASSAGES[0].id,
  );
  const [customText, setCustomText] = useState<string>(
    CALIBRATION_PASSAGES[0].text,
  );
  const [useCountdown, setUseCountdown] = useState<boolean>(false);

  const [phase, setPhase] = useState<TestPhase>("idle");
  const [countdownSec, setCountdownSec] = useState<number>(3);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [cutoffOffset, setCutoffOffset] = useState<number | null>(null);
  const [history, setHistory] = useState<ReadTestMetrics[]>([]);

  const startTimeRef = useRef<number>(0);
  const timerIntervalRef = useRef<number | null>(null);

  const passageText = useMemo(() => {
    if (source === "draft") {
      const excerpt = extractReadTestExcerpt(
        activeScriptContent,
        excerptLength,
      );
      return excerpt || CALIBRATION_PASSAGES[0].text;
    }
    if (source === "calibration") {
      return (
        CALIBRATION_PASSAGES.find((p) => p.id === calibrationId)?.text ??
        CALIBRATION_PASSAGES[0].text
      );
    }
    return customText.trim() || CALIBRATION_PASSAGES[0].text;
  }, [source, activeScriptContent, excerptLength, calibrationId, customText]);

  const { segments, totalWords } = useMemo(
    () => buildPassageSegments(passageText),
    [passageText],
  );

  const passageAnalysis = useMemo(
    () => analyzeSpeech(passageText),
    [passageText],
  );

  useEffect(() => {
    if (!open) {
      if (timerIntervalRef.current !== null) {
        window.clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      setPhase("idle");
      setElapsedMs(0);
      setCutoffOffset(null);
    }
  }, [open]);

  useEffect(() => {
    if (phase !== "countdown") return;
    if (countdownSec <= 0) {
      startTimeRef.current = performance.now();
      setElapsedMs(0);
      setPhase("reading");
      return;
    }
    const id = window.setTimeout(() => {
      setCountdownSec((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(id);
  }, [phase, countdownSec]);

  useEffect(() => {
    if (phase !== "reading") return;
    timerIntervalRef.current = window.setInterval(() => {
      setElapsedMs(Math.max(0, performance.now() - startTimeRef.current));
    }, 50);
    return () => {
      if (timerIntervalRef.current !== null) {
        window.clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    };
  }, [phase]);

  if (!open) return null;

  const beginTest = () => {
    setCutoffOffset(null);
    setElapsedMs(0);
    if (useCountdown) {
      setCountdownSec(3);
      setPhase("countdown");
    } else {
      startTimeRef.current = performance.now();
      setPhase("reading");
    }
  };

  const finishTest = (endOffsetOverride?: number) => {
    const finalElapsed = Math.max(
      500,
      phase === "reading"
        ? performance.now() - startTimeRef.current
        : elapsedMs,
    );
    const effectiveEnd =
      endOffsetOverride ?? cutoffOffset ?? passageText.length;
    setElapsedMs(finalElapsed);
    setCutoffOffset(effectiveEnd);
    setPhase("result");

    const spokenSlice = passageText.slice(0, effectiveEnd);
    const metrics = calculateReadTestResult(
      spokenSlice,
      finalElapsed,
      activeScriptContent,
    );
    setHistory((prev) => [metrics, ...prev].slice(0, 5));
  };

  const handleResetTest = () => {
    setPhase("idle");
    setElapsedMs(0);
    setCutoffOffset(null);
  };

  const spokenSlice =
    cutoffOffset !== null ? passageText.slice(0, cutoffOffset) : passageText;

  const currentResult =
    phase === "result"
      ? calculateReadTestResult(spokenSlice, elapsedMs, activeScriptContent)
      : null;

  const averageWpm =
    history.length >= 2
      ? clampWpm(
          history.reduce((sum, item) => sum + item.recommendedWpm, 0) /
            history.length,
        )
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="read-test-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#2c303b] bg-[#111318] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#22252e] px-5 py-3.5">
          <div>
            <h2
              id="read-test-modal-title"
              className="text-sm font-semibold text-zinc-100"
            >
              Speaker Pace Read Testing
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Weighted by word length, syllable density, numbers, and
              punctuation pauses
              {activeSpeakerName ? ` · Saving to ${activeSpeakerName}` : ""}.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close read testing"
            className="rounded p-1.5 text-zinc-400 transition hover:bg-[#1a1d26] hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Source Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded border border-[#262934] bg-[#0c0d10] p-0.5 text-xs">
              {(
                [
                  { id: "draft", label: "Active Draft" },
                  { id: "calibration", label: "Sample Passages" },
                  { id: "custom", label: "Custom" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  disabled={phase === "reading" || phase === "countdown"}
                  onClick={() => {
                    setSource(tab.id);
                    handleResetTest();
                  }}
                  className={`rounded-sm px-3 py-1 font-medium transition ${
                    source === tab.id
                      ? "bg-zinc-200 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200">
              <input
                type="checkbox"
                checked={useCountdown}
                disabled={phase === "reading" || phase === "countdown"}
                onChange={(e) => setUseCountdown(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-600 bg-zinc-900 accent-zinc-100"
              />
              3s countdown
            </label>
          </div>

          {source === "draft" && (
            <div className="flex items-center justify-between rounded border border-[#22252e] bg-[#0e1014] px-3 py-2 text-xs text-zinc-400">
              <span>Excerpt size</span>
              <div className="flex items-center gap-1">
                {[50, 80, 120].map((len) => (
                  <button
                    key={len}
                    type="button"
                    disabled={phase === "reading"}
                    onClick={() => {
                      setExcerptLength(len);
                      handleResetTest();
                    }}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] transition ${
                      excerptLength === len
                        ? "bg-zinc-200 font-semibold text-zinc-950"
                        : "bg-[#171920] text-zinc-400 hover:text-zinc-100"
                    }`}
                  >
                    ~{len}w
                  </button>
                ))}
              </div>
            </div>
          )}

          {source === "calibration" && (
            <select
              aria-label="Select calibration passage"
              value={calibrationId}
              disabled={phase === "reading"}
              onChange={(e) => {
                setCalibrationId(e.target.value);
                handleResetTest();
              }}
              className="w-full rounded border border-[#2a2d38] bg-[#0c0d10] px-3 py-2 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
            >
              {CALIBRATION_PASSAGES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          )}

          {source === "custom" && (
            <textarea
              rows={3}
              dir={textDirection}
              value={customText}
              disabled={phase === "reading"}
              onChange={(e) => setCustomText(e.target.value)}
              placeholder="Paste a paragraph to read aloud..."
              style={{ fontFamily: getFontCssFamily(fontFamily) }}
              className="w-full rounded border border-[#2a2d38] bg-[#0c0d10] p-2.5 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
            />
          )}

          {/* Passage Readout */}
          <div className="relative rounded border border-[#262934] bg-[#0a0b0e] p-4">
            {phase === "countdown" && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded bg-[#0a0b0e]/95">
                <span className="font-mono text-[11px] tracking-widest text-zinc-400 uppercase">
                  Ready
                </span>
                <span className="mt-1 font-mono text-5xl font-semibold text-zinc-100 tabular-nums">
                  {countdownSec}
                </span>
              </div>
            )}

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2028] pb-2 text-[11px] text-zinc-400">
              <span className="font-mono tabular-nums">
                {totalWords}w · avg {passageAnalysis.avgWordLength} chars ·{" "}
                {passageAnalysis.complexityFactor.toFixed(2)}× weight
                {phase === "result" ? " · click last word read" : ""}
              </span>
              <span
                data-testid="read-test-timer"
                className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-zinc-100 tabular-nums"
              >
                <Clock className="h-3.5 w-3.5 text-zinc-400" />
                {(elapsedMs / 1000).toFixed(1)}s
              </span>
            </div>

            <div
              dir={textDirection}
              style={{ fontFamily: getFontCssFamily(fontFamily) }}
              className="text-[17px] leading-relaxed text-zinc-100"
            >
              {segments.map((seg, idx) => {
                if (!seg.isWord) {
                  return <span key={idx}>{seg.text}</span>;
                }

                const isPastCutoff =
                  cutoffOffset !== null && seg.endOffset > cutoffOffset;
                const isCutoffWord =
                  cutoffOffset !== null && seg.endOffset === cutoffOffset;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={phase !== "result" && phase !== "reading"}
                    onClick={() => {
                      if (phase === "reading") {
                        finishTest(seg.endOffset);
                      } else if (phase === "result") {
                        setCutoffOffset(seg.endOffset);
                      }
                    }}
                    className={`inline rounded-sm px-0.5 text-left transition ${
                      isCutoffWord
                        ? "bg-zinc-100 text-zinc-950"
                        : isPastCutoff
                          ? "text-zinc-600"
                          : phase === "reading" || phase === "result"
                            ? "hover:bg-zinc-800"
                            : ""
                    }`}
                  >
                    {seg.text}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-2">
            {phase === "idle" && (
              <button
                type="button"
                onClick={beginTest}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
              >
                <Play className="h-3.5 w-3.5" />
                Start Reading Aloud
              </button>
            )}

            {phase === "reading" && (
              <button
                type="button"
                onClick={() => finishTest()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500"
              >
                <Square className="h-3.5 w-3.5" />
                Finish Reading &amp; Calculate Pace
              </button>
            )}

            {(phase === "result" || phase === "countdown") && (
              <button
                type="button"
                onClick={beginTest}
                className="inline-flex items-center justify-center gap-1.5 rounded border border-[#2c303b] bg-[#171920] px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </button>
            )}

            {currentResult && (
              <button
                type="button"
                onClick={() => {
                  onApplyWpm(currentResult.recommendedWpm);
                  onClose();
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
              >
                <Check className="h-3.5 w-3.5" />
                Apply {currentResult.recommendedWpm} WPM to Teleprompter
              </button>
            )}
          </div>

          {/* Word-Length-Calibrated Results */}
          {currentResult && (
            <div
              data-testid="read-test-result"
              className="space-y-3 rounded border border-[#2a2d38] bg-[#0e1014] p-4"
            >
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <div className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                    Length-Adjusted Pace
                  </div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-zinc-100 tabular-nums">
                    {currentResult.recommendedWpm}
                    <span className="ml-1 text-xs font-normal text-zinc-400">
                      WPM
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {currentResult.paceLabel} · {currentResult.charsPerSecond}{" "}
                    ch/s
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                    Raw vs Weighted
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold text-zinc-200 tabular-nums">
                    {currentResult.rawWpm} raw WPM
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {currentResult.rawWordsRead}w →{" "}
                    {currentResult.weightedWordsRead} std (
                    {currentResult.sampleComplexity.toFixed(2)}×)
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                    Active Draft ETA
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold text-zinc-200 tabular-nums">
                    {formatDuration(currentResult.estimatedScriptSeconds)}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Current: {currentWpm} WPM · draft{" "}
                    {currentResult.activeScriptComplexity.toFixed(2)}×
                  </div>
                </div>
              </div>

              {Math.abs(currentResult.measuredWpm - currentResult.rawWpm) >=
                5 && (
                <div className="border-t border-[#20232c] pt-2.5 text-[11px] text-zinc-400">
                  Word-length calibration adjusted your raw rate (
                  <span className="font-mono text-zinc-200">
                    {currentResult.rawWpm} WPM
                  </span>
                  , avg{" "}
                  <span className="font-mono text-zinc-200">
                    {currentResult.avgWordLength}
                  </span>{" "}
                  chars/word) to{" "}
                  <span className="font-mono text-zinc-100">
                    {currentResult.recommendedWpm} standardized WPM
                  </span>{" "}
                  so scrolling stays consistent across short and long-word
                  passages.
                </div>
              )}
            </div>
          )}

          {/* Multi-run average */}
          {averageWpm !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#22252e] bg-[#0e1014] px-3.5 py-2 text-xs">
              <span className="text-zinc-400">
                Average ({history.length} runs):{" "}
                <strong className="font-mono text-zinc-100 tabular-nums">
                  {averageWpm} WPM
                </strong>{" "}
                <span className="font-mono text-[11px] text-zinc-500">
                  ({history.map((h) => h.recommendedWpm).join(" · ")})
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onApplyWpm(averageWpm);
                  onClose();
                }}
                className="rounded border border-[#2f3340] bg-[#181b22] px-2.5 py-1 text-xs font-medium text-zinc-100 transition hover:border-zinc-400"
              >
                Apply Average ({averageWpm})
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
