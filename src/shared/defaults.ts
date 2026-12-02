import type { DisplaySettings, Draft, PlaybackState } from "./protocol.js";

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  fontSizePx: 48,
  lineHeight: 1.5,
  horizontalPaddingPct: 10,
  fadeDepthPct: 28,
  mirrorHorizontal: false,
  mirrorVertical: false,
  showReadingGuide: true,
  readingGuideOffsetPct: 36,
  theme: "studio-dark",
};

export function createDefaultPlaybackState(nowMs: number): PlaybackState {
  return {
    isPlaying: false,
    manualMode: false,
    wordsPerMinute: 135,
    anchorProgress: 0,
    anchorServerTimeMs: nowMs,
    scrollRevision: 0,
  };
}

export const CALIBRATION_PASSAGES = [
  {
    id: "keynote-standard",
    label: "Keynote Delivery (82 words)",
    text: "Good morning everyone, and thank you for joining us today. Before we dive into the details, I want to pause and appreciate how far this team has come over the past twelve months. Every milestone on this roadmap began as a quiet question in a hallway conversation, followed by weeks of careful testing and honest feedback. Today, we are ready to share what we built, explain why it matters, and show you how these tools can save hours of effort every single week.",
  },
  {
    id: "technical-briefing",
    label: "Technical Briefing (76 words)",
    text: "When designing real-time systems across a local network, consistency matters just as much as raw speed. Rather than flooding every connected device with constant position updates, the host broadcasts a lightweight timing anchor whenever playback starts, pauses, or shifts pace. Each display then interpolates frames locally at sixty frames per second. The result is smooth, predictable motion across phones, tablets, and studio monitors without jitter, even on busy conference Wi-Fi networks.",
  },
  {
    id: "conversational-vlog",
    label: "Conversational Story (74 words)",
    text: "Here is something most people do not realize until they step in front of a camera for the first time: reading out loud at your natural speaking rhythm feels much slower in your head than it sounds to an audience. Take a breath at every comma, let important ideas land for a half second, and keep your eyes relaxed on the center band. A calm pace always sounds more confident than rushing through the script.",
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

With LAN Teleprompter Studio, any phone, tablet, or laptop on your local Wi-Fi becomes an instant remote controller or dedicated fullscreen display.

You can adjust scrolling speed in real time, switch into manual scroll mode for unscripted moments, and save separate copies of your speech drafts as your talk evolves.

Before going live, open the Read Testing box on the left to measure your natural speaking pace in words per minute. One click applies your calibrated speed to every screen in the room.

Thank you for being here tonight. Let's get started.`,
      createdAt: nowIso,
      updatedAt: nowIso,
      copiedFromId: null,
    },
    {
      id: "draft-product-demo",
      title: "Product Walkthrough — 2 Min Cut",
      content: `Welcome back! In the next two minutes, I will walk you through three updates designed to make live recordings smoother.

First, notice the subtle fade along the top and bottom edges of the teleprompter canvas. Your eyes stay anchored right in the active reading band without getting distracted by lines entering or leaving the screen.

Second, you can edit your script live and save named copies at any time, so your rehearsal backup is never overwritten.

Finally, open the LAN Connect modal in the top bar to scan the QR code from a tablet or phone. Your display and remote stay locked in sync across the local network.

Thanks for watching, and let us know what you would like to see next.`,
      createdAt: nowIso,
      updatedAt: nowIso,
      copiedFromId: null,
    },
  ];
}
