// @vitest-environment jsdom
import { act, fireEvent, render, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DisplayWorkspace } from "../../src/client/components/DisplayPage.js";
import { StudioWorkspace } from "../../src/client/components/StudioPage.js";
import {
  useTeleprompterClient,
  type TeleprompterClientApi,
} from "../../src/client/hooks/useTeleprompterClient.js";
import {
  createDefaultPlaybackState,
  createStarterDrafts,
  createStarterSpeakers,
  DEFAULT_DISPLAY_SETTINGS,
} from "../../src/shared/defaults.js";
import {
  REFERENCE_STAGE_HEIGHT,
  computeScrollStepProgress,
} from "../../src/shared/display.js";
import {
  CONFIG_EXPORT_FORMAT,
  CONFIG_SCHEMA_VERSION,
  type DisplaySettings,
  type StudioConfigExport,
  type TeleprompterSnapshot,
} from "../../src/shared/protocol.js";

function createSnapshot(
  displayOverrides: Partial<DisplaySettings> = {},
  playbackOverrides: Partial<TeleprompterSnapshot["playback"]> = {},
): TeleprompterSnapshot {
  const nowIso = "2026-12-04T00:00:00.000Z";
  const drafts = createStarterDrafts(nowIso);
  const display: DisplaySettings = {
    ...DEFAULT_DISPLAY_SETTINGS,
    ...displayOverrides,
  };
  const speakers = createStarterSpeakers(nowIso).map((speaker, idx) =>
    idx === 0 ? { ...speaker, display } : speaker,
  );

  return {
    activeDraftId: drafts[0]!.id,
    activeSpeakerId: speakers[0]!.id,
    liveTitle: drafts[0]!.title,
    liveContent: drafts[0]!.content,
    drafts,
    speakers,
    playback: {
      ...createDefaultPlaybackState(1_700_000_000_000),
      ...playbackOverrides,
    },
    display,
    clients: [
      {
        id: "c1",
        role: "controller",
        name: "Studio Controller",
        connectedAt: nowIso,
      },
      {
        id: "d1",
        role: "display",
        name: "Stage Display",
        connectedAt: nowIso,
      },
    ],
    serverTimeMs: 1_700_000_000_000,
  };
}

function createMockClient(
  snapshot: TeleprompterSnapshot,
): TeleprompterClientApi {
  const sampleExport: StudioConfigExport = {
    format: CONFIG_EXPORT_FORMAT,
    version: CONFIG_SCHEMA_VERSION,
    exportedAt: "2026-12-04T00:00:00.000Z",
    activeSpeakerId: snapshot.activeSpeakerId,
    activeDraftId: snapshot.activeDraftId,
    speakers: snapshot.speakers,
    drafts: snapshot.drafts,
  };

  return {
    snapshot,
    status: "connected",
    latencyMs: 4,
    clockOffsetMs: 0,
    errorMessage: null,
    setPlayback: vi.fn(),
    seekProgress: vi.fn(),
    nudgeProgress: vi.fn(),
    resetPlayback: vi.fn(),
    updateDisplay: vi.fn(),
    pushLiveScript: vi.fn(),
    selectDraft: vi.fn(async () => undefined),
    createDraft: vi.fn(async () => undefined),
    saveDraft: vi.fn(async () => undefined),
    saveDraftCopy: vi.fn(async () => undefined),
    deleteDraft: vi.fn(async () => undefined),
    assignDraftSpeaker: vi.fn(async () => undefined),
    selectSpeaker: vi.fn(async () => undefined),
    createSpeaker: vi.fn(async () => undefined),
    updateSpeaker: vi.fn(async () => undefined),
    deleteSpeaker: vi.fn(async () => undefined),
    exportConfig: vi.fn(async () => sampleExport),
    importConfig: vi.fn(async () => undefined),
  };
}

