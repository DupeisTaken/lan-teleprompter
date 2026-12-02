import type { FontFamily } from "../../shared/protocol.js";

export interface FontOption {
  id: FontFamily;
  label: string;
  shortLabel: string;
  cssFamily: string;
  note: string;
}

export const FONT_OPTIONS: readonly FontOption[] = [
  {
    id: "system-sans",
    label: "Universal Sans",
    shortLabel: "Universal",
    cssFamily: "var(--font-prompter-sans)",
    note: "Latin, Cyrillic, CJK, Arabic, Indic",
  },
  {
    id: "cjk-sans",
    label: "CJK Optical",
    shortLabel: "CJK",
    cssFamily: "var(--font-prompter-cjk)",
    note: "中文 · 日本語 · 한국어 priority",
  },
  {
    id: "editorial-serif",
    label: "Editorial Serif",
    shortLabel: "Serif",
    cssFamily: "var(--font-prompter-serif)",
    note: "Formal speeches & literary scripts",
  },
  {
    id: "mono-cue",
    label: "Script Mono",
    shortLabel: "Mono",
    cssFamily: "var(--font-prompter-mono)",
    note: "Technical briefings & cue sheets",
  },
] as const;

export function getFontCssFamily(fontFamily: FontFamily): string {
  return (
    FONT_OPTIONS.find((item) => item.id === fontFamily)?.cssFamily ??
    "var(--font-prompter-sans)"
  );
}
