// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StudioWorkspace } from "../../src/client/components/StudioPage.js";
import type { TeleprompterClientApi } from "../../src/client/hooks/useTeleprompterClient.js";
import {
  createDefaultPlaybackState,
  createStarterDrafts,
  createStarterSpeakers,
  DEFAULT_DISPLAY_SETTINGS,
} from "../../src/shared/defaults.js";
import {
  REFERENCE_STAGE_HEIGHT,
  computeMinLinesPerScreen,
  computeScrollStepProgress,
} from "../../src/shared/display.js";
import {
  CONFIG_EXPORT_FORMAT,
  CONFIG_SCHEMA_VERSION,
  type StudioConfigExport,
  type TeleprompterSnapshot,
} from "../../src/shared/protocol.js";

function createMockClient(
  overrides: Partial<TeleprompterClientApi> = {},
): TeleprompterClientApi {
  const nowIso = "2026-12-03T00:00:00.000Z";
  const drafts = createStarterDrafts(nowIso);
  const speakers = [
    ...createStarterSpeakers(nowIso),
    {
      id: "speaker-guest",
      name: "Guest Speaker",
      wordsPerMinute: 118,
      display: {
        ...DEFAULT_DISPLAY_SETTINGS,
        fontFamily: "cjk-sans" as const,
        linesPerScreen: 4.5,
        theme: "amber-contrast" as const,
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
  const snapshot: TeleprompterSnapshot = {
    activeDraftId: drafts[0]!.id,
    activeSpeakerId: speakers[0]!.id,
    liveTitle: drafts[0]!.title,
    liveContent: drafts[0]!.content,
    drafts,
    speakers,
    playback: createDefaultPlaybackState(Date.now()),
    display: { ...DEFAULT_DISPLAY_SETTINGS },
    clients: [
      {
        id: "c1",
        role: "controller",
        name: "Studio Laptop",
        connectedAt: nowIso,
      },
    ],
    serverTimeMs: Date.now(),
  };

  const sampleExport: StudioConfigExport = {
    format: CONFIG_EXPORT_FORMAT,
    version: CONFIG_SCHEMA_VERSION,
    exportedAt: nowIso,
    activeSpeakerId: snapshot.activeSpeakerId,
    activeDraftId: snapshot.activeDraftId,
    speakers: snapshot.speakers,
    drafts: snapshot.drafts,
  };

  return {
    snapshot,
    status: "connected",
    latencyMs: 6,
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
    ...overrides,
  };
}

describe("StudioWorkspace UI", () => {
  it("renders the two-section layout with top/bottom fade and unshaded side anchors", () => {
    const client = createMockClient();
    render(<StudioWorkspace client={client} />);

    expect(
      screen.getByLabelText("Teleprompter Control Panel"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Live Teleprompter Preview"),
    ).toBeInTheDocument();

    const fadeLayer = screen.getByTestId("teleprompter-fade-layer");
    expect(fadeLayer.style.maskImage).toContain("linear-gradient(to bottom");
    expect(fadeLayer.style.maskImage).toContain("transparent 0%");
    expect(fadeLayer.style.maskImage).toContain("transparent 100%");

    // Side anchors are present with no shaded background band
    const anchors = screen.getByTestId("teleprompter-side-anchors");
    expect(anchors).toBeInTheDocument();
    expect(anchors.className).not.toContain("bg-");

    // Studio preview renders an aspect-locked mini 16:9 screen with full-width text (no max-w-4xl cap)
    const previewScreen = screen.getByTestId("studio-preview-screen");
    expect(previewScreen).toHaveAttribute("data-aspect-ratio", "16:9");
    expect(previewScreen).toHaveAttribute("data-virtual-width", "1920");
    expect(previewScreen).toHaveAttribute("data-virtual-height", "1080");

    const textColumn = screen.getByTestId("teleprompter-text-column");
    expect(textColumn.className).not.toContain("max-w-4xl");
    expect(textColumn.className).toContain("w-full");

    // Speaker summary reflects lines per screen
    expect(screen.getByTestId("active-speaker-summary").textContent).toContain(
      "6 lines",
    );
  });

  it("updates lines per screen and preview aspect ratio (including custom W:H)", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    const { rerender } = render(<StudioWorkspace client={client} />);

    // Switch preview aspect ratio directly from the preview geometry bar
    await user.click(screen.getByRole("button", { name: /^4:3$/i }));
    expect(client.updateDisplay).toHaveBeenCalledWith({ aspectRatio: "4:3" });

    // Switch to Display & Fonts tab and choose 4 lines per screen for long-distance stage reading
    await user.click(screen.getByRole("tab", { name: /Display & Fonts/i }));
    await user.click(
      screen.getByRole("button", { name: /4 lines per screen/i }),
    );
    expect(client.updateDisplay).toHaveBeenCalledWith({ linesPerScreen: 4 });

    // Supports fine decimal line counts via direct numeric input and 0.1-step slider
    const exactLinesInput = screen.getByLabelText("Exact lines per screen");
    fireEvent.change(exactLinesInput, { target: { value: "4.25" } });
    expect(client.updateDisplay).toHaveBeenCalledWith({
      linesPerScreen: 4.25,
    });

    const linesSlider = screen.getByLabelText("Lines per Screen");
    expect(linesSlider).toHaveAttribute("step", "0.1");
    fireEvent.change(linesSlider, { target: { value: "3.7" } });
    expect(client.updateDisplay).toHaveBeenCalledWith({
      linesPerScreen: 3.7,
    });

    // Re-render with custom 21:10 aspect ratio and 4 lines/screen
    const updatedClient = createMockClient({
      snapshot: {
        ...client.snapshot!,
        display: {
          ...client.snapshot!.display,
          linesPerScreen: 4,
          aspectRatio: "custom",
          customAspectWidth: 21,
          customAspectHeight: 10,
        },
      },
    });
    rerender(<StudioWorkspace client={updatedClient} />);

    const previewScreen = screen.getByTestId("studio-preview-screen");
    expect(previewScreen).toHaveAttribute("data-aspect-ratio", "21:10");
    expect(previewScreen).toHaveAttribute("data-virtual-width", "2268");
    expect(previewScreen).toHaveAttribute("data-virtual-height", "1080");

    const customWidthInput = screen.getByLabelText("Custom aspect width");
    fireEvent.change(customWidthInput, { target: { value: "32" } });
    expect(updatedClient.updateDisplay).toHaveBeenCalledWith({
      aspectRatio: "custom",
      customAspectWidth: 32,
    });
  });

  it("toggles scrolling speed, manual mode, multilanguage font family, and saves a named draft copy", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    render(<StudioWorkspace client={client} />);

    await user.click(screen.getByRole("button", { name: /^165$/i }));
    expect(client.setPlayback).toHaveBeenCalledWith({ wordsPerMinute: 165 });

    await user.click(screen.getByRole("button", { name: /^Manual$/i }));
    expect(client.setPlayback).toHaveBeenCalledWith({
      manualMode: true,
      isPlaying: false,
    });

    await user.click(screen.getByRole("button", { name: /Save Copy/i }));
    const copyInput = screen.getByLabelText(/Save copy name/i);
    await user.clear(copyInput);
    await user.type(copyInput, "Keynote Cut B");
    await user.click(screen.getByRole("button", { name: /Create Copy/i }));

    expect(client.saveDraftCopy).toHaveBeenCalledWith(
      client.snapshot!.activeDraftId,
      expect.objectContaining({
        title: "Keynote Cut B",
        selectImmediately: true,
      }),
    );

    // Switch to Display & Fonts tab and change multilanguage font preset & RTL direction
    await user.click(screen.getByRole("tab", { name: /Display & Fonts/i }));
    await user.click(screen.getByRole("button", { name: /CJK Optical/i }));
    expect(client.updateDisplay).toHaveBeenCalledWith({
      fontFamily: "cjk-sans",
    });

    await user.click(screen.getByRole("button", { name: /^RTL$/i }));
    expect(client.updateDisplay).toHaveBeenCalledWith({
      textDirection: "rtl",
    });
  });

  it("opens the Read Testing modal, calculates length-adjusted pace, and applies WPM", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    render(<StudioWorkspace client={client} />);

    await user.click(
      screen.getByRole("button", { name: /Open Read Testing/i }),
    );
    expect(
      screen.getByRole("dialog", { name: /Speaker Pace Read Testing/i }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Start Reading Aloud/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /Finish Reading & Calculate Pace/i }),
    );

    const resultBox = screen.getByTestId("read-test-result");
    expect(resultBox).toBeInTheDocument();
    expect(resultBox.textContent).toContain("Raw vs Weighted");

    const applyBtn = screen.getByRole("button", {
      name: /Apply \d+ WPM to Teleprompter/i,
    });
    await user.click(applyBtn);

    expect(client.setPlayback).toHaveBeenCalledWith(
      expect.objectContaining({ wordsPerMinute: expect.any(Number) }),
    );
  });

  it("manages speakers (select, add, duplicate, rename, assign to draft) and exports/imports configuration", async () => {
    const user = userEvent.setup();
    const client = createMockClient();

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const createObjectUrlSpy = vi.fn(() => "blob:mock-config");
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    try {
      render(<StudioWorkspace client={client} />);

      // Select another speaker
      const speakerSelect = screen.getByLabelText("Select speaker");
      await user.selectOptions(speakerSelect, "speaker-guest");
      expect(client.selectSpeaker).toHaveBeenCalledWith("speaker-guest");

      // Add a new speaker
      await user.click(screen.getByRole("button", { name: "New speaker" }));
      const speakerNameInput = screen.getByLabelText(/New speaker name/i);
      await user.clear(speakerNameInput);
      await user.type(speakerNameInput, "Dr. Rivera");
      await user.click(screen.getByRole("button", { name: /^Add$/i }));
      expect(client.createSpeaker).toHaveBeenCalledWith({
        name: "Dr. Rivera",
        selectImmediately: true,
      });

      // Duplicate active speaker settings
      await user.click(
        screen.getByRole("button", { name: "Duplicate speaker" }),
      );
      const dupInput = screen.getByRole("textbox", {
        name: /Duplicate speaker/i,
      });
      await user.clear(dupInput);
      await user.type(dupInput, "Host Backup");
      await user.click(screen.getByRole("button", { name: /^Duplicate$/i }));
      expect(client.createSpeaker).toHaveBeenCalledWith({
        name: "Host Backup",
        copyFromSpeakerId: client.snapshot!.activeSpeakerId,
        selectImmediately: true,
      });

      // Rename active speaker
      await user.click(screen.getByRole("button", { name: "Rename speaker" }));
      const renameInput = screen.getByRole("textbox", {
        name: /Rename speaker/i,
      });
      await user.clear(renameInput);
      await user.type(renameInput, "Lead Anchor");
      await user.click(screen.getByRole("button", { name: /^Save$/i }));
      expect(client.updateSpeaker).toHaveBeenCalledWith(
        client.snapshot!.activeSpeakerId,
        { name: "Lead Anchor" },
      );

      // Assign speaker to active draft
      const draftSpeakerSelect = screen.getByLabelText(
        "Assign speaker to draft",
      );
      await user.selectOptions(draftSpeakerSelect, "speaker-guest");
      expect(client.assignDraftSpeaker).toHaveBeenCalledWith(
        client.snapshot!.activeDraftId,
        "speaker-guest",
      );

      // Export all configuration to a JSON file
      await user.click(
        screen.getByRole("button", { name: "Export configuration" }),
      );
      await waitFor(() => {
        expect(client.exportConfig).toHaveBeenCalledTimes(1);
      });
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:mock-config");

      // Import configuration from JSON file
      const fileInput = screen.getByLabelText(
        "Import configuration file",
      ) as HTMLInputElement;
      const payload = await (client.exportConfig as ReturnType<typeof vi.fn>)
        .mock.results[0]!.value;
      const jsonFile = new File(
        [JSON.stringify(payload)],
        "lan-teleprompter-config-2026-12-03.json",
        { type: "application/json" },
      );
      Object.defineProperty(jsonFile, "text", {
        value: async () => JSON.stringify(payload),
      });
      fireEvent.change(fileInput, { target: { files: [jsonFile] } });
      await waitFor(() => {
        expect(client.importConfig).toHaveBeenCalledWith(payload);
      });
    } finally {
      Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        writable: true,
        value: originalCreateObjectURL,
      });
      Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        writable: true,
        value: originalRevokeObjectURL,
      });
      anchorClickSpy.mockRestore();
    }
  });

  it("syncs speaker selection across the top bar, right preview pane, and script editor", async () => {
    const user = userEvent.setup();
    const base = createMockClient();
    const initialSnapshot = base.snapshot!;
    const guestSpeaker = initialSnapshot.speakers[1]!;
    const defaultSpeaker = initialSnapshot.speakers[0]!;
    const guestDraft = {
      ...initialSnapshot.drafts[1]!,
      speakerId: guestSpeaker.id,
    };
    const defaultDraft = {
      ...initialSnapshot.drafts[0]!,
      speakerId: defaultSpeaker.id,
    };

    const syncedSnapshot: TeleprompterSnapshot = {
      ...initialSnapshot,
      activeSpeakerId: defaultSpeaker.id,
      activeDraftId: defaultDraft.id,
      liveTitle: defaultDraft.title,
      liveContent: defaultDraft.content,
      drafts: [defaultDraft, guestDraft],
    };

    const client = createMockClient({ snapshot: syncedSnapshot });
    const { rerender } = render(<StudioWorkspace client={client} />);

    expect(screen.getByTestId("preview-active-speaker")).toHaveTextContent(
      defaultSpeaker.name,
    );
    expect(screen.getByTestId("preview-live-title")).toHaveTextContent(
      defaultDraft.title,
    );
    expect(screen.getByLabelText("Assign speaker to draft")).toHaveValue(
      defaultSpeaker.id,
    );

    // Selecting Guest Speaker in the top triggers selectSpeaker and updates right preview + editor on snapshot update
    await user.selectOptions(
      screen.getByLabelText("Select speaker"),
      guestSpeaker.id,
    );
    expect(client.selectSpeaker).toHaveBeenCalledWith(guestSpeaker.id);

    const afterGuestSwitch: TeleprompterSnapshot = {
      ...syncedSnapshot,
      activeSpeakerId: guestSpeaker.id,
      activeDraftId: guestDraft.id,
      liveTitle: guestDraft.title,
      liveContent: guestDraft.content,
      playback: {
        ...syncedSnapshot.playback,
        wordsPerMinute: guestSpeaker.wordsPerMinute,
      },
      display: guestSpeaker.display,
    };
    rerender(
      <StudioWorkspace client={{ ...client, snapshot: afterGuestSwitch }} />,
    );

    expect(screen.getByTestId("preview-active-speaker")).toHaveTextContent(
      guestSpeaker.name,
    );
    expect(screen.getByTestId("preview-live-title")).toHaveTextContent(
      guestDraft.title,
    );
    expect(screen.getByLabelText("Select speech draft")).toHaveValue(
      guestDraft.id,
    );
    expect(screen.getByLabelText("Assign speaker to draft")).toHaveValue(
      guestSpeaker.id,
    );
    expect(screen.getByLabelText(/^Title/i)).toHaveValue(guestDraft.title);
    expect(screen.getByTestId("teleprompter-canvas")).toHaveAttribute(
      "data-font-family",
      "cjk-sans",
    );

    // Creating a new draft automatically links it to the currently active speaker
    await user.click(screen.getByTitle("New draft"));
    expect(client.createDraft).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      guestSpeaker.id,
    );

    // When active speaker has no linked drafts and current draft belongs to another speaker,
    // an inline quick-action bar offers 1-click linking or creating a draft for the active speaker
    const mismatchSnapshot: TeleprompterSnapshot = {
      ...syncedSnapshot,
      activeSpeakerId: guestSpeaker.id,
      activeDraftId: defaultDraft.id,
      liveTitle: defaultDraft.title,
      liveContent: defaultDraft.content,
      drafts: [defaultDraft],
    };
    rerender(
      <StudioWorkspace client={{ ...client, snapshot: mismatchSnapshot }} />,
    );

    const mismatchBar = screen.getByTestId("draft-speaker-mismatch");
    expect(mismatchBar).toHaveTextContent(
      `No draft for ${guestSpeaker.name} yet`,
    );
    await user.click(screen.getByRole("button", { name: /Link this draft/i }));
    expect(client.assignDraftSpeaker).toHaveBeenCalledWith(
      defaultDraft.id,
      guestSpeaker.id,
    );
  });

  it("enforces dynamic minimum lines/screen in DisplayControls with disabled presets and explanatory hint", async () => {
    const user = userEvent.setup();
    const baseClient = createMockClient();
    const portraitDisplay = {
      ...baseClient.snapshot!.display,
      aspectRatio: "9:16" as const,
      linesPerScreen: 6,
    };
    const expectedMin = computeMinLinesPerScreen(portraitDisplay);

    const { rerender } = render(<StudioWorkspace client={baseClient} />);
    await user.click(screen.getByRole("tab", { name: /Display & Fonts/i }));

    // On default 16:9 (5% margins, 1.35 spacing), all presets are enabled and no constraint hint is shown
    expect(screen.getByLabelText("Lines per Screen")).toHaveAttribute(
      "min",
      "2",
    );
    expect(
      screen.getByRole("button", { name: "3 lines per screen" }),
    ).toBeEnabled();
    expect(
      screen.queryByTestId("lines-per-screen-min-hint"),
    ).not.toBeInTheDocument();

    // Switch snapshot to narrow 9:16 portrait -> slider & input min rise, presets below floor disable with tooltip + hint
    const portraitClient = createMockClient({
      snapshot: {
        ...baseClient.snapshot!,
        display: portraitDisplay,
      },
    });
    rerender(<StudioWorkspace client={portraitClient} />);

    expect(screen.getByLabelText("Lines per Screen")).toHaveAttribute(
      "min",
      String(expectedMin),
    );
    expect(screen.getByLabelText("Exact lines per screen")).toHaveAttribute(
      "min",
      String(expectedMin),
    );

    const preset3 = screen.getByRole("button", { name: "3 lines per screen" });
    const preset4 = screen.getByRole("button", { name: "4 lines per screen" });
    const preset5 = screen.getByRole("button", { name: "5 lines per screen" });
    const preset6 = screen.getByRole("button", { name: "6 lines per screen" });
    expect(preset3).toBeDisabled();
    expect(preset4).toBeDisabled();
    expect(preset5).toBeDisabled();
    expect(preset6).toBeEnabled();
    expect(preset3.getAttribute("title")).toContain("at least 1 word per line");

    const hint = screen.getByTestId("lines-per-screen-min-hint");
    expect(hint).toHaveTextContent(`Min ${expectedMin} lines/screen`);
    expect(hint).toHaveTextContent("9:16");

    // Typing a below-minimum value and blurring clamps up to the legible minimum
    const exactInput = screen.getByLabelText("Exact lines per screen");
    fireEvent.focus(exactInput);
    fireEvent.change(exactInput, { target: { value: "3" } });
    expect(portraitClient.updateDisplay).not.toHaveBeenCalled();
    fireEvent.blur(exactInput);
    expect(portraitClient.updateDisplay).toHaveBeenCalledWith({
      linesPerScreen: expectedMin,
    });
  });

  it("renders faded, unmirrored out-of-frame crop continuation above and below Studio Preview only when limited words fit on screen", () => {
    const scrollHeightSpy = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockReturnValue(3600);

    try {
      const baseClient = createMockClient();
      const { rerender } = render(<StudioWorkspace client={baseClient} />);

      // Default 16:9 @ 6 lines fits plenty of words -> crop bleed hidden
      expect(
        screen.queryByTestId("studio-preview-context-before"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("studio-preview-context-after"),
      ).not.toBeInTheDocument();

      // Portrait 9:16 @ 6 lines with Mirror X/Y enabled at progress = 0 -> faded crop bleed above & below
      const portraitAtStart = createMockClient({
        snapshot: {
          ...baseClient.snapshot!,
          display: {
            ...baseClient.snapshot!.display,
            aspectRatio: "9:16",
            linesPerScreen: 6,
            mirrorHorizontal: true,
            mirrorVertical: true,
          },
          playback: {
            ...baseClient.snapshot!.playback,
            anchorProgress: 0,
          },
        },
      });
      rerender(<StudioWorkspace client={portraitAtStart} />);

      const previewScreen = screen.getByTestId("studio-preview-screen");
      const beforeStrip = screen.getByTestId("studio-preview-context-before");
      const afterStrip = screen.getByTestId("studio-preview-context-after");

      // Exact crop-width alignment above and below the preview frame, auto-scaled for ~2-4 lines each side
      expect(beforeStrip.style.width).toBe(previewScreen.style.width);
      expect(afterStrip.style.width).toBe(previewScreen.style.width);
      const startBeforeHeight = beforeStrip.style.height;
      const startAfterHeight = afterStrip.style.height;
      expect(parseFloat(startBeforeHeight)).toBeGreaterThan(40);
      expect(parseFloat(startAfterHeight)).toBeGreaterThan(40);
      const renderedContextLines = Number(
        beforeStrip.getAttribute("data-context-lines"),
      );
      expect(renderedContextLines).toBeGreaterThanOrEqual(2);
      expect(renderedContextLines).toBeLessThanOrEqual(4);
      expect(afterStrip.getAttribute("data-context-lines")).toBe(
        beforeStrip.getAttribute("data-context-lines"),
      );

      expect(beforeStrip).toHaveAttribute("data-empty", "true");
      expect(afterStrip).toHaveAttribute("data-empty", "false");
      expect(beforeStrip.style.maskImage).toContain(
        "linear-gradient(to bottom",
      );
      expect(afterStrip.style.maskImage).toContain("linear-gradient(to bottom");

      // Outer crop continuation stays unmirrored even while the inner teleprompter stage is mirrored,
      // and the inside-frame edge bridge stays disabled while mirrored so upright text never collides with mirrored text
      expect(beforeStrip.innerHTML).not.toContain("scale(-1");
      expect(afterStrip.innerHTML).not.toContain("scale(-1");
      expect(
        screen.getByTestId("teleprompter-fade-layer").style.transform,
      ).toBe("scale(-1, -1)");
      expect(
        screen.queryByTestId("studio-preview-context-bridge-top"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("studio-preview-context-bridge-bottom"),
      ).not.toBeInTheDocument();

      // Unmirrored limited-word layout activates the seamless edge-fade bridge across the crop boundary
      const unmirroredPortraitMid = createMockClient({
        snapshot: {
          ...portraitAtStart.snapshot!,
          display: {
            ...portraitAtStart.snapshot!.display,
            mirrorHorizontal: false,
            mirrorVertical: false,
          },
          playback: {
            ...portraitAtStart.snapshot!.playback,
            anchorProgress: 0.5,
          },
        },
      });
      rerender(<StudioWorkspace client={unmirroredPortraitMid} />);
      expect(
        screen.getByTestId("studio-preview-context-bridge-top"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("studio-preview-context-bridge-bottom"),
      ).toBeInTheDocument();

      // Mid-script (progress = 0.5) -> both above & below overflow have content with unchanged frame geometry
      const portraitAtMid = createMockClient({
        snapshot: {
          ...portraitAtStart.snapshot!,
          playback: {
            ...portraitAtStart.snapshot!.playback,
            anchorProgress: 0.5,
          },
        },
      });
      rerender(<StudioWorkspace client={portraitAtMid} />);

      expect(
        screen.getByTestId("studio-preview-context-before"),
      ).toHaveAttribute("data-empty", "false");
      expect(
        screen.getByTestId("studio-preview-context-after"),
      ).toHaveAttribute("data-empty", "false");
      expect(
        screen.getByTestId("studio-preview-context-before").style.height,
      ).toBe(startBeforeHeight);
      expect(
        screen.getByTestId("studio-preview-context-after").style.height,
      ).toBe(startAfterHeight);

      // End of script (progress = 1) -> above has content, below empties with zero vertical jump
      const portraitAtEnd = createMockClient({
        snapshot: {
          ...portraitAtStart.snapshot!,
          playback: {
            ...portraitAtStart.snapshot!.playback,
            anchorProgress: 1,
          },
        },
      });
      rerender(<StudioWorkspace client={portraitAtEnd} />);

      expect(
        screen.getByTestId("studio-preview-context-before"),
      ).toHaveAttribute("data-empty", "false");
      expect(
        screen.getByTestId("studio-preview-context-after"),
      ).toHaveAttribute("data-empty", "true");
      expect(
        screen.getByTestId("studio-preview-context-before").style.height,
      ).toBe(startBeforeHeight);
      expect(
        screen.getByTestId("studio-preview-context-after").style.height,
      ).toBe(startAfterHeight);
    } finally {
      scrollHeightSpy.mockRestore();
    }
  });

  it("steps by 1 line on Enter and by 1 screen on Ctrl+Enter (with Shift reverse) while ignoring form inputs and open modals", async () => {
    const user = userEvent.setup();
    const scrollHeightSpy = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockReturnValue(3600);

    try {
      const client = createMockClient();
      render(<StudioWorkspace client={client} />);

      const expected = computeScrollStepProgress({
        stageHeightPx: REFERENCE_STAGE_HEIGHT,
        linesPerScreen: client.snapshot!.display.linesPerScreen,
        lineHeight: client.snapshot!.display.lineHeight,
        textHeightPx: 3600,
      });

      // Enter moves forward 1 line
      fireEvent.keyDown(window, { key: "Enter", code: "Enter" });
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        expected.lineDeltaProgress,
      );

      // NumpadEnter also moves forward 1 line
      fireEvent.keyDown(window, { key: "Enter", code: "NumpadEnter" });
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        expected.lineDeltaProgress,
      );

      // Ctrl+Enter moves forward 1 full screen
      fireEvent.keyDown(window, {
        key: "Enter",
        code: "Enter",
        ctrlKey: true,
      });
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        expected.screenDeltaProgress,
      );

      // Cmd+Enter (macOS) also moves forward 1 full screen
      fireEvent.keyDown(window, {
        key: "Enter",
        code: "Enter",
        metaKey: true,
      });
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        expected.screenDeltaProgress,
      );

      // Shift+Enter moves backward 1 line; Ctrl+Shift+Enter moves backward 1 screen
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

      const callsBeforeGuards = (
        client.nudgeProgress as ReturnType<typeof vi.fn>
      ).mock.calls.length;

      // Holding Ctrl+Enter (repeat: true) does not repeatedly skip multiple screens
      fireEvent.keyDown(window, {
        key: "Enter",
        code: "Enter",
        ctrlKey: true,
        repeat: true,
      });
      // Alt+Enter is ignored
      fireEvent.keyDown(window, {
        key: "Enter",
        code: "Enter",
        altKey: true,
      });
      expect(client.nudgeProgress).toHaveBeenCalledTimes(callsBeforeGuards);

      // Pressing Enter/Ctrl+Enter inside script textarea or title input does not nudge
      const titleInput = screen.getByLabelText(/^Title/i);
      fireEvent.keyDown(titleInput, { key: "Enter", code: "Enter" });
      fireEvent.keyDown(titleInput, {
        key: "Enter",
        code: "Enter",
        ctrlKey: true,
      });
      const scriptTextarea = screen.getByLabelText(/Script/i);
      fireEvent.keyDown(scriptTextarea, { key: "Enter", code: "Enter" });
      fireEvent.keyDown(scriptTextarea, {
        key: "Enter",
        code: "Enter",
        ctrlKey: true,
      });
      expect(client.nudgeProgress).toHaveBeenCalledTimes(callsBeforeGuards);

      // Clicking a control button (e.g. Top) and then pressing Enter advances 1 line instead of re-clicking Top
      const topButton = screen.getByRole("button", { name: /^Top$/i });
      await user.click(topButton);
      expect(client.resetPlayback).toHaveBeenCalledTimes(1);
      await user.keyboard("{Enter}");
      expect(client.resetPlayback).toHaveBeenCalledTimes(1);
      expect(client.nudgeProgress).toHaveBeenCalledTimes(callsBeforeGuards + 1);
      expect(client.nudgeProgress).toHaveBeenLastCalledWith(
        expected.lineDeltaProgress,
      );

      // Opening Read Testing modal suspends global Enter navigation
      await user.click(
        screen.getByRole("button", { name: /Open Read Testing/i }),
      );
      fireEvent.keyDown(window, { key: "Enter", code: "Enter" });
      fireEvent.keyDown(window, {
        key: "Enter",
        code: "Enter",
        ctrlKey: true,
      });
      expect(client.nudgeProgress).toHaveBeenCalledTimes(callsBeforeGuards + 1);
    } finally {
      scrollHeightSpy.mockRestore();
    }
  });
});