function readStageSignature(container: HTMLElement, screenTestId: string) {
  const screenEl = within(container).getByTestId(screenTestId);
  const canvasEl = within(screenEl).getByTestId("teleprompter-canvas");
  const fadeLayer = within(screenEl).getByTestId("teleprompter-fade-layer");
  const textCol = within(screenEl).getByTestId("teleprompter-text-column");
  const scrollWrapper = textCol.parentElement!;
  const anchorsEl = within(screenEl).queryByTestId("teleprompter-side-anchors");
  const anchorSvg = anchorsEl?.querySelector("svg");

  return {
    aspectRatio: screenEl.getAttribute("data-aspect-ratio"),
    virtualWidth: screenEl.getAttribute("data-virtual-width"),
    virtualHeight: screenEl.getAttribute("data-virtual-height"),
    fadeDepthAttr: canvasEl.getAttribute("data-fade-depth"),
    fontFamilyAttr: canvasEl.getAttribute("data-font-family"),
    linesPerScreenAttr: canvasEl.getAttribute("data-lines-per-screen"),
    canvasClassName: canvasEl.className,
    fadeMaskImage: fadeLayer.style.maskImage,
    mirrorTransform: fadeLayer.style.transform,
    scrollTransform: scrollWrapper.style.transform,
    paddingTop: scrollWrapper.style.paddingTop,
    paddingBottom: scrollWrapper.style.paddingBottom,
    paddingLeft: scrollWrapper.style.paddingLeft,
    paddingRight: scrollWrapper.style.paddingRight,
    textDir: textCol.getAttribute("dir"),
    textFontFamily: textCol.style.fontFamily,
    textFontSize: textCol.style.fontSize,
    textLineHeight: textCol.style.lineHeight,
    textLetterSpacing: textCol.style.letterSpacing,
    anchorsTop: anchorsEl?.style.top ?? null,
    anchorsPaddingLeft: anchorsEl?.style.paddingLeft ?? null,
    anchorSvgWidth: anchorSvg?.getAttribute("width") ?? null,
    anchorSvgHeight: anchorSvg?.getAttribute("height") ?? null,
  };
}

