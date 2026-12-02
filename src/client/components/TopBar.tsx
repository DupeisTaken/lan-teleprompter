import {
  ArrowLeftRight,
  Monitor,
  QrCode,
  Radio,
  Wifi,
  WifiOff,
} from "lucide-react";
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
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950/95 px-4 py-2.5">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/40">
          <Radio className="h-4 w-4" />
        </div>
        <div>
          <h1 className="text-sm font-semibold tracking-tight text-zinc-100">
            LAN Teleprompter Studio
          </h1>
          <p className="hidden text-[11px] text-zinc-400 sm:block">
            Real-time multi-device teleprompter control over local network
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Connection Status Pill */}
        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
            status === "connected"
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
              : "border-amber-500/35 bg-amber-500/10 text-amber-300"
          }`}
        >
          {status === "connected" ? (
            <Wifi className="h-3 w-3" />
          ) : (
            <WifiOff className="h-3 w-3" />
          )}
          <span>
            {status === "connected"
              ? latencyMs !== null
                ? `LAN Live · ${latencyMs}ms`
                : "LAN Live"
              : "Reconnecting..."}
          </span>
        </div>

        {/* Swap Panel Sides */}
        <button
          type="button"
          onClick={onToggleSwapLayout}
          title={
            swapLayout
              ? "Place Control Panel on left, Preview on right"
              : "Swap Preview and Control Panel sides"
          }
          className="hidden items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 lg:inline-flex"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Swap Sides
        </button>

        {/* LAN Connect & QR Code */}
        <button
          type="button"
          onClick={onOpenLanConnect}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
        >
          <QrCode className="h-3.5 w-3.5" />
          <span>LAN Devices ({clientsCount})</span>
        </button>

        {/* Fullscreen Prompter Link */}
        <a
          href="/display"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
        >
          <Monitor className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Display View</span>
        </a>
      </div>
    </header>
  );
}
