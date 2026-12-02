import { ArrowLeftRight, Monitor, QrCode } from "lucide-react";
import type { ConnectionStatus } from "../hooks/useTeleprompterClient.js";

export interface TopBarProps {
  status: ConnectionStatus;
  latencyMs: number | null;
  clientsCount: number;
  swapLayout: boolean;
  onToggleSwapLayout: () => void;
  onOpenLanConnect: () => void;
}

export function TopBar({
  status,
  latencyMs,
  clientsCount,
  swapLayout,
  onToggleSwapLayout,
  onOpenLanConnect,
}: TopBarProps) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#22252e] bg-[#0e1014] px-4">
      <div className="flex items-center gap-3">
        <span className="h-2.5 w-2.5 rounded-[2px] bg-zinc-100" />
        <h1 className="text-sm font-semibold tracking-tight text-zinc-100">
          LAN Teleprompter
        </h1>
        <span className="hidden h-3.5 w-px bg-[#262934] sm:inline-block" />
        <div className="hidden items-center gap-1.5 font-mono text-[11px] text-zinc-400 sm:inline-flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              status === "connected" ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
          <span>
            {status === "connected"
              ? latencyMs !== null
                ? `Connected · ${latencyMs}ms`
                : "Connected"
              : "Reconnecting"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleSwapLayout}
          title={
            swapLayout
              ? "Move controls left, preview right"
              : "Swap preview and control sides"
          }
          className="hidden items-center gap-1.5 rounded border border-[#262934] bg-[#15171d] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white lg:inline-flex"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Swap
        </button>

        <button
          type="button"
          onClick={onOpenLanConnect}
          className="inline-flex items-center gap-1.5 rounded border border-[#262934] bg-[#15171d] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
        >
          <QrCode className="h-3.5 w-3.5 text-zinc-400" />
          <span>LAN ({clientsCount})</span>
        </button>

        <a
          href="/display"
          className="inline-flex items-center gap-1.5 rounded bg-zinc-100 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
        >
          <Monitor className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Display</span>
        </a>
      </div>
    </header>
  );
}
