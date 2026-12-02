import {
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Timer,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CALIBRATION_PASSAGES } from "../../shared/defaults.js";
import {
  calculateReadTestResult,
  clampWpm,
  countWords,
  extractReadTestExcerpt,
  formatDuration,
  tokenizeSpeech,
  type ReadTestMetrics,
} from "../../shared/pace.js";

type PassageSource = "draft" | "calibration" | "custom";
type TestPhase = "idle" | "countdown" | "reading" | "result";

export interface ReadTestModalProps {
  open: boolean;
  activeScriptContent: string;
  currentWpm: number;
  onApplyWpm: (wpm: number) => void;
  onClose: () => void;
}

export function ReadTestModal({
  open,
  activeScriptContent,
  currentWpm,
  onApplyWpm,
  onClose,
}: ReadTestModalProps) {
  const activeWordCount = useMemo(
    () => countWords(activeScriptContent),
    [activeScriptContent],
  );

  const [source, setSource] = useState<PassageSource>(
    activeWordCount >= 20 ? "draft" : "calibration",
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
  const [markedWordCount, setMarkedWordCount] = useState<number | null>(null);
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

  const tokens = useMemo(() => tokenizeSpeech(passageText), [passageText]);
  const totalPassageWords = tokens.length;

  useEffect(() => {
    if (!open) {
      if (timerIntervalRef.current !== null) {
        window.clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      setPhase("idle");
      setElapsedMs(0);
      setMarkedWordCount(null);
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
    setMarkedWordCount(null);
    setElapsedMs(0);
    if (useCountdown) {
      setCountdownSec(3);
      setPhase("countdown");
    } else {
      startTimeRef.current = performance.now();
      setPhase("reading");
    }
  };

  const finishTest = (wordsOverride?: number) => {
    const finalElapsed = Math.max(
      500,
      phase === "reading"
        ? performance.now() - startTimeRef.current
        : elapsedMs,
    );
    const wordsRead = wordsOverride ?? markedWordCount ?? totalPassageWords;
    setElapsedMs(finalElapsed);
    setMarkedWordCount(wordsRead);
    setPhase("result");

    const metrics = calculateReadTestResult(
      wordsRead,
      finalElapsed,
      Math.max(activeWordCount, totalPassageWords),
    );
    setHistory((prev) => [metrics, ...prev].slice(0, 5));
  };

  const handleResetTest = () => {
    setPhase("idle");
    setElapsedMs(0);
    setMarkedWordCount(null);
  };

  const effectiveWordsRead = markedWordCount ?? totalPassageWords;
  const currentResult =
    phase === "result"
      ? calculateReadTestResult(
          effectiveWordsRead,
          elapsedMs,
          Math.max(activeWordCount, totalPassageWords),
        )
      : null;

  const averageWpm =
    history.length >= 2
      ? clampWpm(
          history.reduce((sum, item) => sum + item.recommendedWpm, 0) /
            history.length,
        )
      : null;

  // Render clickable words while preserving visual spacing
  const clickableSegments = passageText.split(/(\s+)/);
  let wordCounter = 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="read-test-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35">
              <Timer className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="read-test-modal-title"
                className="text-base font-semibold text-zinc-100"
              >
                Speaker Pace Read Testing
              </h2>
              <p className="text-xs text-zinc-400">
                Read the passage aloud at your natural speaking pace to
                auto-calculate WPM.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close read testing"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Source Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-1 text-xs">
              <button
                type="button"
                disabled={phase === "reading" || phase === "countdown"}
                onClick={() => {
                  setSource("draft");
                  handleResetTest();
                }}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  source === "draft"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Current Draft Excerpt
              </button>
              <button
                type="button"
                disabled={phase === "reading" || phase === "countdown"}
                onClick={() => {
                  setSource("calibration");
                  handleResetTest();
                }}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  source === "calibration"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Sample Passages
              </button>
              <button
                type="button"
                disabled={phase === "reading" || phase === "countdown"}
                onClick={() => {
                  setSource("custom");
                  handleResetTest();
                }}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  source === "custom"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Custom Text
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={useCountdown}
                disabled={phase === "reading" || phase === "countdown"}
                onChange={(e) => setUseCountdown(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 accent-amber-400"
              />
              3-2-1 Countdown
            </label>
          </div>

          {/* Source-specific options */}
          {source === "draft" && (
            <div className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-900/50 px-3 py-2 text-xs text-zinc-400">
              <span>Excerpt length from your active speech:</span>
              <div className="flex items-center gap-1.5">
                {[50, 80, 120].map((len) => (
                  <button
                    key={len}
                    type="button"
                    disabled={phase === "reading"}
                    onClick={() => {
                      setExcerptLength(len);
                      handleResetTest();
                    }}
                    className={`rounded px-2 py-0.5 font-medium transition ${
                      excerptLength === len
                        ? "bg-amber-500/20 text-amber-200"
                        : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"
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
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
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
              value={customText}
              disabled={phase === "reading"}
              onChange={(e) => setCustomText(e.target.value)}
              placeholder="Paste a paragraph to read aloud..."
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2.5 text-xs text-zinc-100 focus:border-amber-400 focus:outline-none"
            />
          )}

          {/* Live Passage Box */}
          <div className="relative rounded-xl border border-zinc-800 bg-zinc-900/90 p-5">
            {phase === "countdown" && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-xl bg-zinc-950/90">
                <span className="text-xs font-medium tracking-widest text-amber-300 uppercase">
                  Get Ready to Read Aloud
                </span>
                <span className="mt-2 text-6xl font-bold text-white tabular-nums">
                  {countdownSec}
                </span>
              </div>
            )}

            <div className="mb-3 flex items-center justify-between text-xs text-zinc-400">
              <span>
                {totalPassageWords} words total
                {phase === "result"
                  ? " · Click any word if you stopped before the end"
                  : ""}
              </span>
              <span
                data-testid="read-test-timer"
                className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-amber-300 tabular-nums"
              >
                <Clock className="h-3.5 w-3.5" />
                {(elapsedMs / 1000).toFixed(1)}s
              </span>
            </div>

            <div className="text-lg leading-relaxed text-zinc-100">
              {clickableSegments.map((segment, idx) => {
                if (/^\s+$/.test(segment)) {
                  return <span key={idx}>{segment}</span>;
                }
                const segmentWordCount = countWords(segment);
                if (segmentWordCount === 0) {
                  return <span key={idx}>{segment}</span>;
                }
                wordCounter += segmentWordCount;
                const cumulativeCount = wordCounter;
                const isPastCutoff =
                  markedWordCount !== null && cumulativeCount > markedWordCount;
                const isCutoffWord =
                  markedWordCount !== null &&
                  cumulativeCount === markedWordCount;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={phase !== "result" && phase !== "reading"}
                    onClick={() => {
                      if (phase === "reading") {
                        finishTest(cumulativeCount);
                      } else if (phase === "result") {
                        setMarkedWordCount(cumulativeCount);
                      }
                    }}
                    className={`inline rounded px-0.5 text-left transition ${
                      isCutoffWord
                        ? "bg-amber-400/25 text-amber-200 ring-1 ring-amber-400/60"
                        : isPastCutoff
                          ? "text-zinc-500"
                          : phase === "reading" || phase === "result"
                            ? "hover:bg-zinc-800"
                            : ""
                    }`}
                  >
                    {segment}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Action Bar */}
          <div className="flex flex-wrap items-center gap-2.5">
            {phase === "idle" && (
              <button
                type="button"
                onClick={beginTest}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300"
              >
                <Play className="h-4 w-4" />
                Start Reading Aloud
              </button>
            )}

            {phase === "reading" && (
              <button
                type="button"
                onClick={() => finishTest()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300"
              >
                <Square className="h-4 w-4" />
                Finish Reading &amp; Calculate Pace
              </button>
            )}

            {(phase === "result" || phase === "countdown") && (
              <button
                type="button"
                onClick={beginTest}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-100 transition hover:bg-zinc-700"
              >
                <RotateCcw className="h-4 w-4" />
                Test Again
              </button>
            )}

            {currentResult && (
              <button
                type="button"
                onClick={() => {
                  onApplyWpm(currentResult.recommendedWpm);
                  onClose();
                }}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-sky-400"
              >
                <CheckCircle2 className="h-4 w-4" />
                Apply {currentResult.recommendedWpm} WPM to Teleprompter
              </button>
            )}
          </div>

          {/* Calculated Metrics Card */}
          {currentResult && (
            <div
              data-testid="read-test-result"
              className="grid grid-cols-3 gap-3 rounded-xl border border-sky-500/30 bg-sky-950/20 p-4"
            >
              <div>
                <div className="text-[11px] font-medium text-zinc-400 uppercase">
                  Calculated Pace
                </div>
                <div className="mt-1 text-2xl font-bold text-sky-300 tabular-nums">
                  {currentResult.recommendedWpm}{" "}
                  <span className="text-xs font-medium text-sky-200/80">
                    WPM
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  {currentResult.paceLabel} pace
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-zinc-400 uppercase">
                  Sample Read
                </div>
                <div className="mt-1 text-lg font-semibold text-zinc-100 tabular-nums">
                  {currentResult.wordsRead}w in {currentResult.elapsedSeconds}s
                </div>
                <div className="text-[11px] text-zinc-400">
                  Current setting: {currentWpm} WPM
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-zinc-400 uppercase">
                  Est. Speech Length
                </div>
                <div className="mt-1 text-lg font-semibold text-zinc-100 tabular-nums">
                  {formatDuration(currentResult.estimatedScriptSeconds)}
                </div>
                <div className="text-[11px] text-zinc-400">
                  For active draft ({activeWordCount}w)
                </div>
              </div>
            </div>
          )}

          {/* Multi-run average */}
          {averageWpm !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-zinc-300">
                <Sparkles className="h-4 w-4 text-amber-300" />
                <span>
                  Average across {history.length} runs:{" "}
                  <strong className="text-amber-200">{averageWpm} WPM</strong> (
                  {history.map((h) => `${h.recommendedWpm}`).join(" · ")})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onApplyWpm(averageWpm);
                  onClose();
                }}
                className="rounded-md bg-amber-400/20 px-2.5 py-1 font-semibold text-amber-200 ring-1 ring-amber-400/40 transition hover:bg-amber-400/30"
              >
                Apply Average ({averageWpm} WPM)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