describe("Preview and Display parity", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders identical stage geometry, typography, anchors, mirroring, fade, and scroll offset on Studio Preview and Display", () => {
    const scenarios: Array<{
      label: string;
      display: Partial<DisplaySettings>;
      playback?: Partial<TeleprompterSnapshot["playback"]>;
    }> = [
      {
        label: "16:9 default",
        display: { aspectRatio: "16:9", linesPerScreen: 6 },
        playback: { anchorProgress: 0 },
      },
      {
        label:
          "9:16 portrait with RTL, mirror, amber theme, and mid-scroll progress",
        display: {
          aspectRatio: "9:16",
          linesPerScreen: 6.5,
          lineHeight: 1.45,
          horizontalPaddingPct: 12,
          fadeDepthPct: 26,
          readingGuideOffsetPct: 38,
          showReadingGuide: true,
          fontFamily: "hyperlegible",
          textDirection: "rtl",
          mirrorHorizontal: true,
          mirrorVertical: true,
          theme: "amber-contrast",
        },
        playback: { anchorProgress: 0.42, manualMode: true },
      },
      {
        label: "custom 21:10 ultrawide with light theme and hidden anchors",
        display: {
          aspectRatio: "custom",
          customAspectWidth: 21,
          customAspectHeight: 10,
          linesPerScreen: 5.5,
          lineHeight: 1.6,
          horizontalPaddingPct: 18,
          fadeDepthPct: 0,
          showReadingGuide: false,
          fontFamily: "editorial-serif",
          theme: "paper-light",
        },
        playback: { anchorProgress: 0.75 },
      },
    ];

    for (const scenario of scenarios) {
      const snapshot = createSnapshot(scenario.display, scenario.playback);
      const client = createMockClient(snapshot);

      const studioView = render(<StudioWorkspace client={client} />);
      const displayView = render(<DisplayWorkspace client={client} />);

      const previewSig = readStageSignature(
        studioView.container,
        "studio-preview-screen",
      );
      const displaySig = readStageSignature(
        displayView.container,
        "display-screen",
      );

      expect(displaySig, scenario.label).toEqual(previewSig);

      studioView.unmount();
      displayView.unmount();
    }
  });

  it("keeps faded preceding and upcoming context strips controller-only and never renders them on /display", () => {
    const portraitMidSnap = createSnapshot(
      {
        aspectRatio: "9:16",
        linesPerScreen: 6,
        mirrorHorizontal: true,
      },
      { anchorProgress: 0.45 },
    );
    const client = createMockClient(portraitMidSnap);

    const studioView = render(<StudioWorkspace client={client} />);
    const displayView = render(<DisplayWorkspace client={client} />);

    expect(
      within(studioView.container).getByTestId("studio-preview-context-before"),
    ).toBeInTheDocument();
    expect(
      within(studioView.container).getByTestId("studio-preview-context-after"),
    ).toBeInTheDocument();

    expect(
      within(displayView.container).queryByTestId(
        "studio-preview-context-before",
      ),
    ).not.toBeInTheDocument();
    expect(
      within(displayView.container).queryByTestId(
        "studio-preview-context-after",
      ),
    ).not.toBeInTheDocument();

    studioView.unmount();
    displayView.unmount();
  });

  it("fits Display edge-to-edge on matching viewports and conforms strictly to configured aspect ratio on mismatched viewports", () => {
    const clientWidthSpy = vi.spyOn(
      HTMLElement.prototype,
      "clientWidth",
      "get",
    );
    const clientHeightSpy = vi.spyOn(
      HTMLElement.prototype,
      "clientHeight",
      "get",
    );

    // 1920x1080 monitor with 16:9 aspect -> fills 1920x1080 edge-to-edge (scale 1)
    clientWidthSpy.mockReturnValue(1920);
    clientHeightSpy.mockReturnValue(1080);

    const widescreenSnap = createSnapshot({ aspectRatio: "16:9" });
    const view = render(
      <DisplayWorkspace client={createMockClient(widescreenSnap)} />,
    );
    let displayScreen = within(view.container).getByTestId("display-screen");
    expect(displayScreen).toHaveAttribute("data-aspect-ratio", "16:9");
    expect(displayScreen).toHaveAttribute("data-virtual-width", "1920");
    expect(displayScreen).toHaveAttribute("data-virtual-height", "1080");
    expect(parseFloat(displayScreen.style.width)).toBeCloseTo(1920, 2);
    expect(parseFloat(displayScreen.style.height)).toBeCloseTo(1080, 2);
    expect(displayScreen).toHaveAttribute("data-stage-scale", "1.0000");

    // Switching to 9:16 on the same 1920x1080 monitor pillarboxes cleanly to 608x1080
    const portraitSnap = createSnapshot({ aspectRatio: "9:16" });
    view.rerender(<DisplayWorkspace client={createMockClient(portraitSnap)} />);
    displayScreen = within(view.container).getByTestId("display-screen");
    expect(displayScreen).toHaveAttribute("data-aspect-ratio", "9:16");
    expect(displayScreen).toHaveAttribute("data-virtual-width", "608");
    expect(displayScreen).toHaveAttribute("data-virtual-height", "1080");
    expect(parseFloat(displayScreen.style.width)).toBeCloseTo(608, 2);
    expect(parseFloat(displayScreen.style.height)).toBeCloseTo(1080, 2);
    expect(displayScreen).toHaveAttribute("data-stage-scale", "1.0000");

    // Switching to 21:9 inside a 1000x800 window letterboxes cleanly to 1000x428.57
    clientWidthSpy.mockReturnValue(1000);
    clientHeightSpy.mockReturnValue(800);
    const ultrawideSnap = createSnapshot({ aspectRatio: "21:9" });
    view.rerender(
      <DisplayWorkspace client={createMockClient(ultrawideSnap)} />,
    );
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    displayScreen = within(view.container).getByTestId("display-screen");
    expect(displayScreen).toHaveAttribute("data-aspect-ratio", "21:9");
    expect(displayScreen).toHaveAttribute("data-virtual-width", "2520");
    expect(displayScreen).toHaveAttribute("data-virtual-height", "1080");
    expect(parseFloat(displayScreen.style.width)).toBeCloseTo(1000, 2);
    expect(parseFloat(displayScreen.style.height)).toBeCloseTo(428.57, 2);
  });

  it("moves Display by 1 line on Enter and by 1 screen on Ctrl+Enter using identical stage geometry", () => {
    const scrollHeightSpy = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockReturnValue(4320);

    try {
      const snapshot = createSnapshot({ linesPerScreen: 4, lineHeight: 1.5 });
      const client = createMockClient(snapshot);
      const view = render(<DisplayWorkspace client={client} />);

      const expected = computeScrollStepProgress({
        stageHeightPx: REFERENCE_STAGE_HEIGHT,
        linesPerScreen: 4,
        lineHeight: 1.5,
        textHeightPx: 4320,
      });

      fireEvent.keyDown(window, { key: "Enter", code: "Enter" });
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        expected.lineDeltaProgress,
      );

      fireEvent.keyDown(window, {
        key: "Enter",
        code: "Enter",
        ctrlKey: true,
      });
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        expected.screenDeltaProgress,
      );

      fireEvent.keyDown(window, {
        key: "Enter",
        code: "Enter",
        shiftKey: true,
      });
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        -expected.lineDeltaProgress,
      );

      fireEvent.keyDown(window, {
        key: "Enter",
        code: "Enter",
        ctrlKey: true,
        shiftKey: true,
      });
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        -expected.screenDeltaProgress,
      );

      view.unmount();
    } finally {
      scrollHeightSpy.mockRestore();
    }
  });
});

