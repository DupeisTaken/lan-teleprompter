import { ArrowUpRight, Timer } from "lucide-react";
import { useState } from "react";
import type {
  DisplaySettingsPatch,
  TeleprompterSnapshot,
} from "../../shared/protocol.js";
import { DisplayControls } from "./DisplayControls.js";
import { DraftsPanel } from "./DraftsPanel.js";
import { PlaybackControls } from "./PlaybackControls.js";
import { SpeakerBar } from "./SpeakerBar.js";

type PanelTab = "script" | "display";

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
  onSelectSpeaker: (speakerId: string) => Promise<void>;
  onCreateSpeaker: (input: {
    name: string;
    copyFromSpeakerId?: string;
    selectImmediately?: boolean;
  }) => Promise<void>;
  onUpdateSpeaker: (id: string, patch: { name?: string }) => Promise<void>;
  onDeleteSpeaker: (id: string) => Promise<void>;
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
  onAssignDraftSpeaker,
  onSelectSpeaker,
  onCreateSpeaker,
  onUpdateSpeaker,
  onDeleteSpeaker,
  onPushLiveScript,
  onOpenReadTest,
}: ControlPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>("script");
  const activeSpeaker =
    snapshot.speakers.find((s) => s.id === snapshot.activeSpeakerId) ??
    snapshot.speakers[0];

  return (
    <aside
      aria-label="Teleprompter Control Panel"
      className="flex w-full shrink-0 flex-col border-b border-[#22252e] bg-[#111318] lg:h-full lg:w-[420px] lg:border-r lg:border-b-0 xl:w-[450px]"
    >
      {/* Active Speaker Profile Selector */}
      <SpeakerBar
        speakers={snapshot.speakers}
        activeSpeakerId={snapshot.activeSpeakerId}
        onSelectSpeaker={onSelectSpeaker}
        onCreateSpeaker={onCreateSpeaker}
        onUpdateSpeaker={onUpdateSpeaker}
        onDeleteSpeaker={onDeleteSpeaker}
      />

      {/* Pinned Transport & Pace Controls */}
      <PlaybackControls
        playback={snapshot.playback}
        liveContent={snapshot.liveContent}
        progress={progress}
        onSetPlayback={onSetPlayback}
        onSeek={onSeek}
        onNudge={onNudge}
        onReset={onReset}
      />

      {/* Direct Read Testing Strip */}
      <div className="flex items-center justify-between gap-3 border-b border-[#22252e] bg-[#0f1116] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Timer className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <div className="truncate text-xs">
            <span className="font-medium text-zinc-200">Pace Test</span>
            {lastTestedWpm !== null ? (
              <span className="ml-2 font-mono text-[11px] text-zinc-400 tabular-nums">
                Last: {lastTestedWpm} WPM
              </span>
            ) : (
              <span className="ml-2 text-[11px] text-zinc-500">
                Word-length calibrated
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenReadTest}
          className="inline-flex shrink-0 items-center gap-1 rounded border border-[#2f3340] bg-[#181b22] px-2.5 py-1 text-xs font-medium text-zinc-100 transition hover:border-zinc-400 hover:bg-[#20242e]"
        >
          Open Read Testing
          <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
        </button>
      </div>

      {/* Segmented Switcher: Script vs Display */}
      <div
        role="tablist"
        aria-label="Control sections"
        className="grid grid-cols-2 border-b border-[#22252e] bg-[#0e1014]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "script"}
          onClick={() => setActiveTab("script")}
          className={`border-b-2 py-2.5 text-xs font-semibold tracking-wide transition ${
            activeTab === "script"
              ? "border-zinc-100 text-zinc-100"
              : "border-transparent text-zinc-500 hover:text-zinc-300"
          }`}
        >
          Script &amp; Drafts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "display"}
          onClick={() => setActiveTab("display")}
          className={`border-b-2 py-2.5 text-xs font-semibold tracking-wide transition ${
            activeTab === "display"
              ? "border-zinc-100 text-zinc-100"
              : "border-transparent text-zinc-500 hover:text-zinc-300"
          }`}
        >
          Display &amp; Fonts
        </button>
      </div>

      {/* Active Tab Content */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {activeTab === "script" ? (
          <DraftsPanel
            drafts={snapshot.drafts}
            speakers={snapshot.speakers}
            activeDraftId={snapshot.activeDraftId}
            activeSpeakerId={snapshot.activeSpeakerId}
            liveTitle={snapshot.liveTitle}
            liveContent={snapshot.liveContent}
            wordsPerMinute={snapshot.playback.wordsPerMinute}
            fontFamily={snapshot.display.fontFamily}
            textDirection={snapshot.display.textDirection}
            onSelectDraft={onSelectDraft}
            onCreateDraft={onCreateDraft}
            onSaveDraft={onSaveDraft}
            onSaveCopy={onSaveCopy}
            onDeleteDraft={onDeleteDraft}
            onAssignDraftSpeaker={onAssignDraftSpeaker}
            onPushLiveScript={onPushLiveScript}
          />
        ) : (
          <DisplayControls
            display={snapshot.display}
            activeSpeakerName={activeSpeaker?.name}
            onUpdateDisplay={onUpdateDisplay}
          />
        )}
      </div>
    </aside>
  );
}
