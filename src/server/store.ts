import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  createStarterDrafts,
  DEFAULT_DISPLAY_SETTINGS,
} from "../shared/defaults.js";
import { clampWpm } from "../shared/pace.js";
import {
  DisplaySettingsSchema,
  DraftSchema,
  MAX_WPM,
  MIN_WPM,
  type DisplaySettings,
  type DisplaySettingsPatch,
  type Draft,
} from "../shared/protocol.js";

const PersistedDataSchema = z.object({
  version: z.literal(1),
  activeDraftId: z.string().min(1),
  drafts: z.array(DraftSchema).min(1),
  display: DisplaySettingsSchema,
  wordsPerMinute: z.number().min(MIN_WPM).max(MAX_WPM),
});

export type PersistedData = z.infer<typeof PersistedDataSchema>;

function generateCopyTitle(
  baseTitle: string,
  existingTitles: Set<string>,
): string {
  const stripped = baseTitle.replace(/\s+\(Copy(?:\s+\d+)?\)$/i, "").trim();
  const firstCandidate = `${stripped} (Copy)`;
  if (!existingTitles.has(firstCandidate.toLowerCase())) {
    return firstCandidate;
  }
  let counter = 2;
  while (existingTitles.has(`${stripped} (Copy ${counter})`.toLowerCase())) {
    counter += 1;
  }
  return `${stripped} (Copy ${counter})`;
}

export class TeleprompterStore {
  private data: PersistedData;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {
    const nowIso = new Date().toISOString();
    const starters = createStarterDrafts(nowIso);
    this.data = {
      version: 1,
      activeDraftId: starters[0]!.id,
      drafts: starters,
      display: { ...DEFAULT_DISPLAY_SETTINGS },
      wordsPerMinute: 135,
    };
  }

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, "utf-8");
      const parsed = PersistedDataSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        const hasActive = parsed.data.drafts.some(
          (d) => d.id === parsed.data.activeDraftId,
        );
        this.data = {
          ...parsed.data,
          activeDraftId: hasActive
            ? parsed.data.activeDraftId
            : parsed.data.drafts[0]!.id,
        };
        return;
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") {
        // Corrupt or unreadable file: fall back to clean starter state and re-persist
        console.warn(
          `[store] Failed to load ${this.filePath}; initializing default drafts.`,
          error,
        );
      }
    }
    await this.persist();
  }

  private async persist(): Promise<void> {
    const payload = JSON.stringify(this.data, null, 2);
    const dir = path.dirname(this.filePath);
    const tmpPath = `${this.filePath}.${crypto.randomBytes(6).toString("hex")}.tmp`;

    this.writeChain = this.writeChain
      .catch(() => undefined)
      .then(async () => {
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(tmpPath, payload, "utf-8");
        await fs.rename(tmpPath, this.filePath);
      });

    return this.writeChain;
  }

  getActiveDraftId(): string {
    return this.data.activeDraftId;
  }

  getActiveDraft(): Draft {
    return (
      this.data.drafts.find((d) => d.id === this.data.activeDraftId) ??
      this.data.drafts[0]!
    );
  }

  listDrafts(): Draft[] {
    return this.data.drafts.map((d) => ({ ...d }));
  }

  getDraft(id: string): Draft | undefined {
    const found = this.data.drafts.find((d) => d.id === id);
    return found ? { ...found } : undefined;
  }

  getDisplaySettings(): DisplaySettings {
    return { ...this.data.display };
  }

  getWordsPerMinute(): number {
    return this.data.wordsPerMinute;
  }

  async createDraft(input: {
    title: string;
    content: string;
    selectImmediately?: boolean;
  }): Promise<Draft> {
    const nowIso = new Date().toISOString();
    const draft: Draft = {
      id: `draft-${crypto.randomUUID().slice(0, 8)}`,
      title: input.title.trim(),
      content: input.content,
      createdAt: nowIso,
      updatedAt: nowIso,
      copiedFromId: null,
    };
    this.data.drafts.unshift(draft);
    if (input.selectImmediately !== false) {
      this.data.activeDraftId = draft.id;
    }
    await this.persist();
    return { ...draft };
  }

  async updateDraft(
    id: string,
    patch: { title?: string; content?: string },
  ): Promise<Draft | null> {
    const index = this.data.drafts.findIndex((d) => d.id === id);
    if (index === -1) return null;

    const current = this.data.drafts[index]!;
    const updated: Draft = {
      ...current,
      title: patch.title !== undefined ? patch.title.trim() : current.title,
      content: patch.content !== undefined ? patch.content : current.content,
      updatedAt: new Date().toISOString(),
    };
    this.data.drafts[index] = updated;
    await this.persist();
    return { ...updated };
  }

  async copyDraft(
    sourceId: string,
    options?: {
      title?: string;
      content?: string;
      selectImmediately?: boolean;
    },
  ): Promise<Draft | null> {
    const source = this.data.drafts.find((d) => d.id === sourceId);
    if (!source) return null;

    const existingTitles = new Set(
      this.data.drafts.map((d) => d.title.toLowerCase()),
    );
    const title =
      options?.title && options.title.trim().length > 0
        ? options.title.trim()
        : generateCopyTitle(source.title, existingTitles);

    const nowIso = new Date().toISOString();
    const copy: Draft = {
      id: `draft-${crypto.randomUUID().slice(0, 8)}`,
      title,
      content: options?.content ?? source.content,
      createdAt: nowIso,
      updatedAt: nowIso,
      copiedFromId: source.id,
    };

    const sourceIndex = this.data.drafts.findIndex((d) => d.id === sourceId);
    this.data.drafts.splice(sourceIndex + 1, 0, copy);
    if (options?.selectImmediately !== false) {
      this.data.activeDraftId = copy.id;
    }
    await this.persist();
    return { ...copy };
  }

  async deleteDraft(id: string): Promise<boolean> {
    const index = this.data.drafts.findIndex((d) => d.id === id);
    if (index === -1) return false;

    this.data.drafts.splice(index, 1);
    if (this.data.drafts.length === 0) {
      const nowIso = new Date().toISOString();
      const blank: Draft = {
        id: `draft-${crypto.randomUUID().slice(0, 8)}`,
        title: "Untitled Speech",
        content: "",
        createdAt: nowIso,
        updatedAt: nowIso,
        copiedFromId: null,
      };
      this.data.drafts.push(blank);
    }

    if (this.data.activeDraftId === id) {
      this.data.activeDraftId = this.data.drafts[0]!.id;
    }

    await this.persist();
    return true;
  }

  async selectDraft(id: string): Promise<Draft | null> {
    const found = this.data.drafts.find((d) => d.id === id);
    if (!found) return null;
    this.data.activeDraftId = found.id;
    await this.persist();
    return { ...found };
  }

  async updateDisplay(patch: DisplaySettingsPatch): Promise<DisplaySettings> {
    this.data.display = DisplaySettingsSchema.parse({
      ...this.data.display,
      ...patch,
    });
    await this.persist();
    return { ...this.data.display };
  }

  async setWordsPerMinute(wpm: number): Promise<number> {
    this.data.wordsPerMinute = clampWpm(wpm);
    await this.persist();
    return this.data.wordsPerMinute;
  }
}