describe("useTeleprompterClient synchronization hygiene", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("handles StrictMode double-mount without spawning zombie sockets or overwriting pong clockOffsetMs with stale HTTP state", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T12:00:00.000Z"));

    class FakeWebSocket {
      static readonly OPEN = 1;
      static readonly CLOSED = 3;
      static instances: FakeWebSocket[] = [];

      readyState = 0;
      sent: string[] = [];
      private readonly listeners = new Map<
        string,
        Array<(event: { data?: string }) => void>
      >();

      constructor(public readonly url: string) {
        FakeWebSocket.instances.push(this);
      }

      addEventListener(
        type: string,
        listener: (event: { data?: string }) => void,
      ) {
        const list = this.listeners.get(type) ?? [];
        list.push(listener);
        this.listeners.set(type, list);
      }

      send(payload: string) {
        this.sent.push(payload);
      }

      close() {
        this.readyState = FakeWebSocket.CLOSED;
      }

      emit(type: string, event: { data?: string } = {}) {
        if (type === "open") {
          this.readyState = FakeWebSocket.OPEN;
        } else if (type === "close") {
          this.readyState = FakeWebSocket.CLOSED;
        }
        for (const listener of this.listeners.get(type) ?? []) {
          listener(event);
        }
      }
    }

    vi.stubGlobal("WebSocket", FakeWebSocket);

    const snapshot = createSnapshot();
    let resolveFetch: ((snap: TeleprompterSnapshot) => void) | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = (snap) =>
              resolve({
                ok: true,
                status: 200,
                json: async () => snap,
              } as Response);
          }),
      ),
    );

    let latestApi: TeleprompterClientApi | null = null;
    function Probe() {
      latestApi = useTeleprompterClient("display");
      return null;
    }

    const view = render(
      <StrictMode>
        <Probe />
      </StrictMode>,
    );

    // StrictMode mounts twice -> 2 sockets created, first closed during cleanup
    expect(FakeWebSocket.instances).toHaveLength(2);
    const firstWs = FakeWebSocket.instances[0]!;
    const activeWs = FakeWebSocket.instances[1]!;

    // Second socket opens and receives an accurate pong (+50ms server offset, 10ms RTT)
    act(() => {
      activeWs.emit("open");
    });
    expect(latestApi!.status).toBe("connected");

    const pingSentAt = Date.now();
    act(() => {
      vi.advanceTimersByTime(10);
      activeWs.emit("message", {
        data: JSON.stringify({
          type: "pong",
          clientSentAtMs: pingSentAt,
          serverTimeMs: pingSentAt + 55,
        }),
      });
    });
    // estimatedOffset = (pingSentAt + 55) + 10/2 - (pingSentAt + 10) = +50ms
    expect(latestApi!.clockOffsetMs).toBe(50);

    // Now the stale first StrictMode socket fires its delayed 'close' event
    act(() => {
      firstWs.emit("close");
    });
    expect(latestApi!.status).toBe("connected");

    // Advancing past the 1200ms reconnect delay must NOT spawn a 3rd zombie socket
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);

    // Advancing to the next 5000ms ping interval proves the active socket's ping timer stayed alive
    const sentBefore = activeWs.sent.length;
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(activeWs.sent.length).toBeGreaterThan(sentBefore);

    // Delayed HTTP /api/state resolves late with an outdated serverTimeMs -> must NOT clobber clockOffsetMs
    await act(async () => {
      resolveFetch?.({
        ...snapshot,
        serverTimeMs: Date.now() - 4000,
      });
      await Promise.resolve();
    });
    expect(latestApi!.clockOffsetMs).toBe(50);

    view.unmount();
  });
});
