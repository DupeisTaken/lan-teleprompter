import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TeleprompterStore } from "../../src/server/store.js";
import {
  computeMinLinesPerScreen,
  legacyFontSizePxToLinesPerScreen,
} from "../../src/shared/display.js";
import {
  CONFIG_EXPORT_FORMAT,
  CONFIG_SCHEMA_VERSION,
  StudioConfigExportSchema,
} from "../../src/shared/protocol.js";

const tempDirs: string[] = [];

async function createTempDataPath(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lan-teleprompter-"));
  tempDirs.push(dir);
  return path.join(dir, "studio-state.json");
}

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0)
      .map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe("TeleprompterStore", () => {
  it("initializes starter drafts, creates/updates drafts, and persists across reloads", async () => {
    const filePath = await createTempDataPath();
    const store = new TeleprompterStore(filePath);
    await store.load();

    expect(store.listDrafts().length).toBeGreaterThanOrEqual(2);
    expect(store.listSpeakers().length).toBe(1);

    const created = await store.createDraft({
      title: "Town Hall",
      content: "Welcome team to the quarterly town hall.",
    });
    expect(store.getActiveDraftId()).toBe(created.id);

    await store.updateDraft(created.id, {
      content: "Updated quarterly town hall speech.",
    });
    await store.updateDisplay({ fadeDepthPct: 34, mirrorHorizontal: true });
    await store.setWordsPerMinute(152);

    // Reload from disk with a fresh store instance
    const reloaded = new TeleprompterStore(filePath);
    await reloaded.load();
    expect(reloaded.getActiveDraft().title).toBe("Town Hall");
    expect(reloaded.getActiveDraft().content).toBe(
      "Updated quarterly town hall speech.",
    );
    expect(reloaded.getDisplaySettings().fadeDepthPct).toBe(34);
    expect(reloaded.getDisplaySettings().mirrorHorizontal).toBe(true);
    expect(reloaded.getWordsPerMinute()).toBe(152);
  });

  it("saves numbered copies while keeping the original draft intact", async () => {
    const filePath = await createTempDataPath();
    const store = new TeleprompterStore(filePath);
    await store.load();

    const original = await store.createDraft({
      title: "Investor Pitch",
      content: "Original pitch version.",
    });

    const firstCopy = await store.copyDraft(original.id, {
      content: "Edited version saved as a copy.",
    });
    expect(firstCopy?.title).toBe("Investor Pitch (Copy)");
    expect(firstCopy?.content).toBe("Edited version saved as a copy.");
    expect(firstCopy?.copiedFromId).toBe(original.id);

    // Original must remain untouched
    expect(store.getDraft(original.id)?.content).toBe(
      "Original pitch version.",
    );

    // Second copy auto-increments title
    const secondCopy = await store.copyDraft(original.id);
    expect(secondCopy?.title).toBe("Investor Pitch (Copy 2)");
  });

  it("never leaves the studio without an active draft when deleting all drafts", async () => {
    const filePath = await createTempDataPath();
    const store = new TeleprompterStore(filePath);
    await store.load();

    for (const draft of store.listDrafts()) {
      await store.deleteDraft(draft.id);
    }

    expect(store.listDrafts()).toHaveLength(1);
    expect(store.getActiveDraft().title).toBe("Untitled Speech");
  });

  it("saves independent pace, fonts, and formatting per speaker and restores them across switches and reloads", async () => {
    const filePath = await createTempDataPath();
    const store = new TeleprompterStore(filePath);
    await store.load();

    const speakerA = await store.createSpeaker({
      name: "Alice Keynote",
      wordsPerMinute: 162,
      display: {
        fontFamily: "hyperlegible",
        linesPerScreen: 4.5,
        lineHeight: 1.7,
        horizontalPaddingPct: 16,
        fadeDepthPct: 32,
        theme: "paper-light",
        textDirection: "ltr",
        mirrorHorizontal: true,
        aspectRatio: "4:3",
      },
    });

    const speakerB = await store.createSpeaker({
      name: "Dr. Chen",
      wordsPerMinute: 112,
      display: {
        fontFamily: "cjk-sans",
        linesPerScreen: 6,
        lineHeight: 1.85,
        horizontalPaddingPct: 8,
        fadeDepthPct: 20,
        theme: "amber-contrast",
        textDirection: "auto",
        showReadingGuide: false,
      },
    });

    // Active speaker is speakerB; editing WPM and display updates only speakerB
    await store.setWordsPerMinute(118);
    await store.updateDisplay({ readingGuideOffsetPct: 42 });

    // Switching back to speakerA restores all of speakerA's pace, fonts, and formatting
    await store.selectSpeaker(speakerA.id);
    expect(store.getWordsPerMinute()).toBe(162);
    expect(store.getDisplaySettings()).toMatchObject({
      fontFamily: "hyperlegible",
      linesPerScreen: 4.5,
      lineHeight: 1.7,
      horizontalPaddingPct: 16,
      fadeDepthPct: 32,
      theme: "paper-light",
      textDirection: "ltr",
      mirrorHorizontal: true,
      aspectRatio: "4:3",
    });

    // Duplicating speakerA copies all pace, font, and formatting settings
    const duplicate = await store.createSpeaker({
      name: "Alice Q&A",
      copyFromSpeakerId: speakerA.id,
    });
    expect(duplicate.wordsPerMinute).toBe(162);
    expect(duplicate.display).toEqual(speakerA.display);

    // Reload from disk and verify every speaker's configuration persisted cleanly
    const reloaded = new TeleprompterStore(filePath);
    await reloaded.load();
    const reloadedB = reloaded.getSpeaker(speakerB.id);
    expect(reloadedB?.wordsPerMinute).toBe(118);
    expect(reloadedB?.display).toMatchObject({
      fontFamily: "cjk-sans",
      linesPerScreen: 6,
      lineHeight: 1.85,
      theme: "amber-contrast",
      showReadingGuide: false,
      readingGuideOffsetPct: 42,
    });
  });

  it("links drafts to speakers and switches speaker settings when selecting a linked draft", async () => {
    const filePath = await createTempDataPath();
    const store = new TeleprompterStore(filePath);
    await store.load();

    const defaultSpeakerId = store.getActiveSpeakerId();
    const guest = await store.createSpeaker({
      name: "Guest Presenter",
      wordsPerMinute: 185,
      display: { fontFamily: "editorial-serif", linesPerScreen: 5 },
    });

    const guestDraft = await store.createDraft({
      title: "Guest Segment",
      content: "Hello from our guest presenter.",
      speakerId: guest.id,
    });

    // Switch back to default speaker and another draft
    await store.selectSpeaker(defaultSpeakerId);
    const otherDraft = store.listDrafts().find((d) => d.id !== guestDraft.id)!;
    await store.selectDraft(otherDraft.id);
    expect(store.getActiveSpeakerId()).toBe(defaultSpeakerId);
    expect(store.getWordsPerMinute()).toBe(135);

    // Selecting the guest's draft automatically activates guest's pace & display
    await store.selectDraft(guestDraft.id);
    expect(store.getActiveSpeakerId()).toBe(guest.id);
    expect(store.getWordsPerMinute()).toBe(185);
    expect(store.getDisplaySettings().fontFamily).toBe("editorial-serif");
    expect(store.getDisplaySettings().linesPerScreen).toBe(5);

    // Deleting the guest speaker clears draft.speakerId and keeps at least one speaker
    await store.deleteSpeaker(guest.id);
    expect(store.getDraft(guestDraft.id)?.speakerId).toBeNull();
    expect(store.listSpeakers().length).toBeGreaterThanOrEqual(1);

    // Deleting every remaining speaker creates a clean Default Speaker fallback
    for (const speaker of store.listSpeakers()) {
      await store.deleteSpeaker(speaker.id);
    }
    expect(store.listSpeakers()).toHaveLength(1);
    expect(store.getActiveSpeaker().name).toBe("Default Speaker");
  });

  it("auto-switches active draft when selecting a speaker and remembers each speaker's last draft", async () => {
    const filePath = await createTempDataPath();
    const store = new TeleprompterStore(filePath);
    await store.load();

    const defaultSpeakerId = store.getActiveSpeakerId();
    const initialUnlinkedDraftId = store.getActiveDraftId();

    const alice = await store.createSpeaker({
      name: "Alice",
      wordsPerMinute: 158,
      display: { fontFamily: "hyperlegible", linesPerScreen: 5 },
    });
    const aliceOpening = await store.createDraft({
      title: "Alice Opening",
      content: "Welcome from Alice.",
      speakerId: alice.id,
    });
    const aliceClosing = await store.createDraft({
      title: "Alice Closing",
      content: "Thank you from Alice.",
      speakerId: alice.id,
    });

    const bob = await store.createSpeaker({
      name: "Bob",
      wordsPerMinute: 122,
      display: { fontFamily: "cjk-sans", linesPerScreen: 6 },
    });
    const bobDemo = await store.createDraft({
      title: "Bob Demo",
      content: "Live product demo by Bob.",
      speakerId: bob.id,
    });

    // Currently on Bob + Bob Demo. Selecting Alice auto-switches to Alice's last active draft (Alice Closing).
    await store.selectSpeaker(alice.id);
    expect(store.getActiveSpeakerId()).toBe(alice.id);
    expect(store.getActiveDraftId()).toBe(aliceClosing.id);
    expect(store.getWordsPerMinute()).toBe(158);

    // Pick Alice Opening, switch to Bob, then switch back to Alice -> remembers Alice Opening
    await store.selectDraft(aliceOpening.id);
    await store.selectSpeaker(bob.id);
    expect(store.getActiveDraftId()).toBe(bobDemo.id);
    expect(store.getWordsPerMinute()).toBe(122);

    await store.selectSpeaker(alice.id);
    expect(store.getActiveDraftId()).toBe(aliceOpening.id);

    // Switching back to Default Speaker (no linked drafts) restores the unlinked draft it was using
    await store.selectSpeaker(defaultSpeakerId);
    expect(store.getActiveSpeakerId()).toBe(defaultSpeakerId);
    expect(store.getActiveDraftId()).toBe(initialUnlinkedDraftId);

    // Switching to a brand-new speaker with no drafts stays on the current unlinked draft
    const carol = await store.createSpeaker({
      name: "Carol",
      wordsPerMinute: 140,
      selectImmediately: false,
    });
    await store.selectSpeaker(carol.id);
    expect(store.getActiveSpeakerId()).toBe(carol.id);
    expect(store.getActiveDraftId()).toBe(initialUnlinkedDraftId);
  });

  it("migrates legacy v1 persisted state files (including fontSizePx) to v2 without losing drafts, pace, or display", async () => {
    const filePath = await createTempDataPath();
    const legacyV1 = {
      version: 1,
      activeDraftId: "draft-legacy",
      drafts: [
        {
          id: "draft-legacy",
          title: "Legacy Speech",
          content: "Migrated cleanly from v1.",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          copiedFromId: null,
        },
      ],
      display: {
        fontSizePx: 50,
        lineHeight: 1.55,
        horizontalPaddingPct: 12,
        fadeDepthPct: 28,
        mirrorHorizontal: false,
        mirrorVertical: false,
        showReadingGuide: true,
        readingGuideOffsetPct: 36,
        fontFamily: "mono-cue",
        textDirection: "auto",
        theme: "amber-contrast",
      },
      wordsPerMinute: 148,
    };
    await fs.writeFile(filePath, JSON.stringify(legacyV1, null, 2), "utf-8");

    const store = new TeleprompterStore(filePath);
    await store.load();

    expect(store.getActiveDraft().title).toBe("Legacy Speech");
    expect(store.listSpeakers()).toHaveLength(1);
    expect(store.getWordsPerMinute()).toBe(148);
    expect(store.getDisplaySettings().fontFamily).toBe("mono-cue");
    expect(store.getDisplaySettings().linesPerScreen).toBe(
      legacyFontSizePxToLinesPerScreen(50, 1.55),
    );
    expect(store.getDisplaySettings().aspectRatio).toBe("16:9");
    expect(store.getDisplaySettings().theme).toBe("amber-contrast");

    // Disk file is upgraded to v2
    const persistedRaw = JSON.parse(await fs.readFile(filePath, "utf-8")) as {
      version: number;
      speakers: unknown[];
    };
    expect(persistedRaw.version).toBe(CONFIG_SCHEMA_VERSION);
    expect(persistedRaw.speakers).toHaveLength(1);
  });

  it("exports all configuration including every speaker's pace, fonts, and formatting and imports it cleanly", async () => {
    const sourcePath = await createTempDataPath();
    const sourceStore = new TeleprompterStore(sourcePath);
    await sourceStore.load();

    const host = await sourceStore.updateSpeaker(
      sourceStore.getActiveSpeakerId(),
      {
        name: "Main Host",
        wordsPerMinute: 144,
        display: { fontFamily: "hyperlegible", linesPerScreen: 5.5 },
      },
    );
    const panelist = await sourceStore.createSpeaker({
      name: "Panelist RTL",
      wordsPerMinute: 120,
      display: {
        fontFamily: "editorial-serif",
        linesPerScreen: 4,
        lineHeight: 1.9,
        textDirection: "rtl",
        theme: "paper-light",
        mirrorVertical: true,
        aspectRatio: "custom",
        customAspectWidth: 21,
        customAspectHeight: 10,
      },
    });
    const draft = await sourceStore.createDraft({
      title: "Closing Remarks",
      content: "Thank you all for joining us tonight.",
      speakerId: panelist.id,
    });

    const exported = sourceStore.exportConfig();
    expect(StudioConfigExportSchema.safeParse(exported).success).toBe(true);
    expect(exported.format).toBe(CONFIG_EXPORT_FORMAT);
    expect(exported.version).toBe(CONFIG_SCHEMA_VERSION);
    expect(exported.activeSpeakerId).toBe(panelist.id);
    expect(exported.activeDraftId).toBe(draft.id);
    expect(exported.speakers).toHaveLength(2);
    expect(exported.speakers.find((s) => s.id === host!.id)).toMatchObject({
      name: "Main Host",
      wordsPerMinute: 144,
      display: expect.objectContaining({
        fontFamily: "hyperlegible",
        linesPerScreen: 5.5,
      }),
    });
    expect(exported.speakers.find((s) => s.id === panelist.id)).toMatchObject({
      name: "Panelist RTL",
      wordsPerMinute: 120,
      display: expect.objectContaining({
        fontFamily: "editorial-serif",
        linesPerScreen: 4,
        lineHeight: 1.9,
        textDirection: "rtl",
        theme: "paper-light",
        mirrorVertical: true,
        aspectRatio: "custom",
        customAspectWidth: 21,
        customAspectHeight: 10,
      }),
    });

    // Import into a brand new store and reload from disk
    const targetPath = await createTempDataPath();
    const targetStore = new TeleprompterStore(targetPath);
    await targetStore.load();
    await targetStore.importConfig(exported);

    const reloadedTarget = new TeleprompterStore(targetPath);
    await reloadedTarget.load();
    expect(reloadedTarget.listSpeakers()).toHaveLength(2);
    expect(reloadedTarget.getActiveSpeaker().name).toBe("Panelist RTL");
    expect(reloadedTarget.getWordsPerMinute()).toBe(120);
    expect(reloadedTarget.getDisplaySettings().textDirection).toBe("rtl");
    expect(reloadedTarget.getActiveDraft().title).toBe("Closing Remarks");
    expect(reloadedTarget.getActiveDraft().speakerId).toBe(panelist.id);
  });

  it("clamps linesPerScreen to the legible minimum when switching to narrow aspect ratios, widening margins, or tightening line spacing", async () => {
    const filePath = await createTempDataPath();
    const store = new TeleprompterStore(filePath);
    await store.load();

    // Large text on 16:9 (valid on 16:9)
    await store.updateDisplay({ linesPerScreen: 3 });
    expect(store.getDisplaySettings().linesPerScreen).toBe(3);

    // Switching to narrow 9:16 automatically clamps linesPerScreen up to >= 1 word/line
    const portraitDisplay = await store.updateDisplay({ aspectRatio: "9:16" });
    const expectedPortraitMin = computeMinLinesPerScreen({
      aspectRatio: "9:16",
      horizontalPaddingPct: portraitDisplay.horizontalPaddingPct,
      lineHeight: portraitDisplay.lineHeight,
    });
    expect(portraitDisplay.linesPerScreen).toBe(expectedPortraitMin);
    expect(portraitDisplay.linesPerScreen).toBeGreaterThan(3);

    // Widening margins and tightening line spacing raises the floor further
    const tighterDisplay = await store.updateDisplay({
      horizontalPaddingPct: 24,
      lineHeight: 1.1,
    });
    const expectedTighterMin = computeMinLinesPerScreen({
      aspectRatio: "9:16",
      horizontalPaddingPct: 24,
      lineHeight: 1.1,
    });
    expect(tighterDisplay.linesPerScreen).toBe(expectedTighterMin);
    expect(tighterDisplay.linesPerScreen).toBeGreaterThan(expectedPortraitMin);

    // Clamped value persists cleanly across reloads
    const reloaded = new TeleprompterStore(filePath);
    await reloaded.load();
    expect(reloaded.getDisplaySettings().linesPerScreen).toBe(
      expectedTighterMin,
    );
  });
});
