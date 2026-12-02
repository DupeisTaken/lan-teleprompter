import { useEffect, useState } from "react";
import { countWords } from "../../shared/pace.js";
import { useRafProgress } from "../hooks/useRafProgress.js";
import {
  useTeleprompterClient,
  type TeleprompterClientApi,
} from "../hooks/useTeleprompterClient.js";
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
  const [lastTestedWpm, setLastTestedWpm] = useState<number | null>(null);

  const wordCount = snapshot ? countWords(snapshot.liveContent) : 0;
  const progress = useRafProgress(
    snapshot?.playback ?? null,
    wordCount,
    clockOffsetMs,
  );

  // Global keyboard shortcuts when focus is outside form inputs
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!snapshot || readTestOpen || lanModalOpen) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (event.code === "Space") {
        event.preventDefault();
        client.setPlayback({ isPlaying: !snapshot.playback.isPlaying });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [client, snapshot, readTestOpen, lanModalOpen]);

  if (!snapshot) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-zinc-950 text-zinc-300">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-sky-400" />
        <p className="text-sm">Connecting to LAN Teleprompter Studio...</p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <TopBar
        status={status}
        latencyMs={latencyMs}
        clientsCount={snapshot.clients.length}
        swapLayout={swapLayout}
        onToggleSwapLayout={() => setSwapLayout((prev) => !prev)}
        onOpenLanConnect={() => setLanModalOpen(true)}
      />

      {errorMessage && (
        <div className="border-b border-red-500/30 bg-red-950/40 px-4 py-2 text-xs text-red-200">
          {errorMessage}
        </div>
      )}

      {/* Two-section Studio Layout: Control Panel (left) + Live Teleprompter Preview (right) */}
      <main
        className={`flex min-h-0 flex-1 flex-col gap-4 p-4 lg:overflow-hidden ${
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
        />
      </main>

      <ReadTestModal
        open={readTestOpen}
        activeScriptContent={snapshot.liveContent}
        currentWpm={snapshot.playback.wordsPerMinute}
        onApplyWpm={(wpm) => {
          setLastTestedWpm(wpm);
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
