import {
  Check,
  CopyPlus,
  Download,
  FilePlus2,
  FileText,
  Radio,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  countWords,
  estimateDurationSeconds,
  formatDuration,
} from "../../shared/pace.js";
import type { Draft } from "../../shared/protocol.js";

export interface DraftsPanelProps {
  drafts: Draft[];
  activeDraftId: string;
  liveTitle: string;
  liveContent: string;
  wordsPerMinute: number;
  onSelectDraft: (draftId: string) => Promise<void>;
  onCreateDraft: (title: string, content: string) => Promise<void>;
  onSaveDraft: (id: string, title: string, content: string) => Promise<void>;
  onSaveCopy: (
    sourceId: string,
    options?: { title?: string; content?: string; selectImmediately?: boolean },
  ) => Promise<void>;
  onDeleteDraft: (id: string) => Promise<void>;
  onPushLiveScript: (draftId: string, title: string, content: string) => void;
}

export function DraftsPanel({
  drafts,
  activeDraftId,
  liveTitle,
  liveContent,
  wordsPerMinute,
  onSelectDraft,
  onCreateDraft,
  onSaveDraft,
  onSaveCopy,
  onDeleteDraft,
  onPushLiveScript,
}: DraftsPanelProps) {
  const activeDraft = drafts.find((d) => d.id === activeDraftId) ?? drafts[0];

  const [title, setTitle] = useState(liveTitle);
  const [content, setContent] = useState(liveContent);
  const [liveSync, setLiveSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [copyDialogOpen, setCopyDialogOpen] = useState(false);
  const [copyTitle, setCopyTitle] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastDraftIdRef = useRef<string>(activeDraftId);
  const syncTimerRef = useRef<number | null>(null);

  // Synchronize editor when active draft switches or remote peer updates live text
  useEffect(() => {
    const draftSwitched = lastDraftIdRef.current !== activeDraftId;
    if (draftSwitched) {
      lastDraftIdRef.current = activeDraftId;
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
      flash("Draft saved");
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
      flash("Saved new copy");
    } finally {
      setBusy(false);
    }
  };

  const handleNewDraft = async () => {
    setBusy(true);
    try {
      await onCreateDraft(
        `New Speech ${drafts.length + 1}`,
        "Start writing or paste your speech draft here.\n\nEach paragraph will appear on the live teleprompter preview to the right.",
      );
      flash("Created new draft");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!activeDraft) return;
    setBusy(true);
    try {
      await onDeleteDraft(activeDraft.id);
      flash("Draft deleted");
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
      await onCreateDraft(baseTitle || "Imported Speech", text);
      flash(`Imported "${file.name}"`);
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

  const editorWordCount = countWords(content);
  const editorEta = estimateDurationSeconds(editorWordCount, wordsPerMinute);

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/75 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-zinc-100">Speech Drafts</h2>
          {hasUnsavedChanges && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
              Unsaved
            </span>
          )}
          {feedback && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              <Check className="h-3 w-3" />
              {feedback}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setLiveSync((prev) => !prev)}
          aria-pressed={liveSync}
          title="When enabled, edits stream live to all connected LAN displays as you type"
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${
            liveSync
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : "border-zinc-700 bg-zinc-800 text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Radio className="h-3 w-3" />
          {liveSync ? "Live Sync" : "Edit Offline"}
        </button>
      </div>

      {/* Draft Selector Row */}
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Select speech draft"
          value={activeDraftId}
          onChange={(e) => void onSelectDraft(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs font-medium text-zinc-100 focus:border-sky-500 focus:outline-none"
        >
          {drafts.map((draft) => (
            <option key={draft.id} value={draft.id}>
              {draft.title} ({countWords(draft.content)}w)
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleNewDraft()}
          title="New blank draft"
          className="rounded-lg border border-zinc-700 bg-zinc-800 p-2 text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          title="Import .txt or .md script"
          className="rounded-lg border border-zinc-700 bg-zinc-800 p-2 text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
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
          title="Export current script as .txt"
          className="rounded-lg border border-zinc-700 bg-zinc-800 p-2 text-zinc-200 transition hover:bg-zinc-700"
        >
          <Download className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDelete()}
          title="Delete current draft"
          className="rounded-lg border border-zinc-700 bg-zinc-800 p-2 text-zinc-400 transition hover:border-red-500/50 hover:bg-red-500/15 hover:text-red-300 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Title Input */}
      <div className="mt-3 space-y-1">
        <label
          htmlFor="draft-title-input"
          className="text-[11px] text-zinc-400"
        >
          Draft Title
        </label>
        <input
          id="draft-title-input"
          type="text"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder="Speech title..."
          className="w-full rounded-lg border border-zinc-700/90 bg-zinc-950 px-3 py-1.5 text-sm font-medium text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
        />
      </div>

      {/* Script Editor Textarea */}
      <div className="mt-2.5 space-y-1">
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <label htmlFor="draft-content-textarea">Script Text</label>
          <span className="tabular-nums">
            {editorWordCount} words · ~{formatDuration(editorEta)} at{" "}
            {wordsPerMinute} WPM
          </span>
        </div>
        <textarea
          id="draft-content-textarea"
          rows={9}
          value={content}
          onChange={(e) => handleContentChange(e.target.value)}
          placeholder="Write or paste your speech here..."
          className="w-full resize-y rounded-lg border border-zinc-700/90 bg-zinc-950 p-3 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
        />
      </div>

      {/* Save / Save Copy / Push Live Actions */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !title.trim()}
          onClick={() => void handleSave()}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          Save Draft
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={handleOpenCopy}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
        >
          <CopyPlus className="h-3.5 w-3.5" />
          Save Copy
        </button>

        {!liveSync && (
          <button
            type="button"
            onClick={() => {
              onPushLiveScript(activeDraftId, title, content);
              flash("Pushed live");
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
          >
            Push Live
          </button>
        )}
      </div>

      {/* Inline Save Copy Name Box */}
      {copyDialogOpen && (
        <div className="mt-3 rounded-lg border border-sky-500/35 bg-sky-950/25 p-3">
          <label
            htmlFor="copy-draft-title-input"
            className="block text-[11px] font-medium text-sky-200"
          >
            Save a copy with current edits (keeps original intact)
          </label>
          <div className="mt-2 flex items-center gap-2">
            <input
              id="copy-draft-title-input"
              type="text"
              value={copyTitle}
              onChange={(e) => setCopyTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleConfirmCopy();
                }
              }}
              placeholder="Copy name..."
              className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmCopy()}
              className="rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              Create Copy
            </button>
            <button
              type="button"
              onClick={() => setCopyDialogOpen(false)}
              className="rounded-md border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
