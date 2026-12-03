import {
  Check,
  CopyPlus,
  Download,
  FilePlus2,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  analyzeSpeech,
  countWords,
  estimateDurationSeconds,
  formatDuration,
} from "../../shared/pace.js";
import type {
  Draft,
  FontFamily,
  SpeakerProfile,
  TextDirection,
} from "../../shared/protocol.js";
import { getFontCssFamily } from "../lib/fonts.js";

export interface DraftsPanelProps {
  drafts: Draft[];
  speakers: SpeakerProfile[];
  activeDraftId: string;
  activeSpeakerId: string;
  liveTitle: string;
  liveContent: string;
  wordsPerMinute: number;
  fontFamily: FontFamily;
  textDirection: TextDirection;
  onSelectDraft: (draftId: string) => Promise<void>;
  onCreateDraft: (
    title: string,
    content: string,
    speakerId?: string | null,
  ) => Promise<void>;
  onSaveDraft: (id: string, title: string, content: string) => Promise<void>;
  onSaveCopy: (
    sourceId: string,
    options?: { title?: string; content?: string; selectImmediately?: boolean },
  ) => Promise<void>;
  onDeleteDraft: (id: string) => Promise<void>;
  onAssignDraftSpeaker: (
    draftId: string,
    speakerId: string | null,
  ) => Promise<void>;
  onPushLiveScript: (draftId: string, title: string, content: string) => void;
}

