import {
  REFERENCE_STAGE_HEIGHT,
  clampLinesPerScreen,
  computeMinLinesPerScreen,
  computeScrollStepProgress,
} from "../../shared/display.js";
import type { DisplaySettings } from "../../shared/protocol.js";

export interface EnterNavigationAction {
  unit: "line" | "screen";
  direction: 1 | -1;
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object" || !("tagName" in target)) {
    return false;
  }
  const el = target as HTMLElement;
  const tag = el.tagName?.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") {
    return true;
  }
  if (el.isContentEditable) {
    return true;
  }
  const editableAncestor =
    typeof el.closest === "function" ? el.closest("[contenteditable]") : null;
  if (
    editableAncestor &&
    editableAncestor.getAttribute("contenteditable")?.toLowerCase() !== "false"
  ) {
    return true;
  }
  return false;
}

export function resolveEnterNavigation(event: {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
}): EnterNavigationAction | null {
  if (event.defaultPrevented || event.isComposing || event.altKey) {
    return null;
  }
  const isEnter =
    event.key === "Enter" ||
    event.code === "Enter" ||
    event.code === "NumpadEnter";
  if (!isEnter) {
    return null;
  }

  return {
    unit: event.ctrlKey || event.metaKey ? "screen" : "line",
    direction: event.shiftKey ? -1 : 1,
  };
}

export function handleTeleprompterEnterKey(
  event: KeyboardEvent,
  options: {
    display: DisplaySettings;
    textHeightPx: number;
    onNudge: (deltaProgress: number) => void;
  },
): boolean {
  const nav = resolveEnterNavigation(event);
  if (!nav) {
    return false;
  }

  event.preventDefault();
  if (nav.unit === "screen" && event.repeat) {
    return true;
  }

  const effectiveLinesPerScreen = clampLinesPerScreen(
    options.display.linesPerScreen,
    computeMinLinesPerScreen(options.display),
  );
  const steps = computeScrollStepProgress({
    stageHeightPx: REFERENCE_STAGE_HEIGHT,
    linesPerScreen: effectiveLinesPerScreen,
    lineHeight: options.display.lineHeight,
    textHeightPx: options.textHeightPx,
  });
  const delta =
    nav.unit === "screen" ? steps.screenDeltaProgress : steps.lineDeltaProgress;
  options.onNudge(delta * nav.direction);
  return true;
}
