import { DEFAULT_LINES_PER_SCREEN } from "./display.js";
import {
  DEFAULT_WPM,
  type DisplaySettings,
  type Draft,
  type PlaybackState,
  type SpeakerProfile,
} from "./protocol.js";

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  linesPerScreen: DEFAULT_LINES_PER_SCREEN,
  lineHeight: 1.35,
  horizontalPaddingPct: 5,
  fadeDepthPct: 18,
  mirrorHorizontal: false,
  mirrorVertical: false,
  showReadingGuide: true,
  readingGuideOffsetPct: 36,
  theme: "studio-dark",
  fontFamily: "system-sans",
  textDirection: "auto",
  aspectRatio: "16:9",
  customAspectWidth: 16,
  customAspectHeight: 9,
};

export function createDefaultPlaybackState(nowMs: number): PlaybackState {
  return {
    isPlaying: false,
    manualMode: false,
    wordsPerMinute: DEFAULT_WPM,
    anchorProgress: 0,
    anchorServerTimeMs: nowMs,
    scrollRevision: 0,
  };
}

export function createStarterSpeakers(nowIso: string): SpeakerProfile[] {
  return [
    {
      id: "speaker-default",
      name: "Default Speaker",
      wordsPerMinute: DEFAULT_WPM,
      display: { ...DEFAULT_DISPLAY_SETTINGS },
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export const CALIBRATION_PASSAGES = [
  {
    id: "keynote-standard",
    label: "Keynote Delivery (Standard English)",
    text: "Good morning everyone, and thank you for joining us today. Before we dive into the details, I want to pause and appreciate how far this team has come over the past twelve months. Every milestone on this roadmap began as a quiet question in a hallway conversation, followed by weeks of careful testing and honest feedback. Today, we are ready to share what we built, explain why it matters, and show you how these tools save hours every week.",
  },
  {
    id: "technical-dense",
    label: "Technical Briefing (Longer Vocabulary)",
    text: "Implementing deterministic synchronization across heterogeneous local-area networks requires architectural discipline. Rather than broadcasting high-frequency positional telemetry, the coordinator distributes lightweight chronological anchors whenever articulation parameters change. Subordinate presentation displays independently interpolate rendering trajectories while accommodating multilingual typography, polysyllabic terminology, and punctuation-calibrated respiration intervals.",
  },
  {
    id: "multilingual-cjk",
    label: "Bilingual / CJK Sample (中文 + English)",
    text: "大家好，欢迎来到今晚的分享会。在正式开始之前，请先放慢呼吸，以自然、平稳的语速朗读这段测试文字。不同语言的字词长度与停顿节奏各不相同，系统会根据音节密度与标点停顿自动校准滚动速度。Whether you switch between Mandarin, Japanese, Korean, or English mid-presentation, the pace engine keeps every line steady and readable.",
  },
] as const;

export function createStarterDrafts(nowIso: string): Draft[] {
  return [
    {
      id: "draft-welcome",
      title: "Keynote Opener — Main Stage",
      content: `Good evening everyone, and welcome to tonight's showcase.

Take a slow breath before starting this next paragraph. Look directly into the lens and keep your voice steady and conversational.

Over the past year, we asked a simple question: what would happen if presenting on stage or on camera felt effortless, no matter which device you have in your hand?

With LAN Teleprompter, any phone, tablet, or laptop on your local Wi-Fi becomes an instant remote controller or dedicated fullscreen display.

You can adjust scrolling speed in real time, switch into manual scroll mode for unscripted moments, and save separate copies of your speech drafts as your talk evolves.

Before going live, open Pace Test on the left to measure your natural speaking rhythm with word-length and pause calibration. One click applies your speed across every screen in the room.

Thank you for being here tonight. Let's get started.`,
      createdAt: nowIso,
      updatedAt: nowIso,
      copiedFromId: null,
      speakerId: null,
    },
    {
      id: "draft-product-demo",
      title: "Product Walkthrough — 2 Min Cut",
      content: `Welcome back. In the next two minutes, we will walk through three tools built for live stage and studio recordings.

First, notice the subtle fade along the top and bottom edges of the prompter canvas. Side anchors mark the active reading line cleanly without obscuring the text.

Second, you can edit your script live and save named copies at any time, keeping your rehearsal versions intact.

Finally, open LAN Devices in the header to scan the QR code from a tablet or phone. Your display and remote stay locked in sync across the local network.

Thanks for watching.`,
      createdAt: nowIso,
      updatedAt: nowIso,
      copiedFromId: null,
      speakerId: null,
    },
  ];
}