export function DraftsPanel({
  drafts,
  speakers,
  activeDraftId,
  activeSpeakerId,
  liveTitle,
  liveContent,
  wordsPerMinute,
  fontFamily,
  textDirection,
  onSelectDraft,
  onCreateDraft,
  onSaveDraft,
  onSaveCopy,
  onDeleteDraft,
  onAssignDraftSpeaker,
  onPushLiveScript,
}: DraftsPanelProps) {
  const activeDraft = drafts.find((d) => d.id === activeDraftId) ?? drafts[0];
  const activeSpeaker =
    speakers.find((s) => s.id === activeSpeakerId) ?? speakers[0];
  const draftLinkedSpeaker = activeDraft?.speakerId
    ? speakers.find((s) => s.id === activeDraft.speakerId)
    : undefined;
  const hasSpeakerMismatch =
    Boolean(draftLinkedSpeaker) &&
    Boolean(activeSpeaker) &&
    draftLinkedSpeaker!.id !== activeSpeaker!.id;

  const [title, setTitle] = useState(liveTitle);
  const [content, setContent] = useState(liveContent);
  const [liveSync, setLiveSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [copyTitle, setCopyTitle] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyTitleInputRef = useRef<HTMLInputElement | null>(null);
  const lastDraftIdRef = useRef<string>(activeDraftId);
  const syncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const draftSwitched = lastDraftIdRef.current !== activeDraftId;
    if (draftSwitched) {
      lastDraftIdRef.current = activeDraftId;
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      setTitle(liveTitle);
      setContent(liveContent);
      setCopyDialogOpen(false);
      return;
    }

    if (liveSync) {
      setTitle(liveTitle);
      setContent(liveContent);
    }
  }, [activeDraftId, liveTitle, liveContent, liveSync]);

  useEffect(() => {
    if (copyDialogOpen && copyTitleInputRef.current) {
      copyTitleInputRef.current.focus();
      copyTitleInputRef.current.select();
    }
  }, [copyDialogOpen]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const scheduleLivePush = (nextTitle: string, nextContent: string) => {
    if (!liveSync) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      onPushLiveScript(activeDraftId, nextTitle, nextContent);
    }, 120);
  };

  const handleTitleChange = (next: string) => {
    setTitle(next);
    scheduleLivePush(next, content);
  };

  const handleContentChange = (next: string) => {
    setContent(next);
    scheduleLivePush(title, next);
  };

  const hasUnsavedChanges =
    activeDraft !== undefined &&
    (title !== activeDraft.title || content !== activeDraft.content);

  const handleSave = async () => {
    if (!activeDraft || !title.trim()) return;
    setBusy(true);
    try {
      await onSaveDraft(activeDraft.id, title.trim(), content);
      flash("Saved");
    } finally {
      setBusy(false);
    }
  };

  const handleOpenCopy = () => {
    const base = (title.trim() || activeDraft?.title || "Speech").replace(
      /\s+\(Copy(?:\s+\d+)?\)$/i,
      "",
    );
    setCopyTitle(`${base} (Copy)`);
    setCopyDialogOpen(true);
  };

  const handleConfirmCopy = async () => {
    if (!activeDraft) return;
    setBusy(true);
    try {
      await onSaveCopy(activeDraft.id, {
        title: copyTitle.trim() || undefined,
        content,
        selectImmediately: true,
      });
      setCopyDialogOpen(false);
      flash("Copy saved");
    } finally {
      setBusy(false);
    }
  };

  const handleNewDraft = async (titleOverride?: string) => {
    setBusy(true);
    try {
      await onCreateDraft(
        titleOverride ?? `New Speech ${drafts.length + 1}`,
        "Write or paste your speech draft here.\n\nEach paragraph updates live on the teleprompter preview.",
        activeSpeakerId,
      );
      flash("Created");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!activeDraft) return;
    setBusy(true);
    try {
      await onDeleteDraft(activeDraft.id);
      flash("Deleted");
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const baseTitle = file.name.replace(/\.(txt|md|markdown)$/i, "").trim();
    setBusy(true);
    try {
      await onCreateDraft(
        baseTitle || "Imported Speech",
        text,
        activeSpeakerId,
      );
      flash("Imported");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  };

  const handleExportTxt = () => {
    const safeName = (title.trim() || "speech-draft")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeName || "speech-draft"}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const analysis = analyzeSpeech(content);
  const editorEta = estimateDurationSeconds(
    analysis.weightedWords,
    wordsPerMinute,
  );

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      {/* Draft Picker + Actions */}
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Select speech draft"
          value={activeDraftId}
          onChange={(e) => void onSelectDraft(e.target.value)}
          className="min-w-0 flex-1 rounded border border-[#2a2d38] bg-[#0c0d10] px-2.5 py-1.5 text-xs font-medium text-zinc-100 focus:border-zinc-400 focus:outline-none"
        >
          {drafts.map((draft) => {
            const linkedSpeaker = draft.speakerId
              ? speakers.find((s) => s.id === draft.speakerId)
              : undefined;
            return (
              <option key={draft.id} value={draft.id}>
                {draft.title}
                {linkedSpeaker ? ` · ${linkedSpeaker.name}` : ""} (
                {countWords(draft.content)}w)
              </option>
            );
          })}
        </select>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleNewDraft()}
          title="New draft"
          className="rounded border border-[#2a2d38] bg-[#171920] p-1.5 text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          title="Import .txt or .md"
          className="rounded border border-[#2a2d38] bg-[#171920] p-1.5 text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,.markdown,text/plain"
          onChange={(e) => void handleImportFile(e)}
          className="hidden"
        />

        <button
          type="button"
          onClick={handleExportTxt}
          title="Export .txt"
          className="rounded border border-[#2a2d38] bg-[#171920] p-1.5 text-zinc-300 transition hover:border-zinc-500 hover:text-white"
        >
          <Download className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDelete()}
          title="Delete draft"
          className="rounded border border-[#2a2d38] bg-[#171920] p-1.5 text-zinc-400 transition hover:border-red-500/60 hover:text-red-400 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Title & Live Sync */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <label htmlFor="draft-title-input" className="text-zinc-400">
            Title
            {hasUnsavedChanges && (
              <span className="ml-2 text-zinc-300">• Unsaved</span>
            )}
            {feedback && (
              <span className="ml-2 inline-flex items-center gap-0.5 text-emerald-400">
                <Check className="h-3 w-3" />
                {feedback}
              </span>
            )}
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-zinc-400 hover:text-zinc-200">
            <input
              type="checkbox"
              checked={liveSync}
              onChange={(e) => setLiveSync(e.target.checked)}
              className="h-3 w-3 rounded border-zinc-600 bg-zinc-900 accent-zinc-100"
            />
            Live sync
          </label>
        </div>

        <input
          id="draft-title-input"
          type="text"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder="Speech title"
          className="w-full rounded border border-[#2a2d38] bg-[#0c0d10] px-2.5 py-1.5 text-xs font-medium text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-400 focus:outline-none"
        />
      </div>

      {/* Draft Speaker Assignment */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <label
            htmlFor="draft-speaker-select"
            className="shrink-0 text-zinc-400"
          >
            Draft Speaker
          </label>
          <select
            id="draft-speaker-select"
            aria-label="Assign speaker to draft"
            disabled={busy || !activeDraft}
            value={activeDraft?.speakerId ?? ""}
            onChange={(e) => {
              if (!activeDraft) return;
              const nextSpeakerId = e.target.value || null;
              setBusy(true);
              void onAssignDraftSpeaker(activeDraft.id, nextSpeakerId)
                .then(() =>
                  flash(
                    nextSpeakerId ? "Speaker linked" : "Follows active speaker",
                  ),
                )
                .finally(() => setBusy(false));
            }}
            className="min-w-0 flex-1 rounded border border-[#2a2d38] bg-[#0c0d10] px-2 py-1 text-xs text-zinc-200 focus:border-zinc-400 focus:outline-none"
          >
            <option value="">
              {activeSpeaker
                ? `Follow active speaker (${activeSpeaker.name})`
                : "Follow active speaker"}
            </option>
            {speakers.map((speaker) => (
              <option key={speaker.id} value={speaker.id}>
                {speaker.name} ({speaker.wordsPerMinute} WPM)
              </option>
            ))}
          </select>
        </div>

        {hasSpeakerMismatch && activeDraft && activeSpeaker && (
          <div
            data-testid="draft-speaker-mismatch"
            className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-[#2c303b] bg-[#141720] px-2.5 py-1.5 text-[11px] text-zinc-400"
          >
            <span className="truncate">
              No draft for{" "}
              <strong className="font-medium text-zinc-200">
                {activeSpeaker.name}
              </strong>{" "}
              yet
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void onAssignDraftSpeaker(activeDraft.id, activeSpeaker.id)
                    .then(() => flash("Speaker linked"))
                    .finally(() => setBusy(false));
                }}
                className="rounded border border-[#323644] bg-[#1a1e29] px-2 py-0.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-400 hover:text-white disabled:opacity-50"
              >
                Link this draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void handleNewDraft(`${activeSpeaker.name} — Speech`)
                }
                className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
              >
                New draft
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Script Editor */}
      <div className="flex min-h-[180px] flex-1 flex-col gap-1">
        <div className="flex items-center justify-between text-[11px] text-zinc-500">
          <label htmlFor="draft-content-textarea" className="text-zinc-400">
            Script
          </label>
          <span className="font-mono tabular-nums">
            {analysis.rawWords}w · {analysis.complexityFactor.toFixed(2)}× wt ·{" "}
            {formatDuration(editorEta)}
          </span>
        </div>
        <textarea
          id="draft-content-textarea"
          dir={textDirection}
          value={content}
          onChange={(e) => handleContentChange(e.target.value)}
          placeholder="Write or paste your speech..."
          style={{ fontFamily: getFontCssFamily(fontFamily) }}
          className="min-h-[160px] w-full flex-1 resize-none rounded border border-[#2a2d38] bg-[#0c0d10] p-3 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-400 focus:outline-none"
        />
      </div>

      {/* Save Copy Inline Prompt */}
      {copyDialogOpen && (
        <div className="rounded border border-[#2f3340] bg-[#161922] p-2.5">
          <label
            htmlFor="copy-draft-title-input"
            className="block text-[11px] font-medium text-zinc-300"
          >
            Save copy name (original remains unchanged)
          </label>
          <div className="mt-1.5 flex items-center gap-1.5">
            <input
              ref={copyTitleInputRef}
              id="copy-draft-title-input"
              type="text"
              value={copyTitle}
              onChange={(e) => setCopyTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleConfirmCopy();
                } else if (e.key === "Escape") {
                  setCopyDialogOpen(false);
                }
              }}
              placeholder="Copy name"
              className="min-w-0 flex-1 rounded border border-[#2a2d38] bg-[#0c0d10] px-2.5 py-1 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmCopy()}
              className="rounded bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
            >
              Create Copy
            </button>
            <button
              type="button"
              onClick={() => setCopyDialogOpen(false)}
              className="rounded border border-[#2a2d38] px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Save / Save Copy / Push Live */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={busy || !title.trim()}
          onClick={() => void handleSave()}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          Save Draft
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={handleOpenCopy}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded border border-[#2f3340] bg-[#181b22] px-3 py-2 text-xs font-semibold text-zinc-100 transition hover:border-zinc-400 hover:bg-[#20242e] disabled:opacity-50"
        >
          <CopyPlus className="h-3.5 w-3.5" />
          Save Copy
        </button>

        {!liveSync && (
          <button
            type="button"
            onClick={() => {
              onPushLiveScript(activeDraftId, title, content);
              flash("Pushed");
            }}
            className="rounded border border-[#2f3340] bg-[#181b22] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-400 hover:text-white"
          >
            Push
          </button>
        )}
      </div>
    </div>
  );
}
