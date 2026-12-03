import { Check, Copy, Pencil, Trash2, User, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatLinesPerScreen } from "../../shared/display.js";
import type { SpeakerProfile } from "../../shared/protocol.js";
import { getFontOption } from "../lib/fonts.js";

type SpeakerDialogMode = "create" | "duplicate" | "rename" | null;

export interface SpeakerBarProps {
  speakers: SpeakerProfile[];
  activeSpeakerId: string;
  onSelectSpeaker: (speakerId: string) => Promise<void>;
  onCreateSpeaker: (input: {
    name: string;
    copyFromSpeakerId?: string;
    selectImmediately?: boolean;
  }) => Promise<void>;
  onUpdateSpeaker: (id: string, patch: { name?: string }) => Promise<void>;
  onDeleteSpeaker: (id: string) => Promise<void>;
}

export function SpeakerBar({
  speakers,
  activeSpeakerId,
  onSelectSpeaker,
  onCreateSpeaker,
  onUpdateSpeaker,
  onDeleteSpeaker,
}: SpeakerBarProps) {
  const activeSpeaker =
    speakers.find((s) => s.id === activeSpeakerId) ?? speakers[0];

  const [dialogMode, setDialogMode] = useState<SpeakerDialogMode>(null);
  const [nameInput, setNameInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (dialogMode && nameInputRef.current) {
      nameInputRef.current.focus();
      nameInputRef.current.select();
    }
  }, [dialogMode]);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const openCreate = () => {
    setNameInput(`Speaker ${speakers.length + 1}`);
    setDialogMode("create");
  };

  const openDuplicate = () => {
    const base = (activeSpeaker?.name ?? "Speaker").replace(
      /\s+\(Copy(?:\s+\d+)?\)$/i,
      "",
    );
    setNameInput(`${base} (Copy)`);
    setDialogMode("duplicate");
  };

  const openRename = () => {
    if (!activeSpeaker) return;
    setNameInput(activeSpeaker.name);
    setDialogMode("rename");
  };

  const handleConfirmDialog = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      if (dialogMode === "create") {
        await onCreateSpeaker({ name: trimmed, selectImmediately: true });
        flash("Added");
      } else if (dialogMode === "duplicate" && activeSpeaker) {
        await onCreateSpeaker({
          name: trimmed,
          copyFromSpeakerId: activeSpeaker.id,
          selectImmediately: true,
        });
        flash("Duplicated");
      } else if (dialogMode === "rename" && activeSpeaker) {
        await onUpdateSpeaker(activeSpeaker.id, { name: trimmed });
        flash("Renamed");
      }
      setDialogMode(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!activeSpeaker) return;
    setBusy(true);
    try {
      await onDeleteSpeaker(activeSpeaker.id);
      setDialogMode(null);
      flash("Deleted");
    } finally {
      setBusy(false);
    }
  };

  const fontLabel = activeSpeaker
    ? getFontOption(activeSpeaker.display.fontFamily).label
    : "";

  return (
    <div className="border-b border-[#22252e] bg-[#0f1116] px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <User className="h-3.5 w-3.5 text-zinc-400" />
          <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
            Speaker
          </span>
          {feedback && (
            <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-400">
              <Check className="h-3 w-3" />
              {feedback}
            </span>
          )}
        </div>
        {activeSpeaker && (
          <span
            data-testid="active-speaker-summary"
            className="truncate font-mono text-[10px] text-zinc-500 tabular-nums"
          >
            {activeSpeaker.wordsPerMinute} WPM · {fontLabel} ·{" "}
            {formatLinesPerScreen(activeSpeaker.display.linesPerScreen)} lines
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <select
          aria-label="Select speaker"
          value={activeSpeakerId}
          disabled={busy}
          onChange={(e) => {
            setDialogMode(null);
            void onSelectSpeaker(e.target.value);
          }}
          className="min-w-0 flex-1 rounded border border-[#2a2d38] bg-[#0c0d10] px-2.5 py-1.5 text-xs font-medium text-zinc-100 focus:border-zinc-400 focus:outline-none"
        >
          {speakers.map((speaker) => (
            <option key={speaker.id} value={speaker.id}>
              {speaker.name} ({speaker.wordsPerMinute} WPM)
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={busy}
          onClick={openCreate}
          title="New speaker"
          aria-label="New speaker"
          className="rounded border border-[#2a2d38] bg-[#171920] p-1.5 text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
        >
          <UserPlus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={busy || !activeSpeaker}
          onClick={openDuplicate}
          title="Duplicate speaker (keep pace, fonts & formatting)"
          aria-label="Duplicate speaker"
          className="rounded border border-[#2a2d38] bg-[#171920] p-1.5 text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={busy || !activeSpeaker}
          onClick={openRename}
          title="Rename speaker"
          aria-label="Rename speaker"
          className="rounded border border-[#2a2d38] bg-[#171920] p-1.5 text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={busy || !activeSpeaker}
          onClick={() => void handleDelete()}
          title="Delete speaker"
          aria-label="Delete speaker"
          className="rounded border border-[#2a2d38] bg-[#171920] p-1.5 text-zinc-400 transition hover:border-red-500/60 hover:text-red-400 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {dialogMode && (
        <div className="mt-2 rounded border border-[#2f3340] bg-[#161922] p-2.5">
          <label
            htmlFor="speaker-name-input"
            className="block text-[11px] font-medium text-zinc-300"
          >
            {dialogMode === "create"
              ? "New speaker name"
              : dialogMode === "duplicate"
                ? "Duplicate speaker (copies pace, fonts & formatting)"
                : "Rename speaker"}
          </label>
          <div className="mt-1.5 flex items-center gap-1.5">
            <input
              ref={nameInputRef}
              id="speaker-name-input"
              type="text"
              maxLength={80}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleConfirmDialog();
                } else if (e.key === "Escape") {
                  setDialogMode(null);
                }
              }}
              placeholder="Speaker name"
              className="min-w-0 flex-1 rounded border border-[#2a2d38] bg-[#0c0d10] px-2.5 py-1 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={busy || !nameInput.trim()}
              onClick={() => void handleConfirmDialog()}
              className="rounded bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
            >
              {dialogMode === "create"
                ? "Add"
                : dialogMode === "duplicate"
                  ? "Duplicate"
                  : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setDialogMode(null)}
              className="rounded border border-[#2a2d38] px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
