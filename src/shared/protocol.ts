import { z } from "zod";
import {
  ASPECT_RATIO_VALUES,
  MAX_CUSTOM_ASPECT,
  MAX_HORIZONTAL_PADDING_PCT,
  MAX_LINE_HEIGHT,
  MAX_LINES_PER_SCREEN,
  MIN_CUSTOM_ASPECT,
  MIN_HORIZONTAL_PADDING_PCT,
  MIN_LINE_HEIGHT,
  MIN_LINES_PER_SCREEN,
  computeMinLinesPerScreen,
  legacyFontSizePxToLinesPerScreen,
} from "./display.js";

export const MIN_WPM = 40;
export const MAX_WPM = 320;
export const DEFAULT_WPM = 135;
export const MIN_FADE_DEPTH_PCT = 0;
export const MAX_FADE_DEPTH_PCT = 42;
export const CONFIG_EXPORT_FORMAT = "lan-teleprompter-config" as const;
export const CONFIG_SCHEMA_VERSION = 2 as const;

export const DraftSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(160),
  content: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  copiedFromId: z.string().nullable().optional(),
  speakerId: z.string().min(1).nullable().optional(),
});

export type Draft = z.infer<typeof DraftSchema>;

export const DisplayThemeSchema = z.enum([
  "studio-dark",
  "paper-light",
  "amber-contrast",
]);

export type DisplayTheme = z.infer<typeof DisplayThemeSchema>;

export const FontFamilySchema = z.enum([
  "system-sans",
  "hyperlegible",
  "cjk-sans",
  "editorial-serif",
  "mono-cue",
]);

export type FontFamily = z.infer<typeof FontFamilySchema>;

export const TextDirectionSchema = z.enum(["auto", "ltr", "rtl"]);

export type TextDirection = z.infer<typeof TextDirectionSchema>;

export const AspectRatioSchema = z.enum(ASPECT_RATIO_VALUES);

export type AspectRatio = z.infer<typeof AspectRatioSchema>;

function migrateLegacyDisplaySettings(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return raw;
  }
  const obj = raw as Record<string, unknown>;
  if (
    obj.linesPerScreen === undefined &&
    typeof obj.fontSizePx === "number" &&
    Number.isFinite(obj.fontSizePx)
  ) {
    const lineHeight =
      typeof obj.lineHeight === "number" && Number.isFinite(obj.lineHeight)
        ? obj.lineHeight
        : 1.55;
    return {
      ...obj,
      linesPerScreen: legacyFontSizePxToLinesPerScreen(
        obj.fontSizePx,
        lineHeight,
      ),
    };
  }
  return raw;
}

const DisplaySettingsBaseSchema = z.object({
  linesPerScreen: z
    .number()
    .min(MIN_LINES_PER_SCREEN)
    .max(MAX_LINES_PER_SCREEN),
  lineHeight: z.number().min(MIN_LINE_HEIGHT).max(MAX_LINE_HEIGHT),
  horizontalPaddingPct: z
    .number()
    .min(MIN_HORIZONTAL_PADDING_PCT)
    .max(MAX_HORIZONTAL_PADDING_PCT),
  fadeDepthPct: z.number().min(MIN_FADE_DEPTH_PCT).max(MAX_FADE_DEPTH_PCT),
  mirrorHorizontal: z.boolean(),
  mirrorVertical: z.boolean(),
  showReadingGuide: z.boolean(),
  readingGuideOffsetPct: z.number().min(20).max(55),
  theme: DisplayThemeSchema,
  fontFamily: FontFamilySchema.default("system-sans"),
  textDirection: TextDirectionSchema.default("auto"),
  aspectRatio: AspectRatioSchema.default("16:9"),
  customAspectWidth: z
    .number()
    .min(MIN_CUSTOM_ASPECT)
    .max(MAX_CUSTOM_ASPECT)
    .default(16),
  customAspectHeight: z
    .number()
    .min(MIN_CUSTOM_ASPECT)
    .max(MAX_CUSTOM_ASPECT)
    .default(9),
});

export const DisplaySettingsSchema = z
  .preprocess(migrateLegacyDisplaySettings, DisplaySettingsBaseSchema)
  .transform((settings) => {
    const minLines = computeMinLinesPerScreen(settings);
    if (settings.linesPerScreen >= minLines) {
      return settings;
    }
    return {
      ...settings,
      linesPerScreen: minLines,
    };
  });

export type DisplaySettings = z.infer<typeof DisplaySettingsBaseSchema>;

export const DisplaySettingsPatchSchema = DisplaySettingsBaseSchema.partial();

export type DisplaySettingsPatch = z.infer<typeof DisplaySettingsPatchSchema>;

export const SpeakerProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  wordsPerMinute: z.number().min(MIN_WPM).max(MAX_WPM),
  display: DisplaySettingsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type SpeakerProfile = z.infer<typeof SpeakerProfileSchema>;

export const PlaybackStateSchema = z.object({
  isPlaying: z.boolean(),
  manualMode: z.boolean(),
  wordsPerMinute: z.number().min(MIN_WPM).max(MAX_WPM),
  anchorProgress: z.number().min(0).max(1),
  anchorServerTimeMs: z.number(),
  scrollRevision: z.number().int().nonnegative(),
});

export type PlaybackState = z.infer<typeof PlaybackStateSchema>;

export const ClientRoleSchema = z.enum(["controller", "display"]);
export type ClientRole = z.infer<typeof ClientRoleSchema>;

export const ConnectedClientSchema = z.object({
  id: z.string(),
  role: ClientRoleSchema,
  name: z.string(),
  connectedAt: z.string(),
});

export type ConnectedClient = z.infer<typeof ConnectedClientSchema>;

