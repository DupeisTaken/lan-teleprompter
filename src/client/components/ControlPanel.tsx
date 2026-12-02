import { ArrowRight, Timer } from "lucide-react";
import type {
  DisplaySettingsPatch,
  TeleprompterSnapshot,
} from "../../shared/protocol.js";
import { DisplayControls } from "./DisplayControls.js";
import { DraftsPanel } from "./DraftsPanel.js";
import { PlaybackControls } from "./PlaybackControls.js";

export interface ControlPanelProps {
  snapshot: TeleprompterSnapshot;
  progress: number;
  lastTestedWpm: number | null;
  onSetPlayback: (update: {
    isPlaying?: boolean;
    manualMode?: boolean;
    wordsPerMinute?: number;
  }) => void;
  onSeek: (progress: number) => void;
  onNudge: (deltaProgress: number) => void;
  onReset: () => void;
  onUpdateDisplay: (patch: DisplaySettingsPatch) => void;
  onSelectDraft: (draftId: string) => Promise<void>;
  onCreateDraft: (title: string, content: string) => Promise<void>;
  onSaveDraft: (id: string, title: string, content: string) => Promise<void>;
  onSaveCopy: (
    sourceId: string,
    options?: { title?: string; content?: string; selectImmediately?: boolean },
  ) => Promise<void>;
  onDeleteDraft: (id: string) => Promise<void>;
  onPushLiveScript: (draftId: string, title: string, content: string) => void;
  onOpenReadTest: () => void;
}

export function ControlPanel({
  snapshot,
  progress,
  lastTestedWpm,
  onSetPlayback,
  onSeek,
  onNudge,
  onReset,
  onUpdateDisplay,
  onSelectDraft,
  onCreateDraft,
  onSaveDraft,
  onSaveCopy,
  onDeleteDraft,
  onPushLiveScript,
  onOpenReadTest,
}: ControlPanelProps) {
  return (
    <aside
      aria-label="Teleprompter Control Panel"
      className="flex w-full shrink-0 flex-col gap-3.5 overflow-y-auto pr-0.5 lg:w-[440px] xl:w-[470px]"
    >
      {/* 1. Playback Speed & Manual Scrolling */}
      <PlaybackControls
        playback={snapshot.playback}
        liveContent={snapshot.liveContent}
        progress={progress}
        onSetPlayback={onSetPlayback}
        onSeek={onSeek}
        onNudge={onNudge}
        onReset={onReset}
      />

      {/* 2. Dedicated Read Testing Box to Auto-Calculate Speaker Pace */}
      <div className="rounded-xl border border-amber-500/35 bg-gradient-to-br from-amber-500/10 via-zinc-900/90 to-zinc-900/80 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Timer className="h-4 w-4 text-amber-300" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Read Testing — Auto-Calculate Pace
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-zinc-400">
              Time a short aloud excerpt from your speech to measure your
              natural speaking pace and set WPM automatically.
            </p>
            {lastTestedWpm !== null && (
              <p className="text-[11px] font-medium text-amber-200">
                Last calibrated pace: {lastTestedWpm} WPM
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenReadTest}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-amber-400/50 bg-amber-400/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/25"
        >
          Open Read Testing
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 3. Speech Drafts Editor & Copies */}
      <DraftsPanel
        drafts={snapshot.drafts}
        activeDraftId={snapshot.activeDraftId}
        liveTitle={snapshot.liveTitle}
        liveContent={snapshot.liveContent}
        wordsPerMinute={snapshot.playback.wordsPerMinute}
        onSelectDraft={onSelectDraft}
        onCreateDraft={onCreateDraft}
        onSaveDraft={onSaveDraft}
        onSaveCopy={onSaveCopy}
        onDeleteDraft={onDeleteDraft}
        onPushLiveScript={onPushLiveScript}
      />

      {/* 4. Display, Top/Bottom Fade & Mirroring */}
      <DisplayControls
        display={snapshot.display}
        onUpdateDisplay={onUpdateDisplay}
      />
    </aside>
  );
}
