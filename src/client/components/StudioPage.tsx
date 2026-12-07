import { useCallback, useEffect, useRef, useState } from "react";
import { analyzeSpeech } from "../../shared/pace.js";
import { useRafProgress } from "../hooks/useRafProgress.js";
import {
  useTeleprompterClient,
  type TeleprompterClientApi,
} from "../hooks/useTeleprompterClient.js";
import {
  handleTeleprompterEnterKey,
  isEditableEventTarget,
} from "../lib/keyboard.js";
import { ControlPanel } from "./ControlPanel.js";
import { LanConnectModal } from "./LanConnectModal.js";
import { ReadTestModal } from "./ReadTestModal.js";
import { StudioPreviewPane } from "./StudioPreviewPane.js";
import { TopBar } from "./TopBar.js";

export interface StudioWorkspaceProps {
  client: TeleprompterClientApi;
}

export function StudioWorkspace({ client }: StudioWorkspaceProps) {
  const { snapshot, status, latencyMs, clockOffsetMs, errorMessage } = client;
  const [readTestOpen, setReadTestOpen] = useState(false);
  const [lanModalOpen, setLanModalOpen] = useState(false);
  const [swapLayout, setSwapLayout] = useState(false);
  const [lastTestedWpmBySpeaker, setLastTestedWpmBySpeaker] = useState<
    Record<string, number>
  >({});
  const [configError, setConfigError] = useState<string | null>(null);
  const textHeightRef = useRef(900);
  const handleTextHeightChange = useCallback((heightPx: number) => {
    textHeightRef.current = heightPx;
  }, []);

  const weightedWords = snapshot
    ? analyzeSpeech(snapshot.liveContent).weightedWords
    : 0;
  const progress = useRafProgress(
    snapshot?.playback ?? null,
    weightedWords,
    clockOffsetMs,
  );

  // Global keyboard shortcuts when focus is outside form inputs
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!snapshot || readTestOpen || lanModalOpen) return;
      if (event.defaultPrevented || event.isComposing) return;
      if (isEditableEventTarget(event.target)) return;

      if (event.code === "Space") {
        event.preventDefault();
        client.setPlayback({ isPlaying: !snapshot.playback.isPlaying });
        return;
      }

      handleTeleprompterEnterKey(event, {
        display: snapshot.display,
        textHeightPx: textHeightRef.current,
        onNudge: client.nudgeProgress,
      });
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [client, snapshot, readTestOpen, lanModalOpen]);

  if (!snapshot) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#0c0d10] text-zinc-400">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-zinc-200" />
        <p className="font-mono text-xs">Connecting...</p>
      </div>
    );
  }

  const activeSpeaker =
    snapshot.speakers.find((s) => s.id === snapshot.activeSpeakerId) ??
    snapshot.speakers[0];
  const lastTestedWpm = activeSpeaker
    ? (lastTestedWpmBySpeaker[activeSpeaker.id] ?? null)
    : null;
  const bannerError = configError ?? errorMessage;

  return (
    <div className="flex h-full min-h-screen flex-col bg-[#0c0d10] text-zinc-100">
      <TopBar
        status={status}
        latencyMs={latencyMs}
        clientsCount={snapshot.clients.length}
        swapLayout={swapLayout}
        onToggleSwapLayout={() => setSwapLayout((prev) => !prev)}
        onOpenLanConnect={() => setLanModalOpen(true)}
        onExportConfig={client.exportConfig}
        onImportConfig={client.importConfig}
        onConfigError={setConfigError}
      />

      {bannerError && (
        <div className="border-b border-red-900/60 bg-red-950/40 px-4 py-1.5 text-xs text-red-200">
          {bannerError}
        </div>
      )}

      {/* Architectural two-section split: Control Panel (left) + Live Teleprompter Preview (right) */}
      <main
        className={`flex min-h-0 flex-1 flex-col lg:overflow-hidden ${
          swapLayout ? "lg:flex-row-reverse" : "lg:flex-row"
        }`}
      >
        <ControlPanel
          snapshot={snapshot}
          progress={progress}
          lastTestedWpm={lastTestedWpm}
          onSetPlayback={client.setPlayback}
          onSeek={(next) => client.seekProgress(next)}
          onNudge={client.nudgeProgress}
          onReset={client.resetPlayback}
          onUpdateDisplay={client.updateDisplay}
          onSelectDraft={client.selectDraft}
          onCreateDraft={client.createDraft}
          onSaveDraft={client.saveDraft}
          onSaveCopy={client.saveDraftCopy}
          onDeleteDraft={client.deleteDraft}
          onAssignDraftSpeaker={client.assignDraftSpeaker}
          onSelectSpeaker={client.selectSpeaker}
          onCreateSpeaker={client.createSpeaker}
          onUpdateSpeaker={client.updateSpeaker}
          onDeleteSpeaker={client.deleteSpeaker}
          onPushLiveScript={client.pushLiveScript}
          onOpenReadTest={() => setReadTestOpen(true)}
        />

        <StudioPreviewPane
          snapshot={snapshot}
          progress={progress}
          onTogglePlay={() =>
            client.setPlayback({ isPlaying: !snapshot.playback.isPlaying })
          }
          onReset={client.resetPlayback}
          onManualSeek={(next) => client.seekProgress(next)}
          onUpdateDisplay={client.updateDisplay}
          onTextHeightChange={handleTextHeightChange}
        />
      </main>

      <ReadTestModal
        open={readTestOpen}
        activeScriptContent={snapshot.liveContent}
        activeSpeakerName={activeSpeaker?.name}
        currentWpm={snapshot.playback.wordsPerMinute}
        fontFamily={snapshot.display.fontFamily}
        textDirection={snapshot.display.textDirection}
        onApplyWpm={(wpm) => {
          if (activeSpeaker) {
            setLastTestedWpmBySpeaker((prev) => ({
              ...prev,
              [activeSpeaker.id]: wpm,
            }));
          }
          client.setPlayback({ wordsPerMinute: wpm });
        }}
        onClose={() => setReadTestOpen(false)}
      />

      <LanConnectModal
        open={lanModalOpen}
        clients={snapshot.clients}
        onClose={() => setLanModalOpen(false)}
      />
    </div>
  );
}

export function StudioPage() {
  const client = useTeleprompterClient("controller");
  return <StudioWorkspace client={client} />;
}
