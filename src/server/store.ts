import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  createStarterDrafts,
  createStarterSpeakers,
  DEFAULT_DISPLAY_SETTINGS,
} from "../shared/defaults.js";
import { clampWpm } from "../shared/pace.js";
import {
  CONFIG_EXPORT_FORMAT,
  CONFIG_SCHEMA_VERSION,
  DEFAULT_WPM,
  DisplaySettingsSchema,
  PersistedDataV1Schema,
  PersistedDataV2Schema,
  StudioConfigExportSchema,
  type DisplaySettings,
  type DisplaySettingsPatch,
  type Draft,
  type PersistedDataV2,
  type SpeakerProfile,
  type StudioConfigExport,
  type StudioConfigImport,
} from "../shared/protocol.js";

export type PersistedData = PersistedDataV2;

function cloneSpeaker(speaker: SpeakerProfile): SpeakerProfile {
  return {
    ...speaker,
    display: { ...speaker.display },
  };
}

function cloneDraft(draft: Draft): Draft {
  return { ...draft };
}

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

function normalizePersistedData(
  input: StudioConfigImport,
  nowIso = new Date().toISOString(),
): PersistedData {
  if (input.version === 1) {
    const defaultSpeaker: SpeakerProfile = {
      id: "speaker-default",
      name: "Default Speaker",
      wordsPerMinute: clampWpm(input.wordsPerMinute),
      display: DisplaySettingsSchema.parse(input.display),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const drafts = input.drafts.map((d) => ({
      ...d,
      copiedFromId: d.copiedFromId ?? null,
      speakerId: null,
    }));
    const hasActiveDraft = drafts.some((d) => d.id === input.activeDraftId);
    return {
      version: CONFIG_SCHEMA_VERSION,
      activeSpeakerId: defaultSpeaker.id,
      activeDraftId: hasActiveDraft ? input.activeDraftId : drafts[0]!.id,
      speakers: [defaultSpeaker],
      drafts,
    };
  }

  const speakers = input.speakers.map((speaker) => ({
    ...speaker,
    name: speaker.name.trim(),
    wordsPerMinute: clampWpm(speaker.wordsPerMinute),
    display: DisplaySettingsSchema.parse(speaker.display),
  }));
  const speakerIds = new Set(speakers.map((s) => s.id));
  const activeSpeakerId = speakerIds.has(input.activeSpeakerId)
    ? input.activeSpeakerId
    : speakers[0]!.id;

  const drafts = input.drafts.map((draft) => ({
    ...draft,
    copiedFromId: draft.copiedFromId ?? null,
    speakerId:
      draft.speakerId && speakerIds.has(draft.speakerId)
        ? draft.speakerId
        : null,
  }));
  const hasActiveDraft = drafts.some((d) => d.id === input.activeDraftId);

  return {
    version: CONFIG_SCHEMA_VERSION,
    activeSpeakerId,
    activeDraftId: hasActiveDraft ? input.activeDraftId : drafts[0]!.id,
    speakers,
    drafts,
  };
}

export class TeleprompterStore {
  private data: PersistedData;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {
    const nowIso = new Date().toISOString();
    const starters = createStarterDrafts(nowIso);
    const starterSpeakers = createStarterSpeakers(nowIso);
    this.data = {
      version: CONFIG_SCHEMA_VERSION,
      activeSpeakerId: starterSpeakers[0]!.id,
      activeDraftId: starters[0]!.id,
      speakers: starterSpeakers,
      drafts: starters,
    };
  }

  async load(): Promise<void> {
    try {
      const raw = await fs.readFile(this.filePath, "utf-8");
      const json: unknown = JSON.parse(raw);

      const parsedV2 = PersistedDataV2Schema.safeParse(json);
      if (parsedV2.success) {
        this.data = normalizePersistedData(parsedV2.data);
        return;
      }

      const parsedV1 = PersistedDataV1Schema.safeParse(json);
      if (parsedV1.success) {
        this.data = normalizePersistedData(parsedV1.data);
        await this.persist();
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

  private resolveSpeakerId(
    speakerId: string | null | undefined,
  ): string | null {
    if (!speakerId) return null;
    return this.data.speakers.some((s) => s.id === speakerId)
      ? speakerId
      : null;
  }

  private getActiveSpeakerRef(): SpeakerProfile {
    return (
      this.data.speakers.find((s) => s.id === this.data.activeSpeakerId) ??
      this.data.speakers[0]!
    );
  }

  getActiveDraftId(): string {
    return this.data.activeDraftId;
  }

  getActiveDraft(): Draft {
    return cloneDraft(
      this.data.drafts.find((d) => d.id === this.data.activeDraftId) ??
        this.data.drafts[0]!,
    );
  }

  listDrafts(): Draft[] {
    return this.data.drafts.map(cloneDraft);
  }

  getDraft(id: string): Draft | undefined {
    const found = this.data.drafts.find((d) => d.id === id);
    return found ? cloneDraft(found) : undefined;
  }

  getActiveSpeakerId(): string {
    return this.data.activeSpeakerId;
  }

  getActiveSpeaker(): SpeakerProfile {
    return cloneSpeaker(this.getActiveSpeakerRef());
  }

  listSpeakers(): SpeakerProfile[] {
    return this.data.speakers.map(cloneSpeaker);
  }

  getSpeaker(id: string): SpeakerProfile | undefined {
    const found = this.data.speakers.find((s) => s.id === id);
    return found ? cloneSpeaker(found) : undefined;
  }

  getDisplaySettings(): DisplaySettings {
    return { ...this.getActiveSpeakerRef().display };
  }

  getWordsPerMinute(): number {
    return this.getActiveSpeakerRef().wordsPerMinute;
  }

  async createSpeaker(input: {
    name: string;
    wordsPerMinute?: number;
    display?: DisplaySettingsPatch;
    copyFromSpeakerId?: string;
    selectImmediately?: boolean;
  }): Promise<SpeakerProfile> {
    const source = input.copyFromSpeakerId
      ? this.data.speakers.find((s) => s.id === input.copyFromSpeakerId)
      : undefined;

    const baseDisplay = source ? source.display : DEFAULT_DISPLAY_SETTINGS;
    const baseWpm = source ? source.wordsPerMinute : DEFAULT_WPM;

    const nowIso = new Date().toISOString();
    const speaker: SpeakerProfile = {
      id: `speaker-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name.trim(),
      wordsPerMinute: clampWpm(input.wordsPerMinute ?? baseWpm),
      display: DisplaySettingsSchema.parse({
        ...baseDisplay,
        ...(input.display ?? {}),
      }),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.data.speakers.push(speaker);
    if (input.selectImmediately !== false) {
      this.data.activeSpeakerId = speaker.id;
    }
    await this.persist();
    return cloneSpeaker(speaker);
  }

  async updateSpeaker(
    id: string,
    patch: {
      name?: string;
      wordsPerMinute?: number;
      display?: DisplaySettingsPatch;
    },
  ): Promise<SpeakerProfile | null> {
    const index = this.data.speakers.findIndex((s) => s.id === id);
    if (index === -1) return null;

    const current = this.data.speakers[index]!;
    const updated: SpeakerProfile = {
      ...current,
      name: patch.name !== undefined ? patch.name.trim() : current.name,
      wordsPerMinute:
        patch.wordsPerMinute !== undefined
          ? clampWpm(patch.wordsPerMinute)
          : current.wordsPerMinute,
      display:
        patch.display !== undefined
          ? DisplaySettingsSchema.parse({
              ...current.display,
              ...patch.display,
            })
          : { ...current.display },
      updatedAt: new Date().toISOString(),
    };

    this.data.speakers[index] = updated;
    await this.persist();
    return cloneSpeaker(updated);
  }

  async deleteSpeaker(id: string): Promise<boolean> {
    const index = this.data.speakers.findIndex((s) => s.id === id);
    if (index === -1) return false;

    this.data.speakers.splice(index, 1);
    for (const draft of this.data.drafts) {
      if (draft.speakerId === id) {
        draft.speakerId = null;
      }
    }

    if (this.data.speakers.length === 0) {
      const nowIso = new Date().toISOString();
      this.data.speakers.push({
        id: `speaker-${crypto.randomUUID().slice(0, 8)}`,
        name: "Default Speaker",
        wordsPerMinute: DEFAULT_WPM,
        display: { ...DEFAULT_DISPLAY_SETTINGS },
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    if (this.data.activeSpeakerId === id) {
      this.data.activeSpeakerId = this.data.speakers[0]!.id;
    }

    await this.persist();
    return true;
  }

  async selectSpeaker(id: string): Promise<SpeakerProfile | null> {
    const found = this.data.speakers.find((s) => s.id === id);
    if (!found) return null;
    this.data.activeSpeakerId = found.id;
    await this.persist();
    return cloneSpeaker(found);
  }

  async createDraft(input: {
    title: string;
    content: string;
    selectImmediately?: boolean;
    speakerId?: string | null;
  }): Promise<Draft> {
    const nowIso = new Date().toISOString();
    const resolvedSpeakerId = this.resolveSpeakerId(input.speakerId);
    const draft: Draft = {
      id: `draft-${crypto.randomUUID().slice(0, 8)}`,
      title: input.title.trim(),
      content: input.content,
      createdAt: nowIso,
      updatedAt: nowIso,
      copiedFromId: null,
      speakerId: resolvedSpeakerId,
    };
    this.data.drafts.unshift(draft);
    if (input.selectImmediately !== false) {
      this.data.activeDraftId = draft.id;
      if (resolvedSpeakerId) {
        this.data.activeSpeakerId = resolvedSpeakerId;
      }
    }
    await this.persist();
    return cloneDraft(draft);
  }

  async updateDraft(
    id: string,
    patch: { title?: string; content?: string; speakerId?: string | null },
  ): Promise<Draft | null> {
    const index = this.data.drafts.findIndex((d) => d.id === id);
    if (index === -1) return null;

    const current = this.data.drafts[index]!;
    const nextSpeakerId =
      patch.speakerId !== undefined
        ? this.resolveSpeakerId(patch.speakerId)
        : (current.speakerId ?? null);

    const updated: Draft = {
      ...current,
      title: patch.title !== undefined ? patch.title.trim() : current.title,
      content: patch.content !== undefined ? patch.content : current.content,
      speakerId: nextSpeakerId,
      updatedAt: new Date().toISOString(),
    };
    this.data.drafts[index] = updated;
    if (
      patch.speakerId !== undefined &&
      updated.id === this.data.activeDraftId &&
      nextSpeakerId
    ) {
      this.data.activeSpeakerId = nextSpeakerId;
    }
    await this.persist();
    return cloneDraft(updated);
  }

  async copyDraft(
    sourceId: string,
    options?: {
      title?: string;
      content?: string;
      selectImmediately?: boolean;
      speakerId?: string | null;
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

    const resolvedSpeakerId =
      options?.speakerId !== undefined
        ? this.resolveSpeakerId(options.speakerId)
        : this.resolveSpeakerId(source.speakerId);

    const nowIso = new Date().toISOString();
    const copy: Draft = {
      id: `draft-${crypto.randomUUID().slice(0, 8)}`,
      title,
      content: options?.content ?? source.content,
      createdAt: nowIso,
      updatedAt: nowIso,
      copiedFromId: source.id,
      speakerId: resolvedSpeakerId,
    };

    const sourceIndex = this.data.drafts.findIndex((d) => d.id === sourceId);
    this.data.drafts.splice(sourceIndex + 1, 0, copy);
    if (options?.selectImmediately !== false) {
      this.data.activeDraftId = copy.id;
      if (resolvedSpeakerId) {
        this.data.activeSpeakerId = resolvedSpeakerId;
      }
    }
    await this.persist();
    return cloneDraft(copy);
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
        speakerId: null,
      };
      this.data.drafts.push(blank);
    }

    if (this.data.activeDraftId === id) {
      const nextActive = this.data.drafts[0]!;
      this.data.activeDraftId = nextActive.id;
      if (nextActive.speakerId && this.resolveSpeakerId(nextActive.speakerId)) {
        this.data.activeSpeakerId = nextActive.speakerId;
      }
    }

    await this.persist();
    return true;
  }

  async selectDraft(id: string): Promise<Draft | null> {
    const found = this.data.drafts.find((d) => d.id === id);
    if (!found) return null;
    this.data.activeDraftId = found.id;
    if (found.speakerId && this.resolveSpeakerId(found.speakerId)) {
      this.data.activeSpeakerId = found.speakerId;
    }
    await this.persist();
    return cloneDraft(found);
  }

  async updateDisplay(patch: DisplaySettingsPatch): Promise<DisplaySettings> {
    const speaker = this.getActiveSpeakerRef();
    speaker.display = DisplaySettingsSchema.parse({
      ...speaker.display,
      ...patch,
    });
    speaker.updatedAt = new Date().toISOString();
    await this.persist();
    return { ...speaker.display };
  }

  async setWordsPerMinute(wpm: number): Promise<number> {
    const speaker = this.getActiveSpeakerRef();
    speaker.wordsPerMinute = clampWpm(wpm);
    speaker.updatedAt = new Date().toISOString();
    await this.persist();
    return speaker.wordsPerMinute;
  }

  exportConfig(): StudioConfigExport {
    return StudioConfigExportSchema.parse({
      format: CONFIG_EXPORT_FORMAT,
      version: CONFIG_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      activeSpeakerId: this.data.activeSpeakerId,
      activeDraftId: this.data.activeDraftId,
      speakers: this.listSpeakers(),
      drafts: this.listDrafts(),
    });
  }

  async importConfig(input: StudioConfigImport): Promise<void> {
    this.data = normalizePersistedData(input);
    await this.persist();
  }
}
