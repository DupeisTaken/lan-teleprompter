import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TeleprompterStore } from "../../src/server/store.js";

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
});