export const TeleprompterSnapshotSchema = z.object({
  activeDraftId: z.string(),
  activeSpeakerId: z.string(),
  liveTitle: z.string(),
  liveContent: z.string(),
  drafts: z.array(DraftSchema),
  speakers: z.array(SpeakerProfileSchema).min(1),
  playback: PlaybackStateSchema,
  display: DisplaySettingsSchema,
  clients: z.array(ConnectedClientSchema),
  serverTimeMs: z.number(),
});

export type TeleprompterSnapshot = z.infer<typeof TeleprompterSnapshotSchema>;

export const CreateDraftInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  content: z.string().default(""),
  selectImmediately: z.boolean().optional(),
  speakerId: z.string().min(1).nullable().optional(),
});

export const UpdateDraftInputSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().optional(),
  speakerId: z.string().min(1).nullable().optional(),
});

export const CopyDraftInputSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().optional(),
  selectImmediately: z.boolean().optional(),
  speakerId: z.string().min(1).nullable().optional(),
});

export const CreateSpeakerInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  wordsPerMinute: z.number().min(MIN_WPM).max(MAX_WPM).optional(),
  display: DisplaySettingsPatchSchema.optional(),
  copyFromSpeakerId: z.string().min(1).optional(),
  selectImmediately: z.boolean().optional(),
});

export const UpdateSpeakerInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  wordsPerMinute: z.number().min(MIN_WPM).max(MAX_WPM).optional(),
  display: DisplaySettingsPatchSchema.optional(),
});

function hasUniqueIds(items: ReadonlyArray<{ id: string }>): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

export const PersistedDataV1Schema = z
  .object({
    version: z.literal(1),
    activeDraftId: z.string().min(1),
    drafts: z.array(DraftSchema).min(1),
    display: DisplaySettingsSchema,
    wordsPerMinute: z.number().min(MIN_WPM).max(MAX_WPM),
  })
  .refine((data) => hasUniqueIds(data.drafts), {
    message: "Draft IDs must be unique",
    path: ["drafts"],
  });

export type PersistedDataV1 = z.infer<typeof PersistedDataV1Schema>;

export const PersistedDataV2Schema = z
  .object({
    version: z.literal(CONFIG_SCHEMA_VERSION),
    activeSpeakerId: z.string().min(1),
    activeDraftId: z.string().min(1),
    speakers: z.array(SpeakerProfileSchema).min(1),
    drafts: z.array(DraftSchema).min(1),
  })
  .refine((data) => hasUniqueIds(data.speakers), {
    message: "Speaker IDs must be unique",
    path: ["speakers"],
  })
  .refine((data) => hasUniqueIds(data.drafts), {
    message: "Draft IDs must be unique",
    path: ["drafts"],
  });

export type PersistedDataV2 = z.infer<typeof PersistedDataV2Schema>;

export const StudioConfigExportSchema = z
  .object({
    format: z.literal(CONFIG_EXPORT_FORMAT),
    version: z.literal(CONFIG_SCHEMA_VERSION),
    exportedAt: z.string(),
    activeSpeakerId: z.string().min(1),
    activeDraftId: z.string().min(1),
    speakers: z.array(SpeakerProfileSchema).min(1),
    drafts: z.array(DraftSchema).min(1),
  })
  .refine((data) => hasUniqueIds(data.speakers), {
    message: "Speaker IDs must be unique",
    path: ["speakers"],
  })
  .refine((data) => hasUniqueIds(data.drafts), {
    message: "Draft IDs must be unique",
    path: ["drafts"],
  });

export type StudioConfigExport = z.infer<typeof StudioConfigExportSchema>;

export const StudioConfigImportSchema = z.union([
  StudioConfigExportSchema,
  PersistedDataV2Schema,
  PersistedDataV1Schema,
]);

export type StudioConfigImport = z.infer<typeof StudioConfigImportSchema>;

export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("hello"),
    role: ClientRoleSchema,
    name: z.string().trim().min(1).max(60).optional(),
  }),
  z.object({
    type: z.literal("ping"),
    clientSentAtMs: z.number(),
  }),
  z.object({
    type: z.literal("playback:set"),
    isPlaying: z.boolean().optional(),
    manualMode: z.boolean().optional(),
    wordsPerMinute: z.number().min(MIN_WPM).max(MAX_WPM).optional(),
  }),
  z.object({
    type: z.literal("playback:seek"),
    progress: z.number().min(0).max(1),
    pauseIfPlaying: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("playback:nudge"),
    deltaProgress: z.number().min(-1).max(1),
  }),
  z.object({
    type: z.literal("playback:reset"),
  }),
  z.object({
    type: z.literal("display:update"),
    patch: DisplaySettingsPatchSchema,
  }),
  z.object({
    type: z.literal("script:live-update"),
    draftId: z.string().min(1),
    title: z.string().max(160),
    content: z.string(),
  }),
  z.object({
    type: z.literal("draft:select"),
    draftId: z.string().min(1),
    resetScroll: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("speaker:select"),
    speakerId: z.string().min(1),
  }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const ServerMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("state:snapshot"),
    snapshot: TeleprompterSnapshotSchema,
  }),
  z.object({
    type: z.literal("pong"),
    clientSentAtMs: z.number(),
    serverTimeMs: z.number(),
  }),
  z.object({
    type: z.literal("error"),
    message: z.string(),
  }),
]);

export type ServerMessage = z.infer<typeof ServerMessageSchema>;

export interface NetworkAddressInfo {
  interfaceName: string;
  address: string;
  studioUrl: string;
  displayUrl: string;
}

export interface NetworkInfoResponse {
  port: number;
  hostname: string;
  addresses: NetworkAddressInfo[];
}
