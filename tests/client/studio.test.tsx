// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StudioWorkspace } from "../../src/client/components/StudioPage.js";
import type { TeleprompterClientApi } from "../../src/client/hooks/useTeleprompterClient.js";
import {
  createDefaultPlaybackState,
  createStarterDrafts,
  DEFAULT_DISPLAY_SETTINGS,
} from "../../src/shared/defaults.js";
import type { TeleprompterSnapshot } from "../../src/shared/protocol.js";

function createMockClient(
  overrides: Partial<TeleprompterClientApi> = {},
): TeleprompterClientApi {
  const drafts = createStarterDrafts("2026-12-03T00:00:00.000Z");
  const snapshot: TeleprompterSnapshot = {
    activeDraftId: drafts[0]!.id,
    liveTitle: drafts[0]!.title,
    liveContent: drafts[0]!.content,
    drafts,
    playback: createDefaultPlaybackState(Date.now()),
    display: { ...DEFAULT_DISPLAY_SETTINGS },
    clients: [
      {
        id: "c1",
        role: "controller",
        name: "Studio Laptop",
        connectedAt: "2026-12-03T00:00:00.000Z",
      },
    ],
    serverTimeMs: Date.now(),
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
});
