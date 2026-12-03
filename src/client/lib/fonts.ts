import type { FontFamily } from "../../shared/protocol.js";

export interface FontOption {
  id: FontFamily;
  label: string;
  cssFamily: string;
  weight: number;
  letterSpacing: string;
  note: string;
}

export const FONT_OPTIONS: readonly FontOption[] = [
  {
    id: "system-sans",
    label: "IBM Plex Sans",
    cssFamily: "var(--font-prompter-sans)",
    weight: 500,
    letterSpacing: "0em",
    note: "Broadcast default · Latin, Cyrillic, Greek, CJK",
  },
  {
    id: "hyperlegible",
    label: "Atkinson Hyperlegible",
    cssFamily: "var(--font-prompter-hyperlegible)",
    weight: 500,
    letterSpacing: "0.005em",
    note: "Distance legibility · distinct I / l / 1",
  },
  {
    id: "cjk-sans",
    label: "CJK Optical",
    cssFamily: "var(--font-prompter-cjk)",
    weight: 500,
    letterSpacing: "0.02em",
    note: "中文 · 日本語 · 한국어 priority",
  },
  {
    id: "editorial-serif",
    label: "Source Serif 4",
    cssFamily: "var(--font-prompter-serif)",
    weight: 400,
    letterSpacing: "0em",
    note: "Editorial speeches & long-form reading",
  },
  {
    id: "mono-cue",
    label: "IBM Plex Mono",
    cssFamily: "var(--font-prompter-mono)",
    weight: 500,
    letterSpacing: "-0.01em",
    note: "Technical briefings & cue sheets",
  },
] as const;

export function getFontOption(fontFamily: FontFamily): FontOption {
  return (
    FONT_OPTIONS.find((item) => item.id === fontFamily) ?? FONT_OPTIONS[0]!
  );
}

export function getFontCssFamily(fontFamily: FontFamily): string {
  return getFontOption(fontFamily).cssFamily;
}
