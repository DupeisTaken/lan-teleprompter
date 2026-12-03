import {
  ArrowLeftRight,
  Check,
  Download,
  Monitor,
  QrCode,
  Upload,
} from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import type { StudioConfigExport } from "../../shared/protocol.js";
import type { ConnectionStatus } from "../hooks/useTeleprompterClient.js";

export interface TopBarProps {
  status: ConnectionStatus;
  latencyMs: number | null;
  clientsCount: number;
  swapLayout: boolean;
  onToggleSwapLayout: () => void;
  onOpenLanConnect: () => void;
  onExportConfig: () => Promise<StudioConfigExport>;
  onImportConfig: (config: unknown) => Promise<void>;
  onConfigError: (message: string | null) => void;
}

export function TopBar({
  status,
  latencyMs,
  clientsCount,
  swapLayout,
  onToggleSwapLayout,
  onOpenLanConnect,
  onExportConfig,
  onImportConfig,
  onConfigError,
}: TopBarProps) {
  const [busy, setBusy] = useState(false);
  const [statusBadge, setStatusBadge] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const flashBadge = (label: string) => {
    setStatusBadge(label);
    window.setTimeout(() => {
      setStatusBadge((prev) => (prev === label ? null : prev));
    }, 2400);
  };

  const handleExport = async () => {
    setBusy(true);
    onConfigError(null);
    try {
      const exported = await onExportConfig();
      const dateStamp = exported.exportedAt.slice(0, 10);
      const blob = new Blob([JSON.stringify(exported, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `lan-teleprompter-config-${dateStamp}.json`;
      link.click();
      URL.revokeObjectURL(url);
      flashBadge("Exported");
    } catch (error) {
      onConfigError(
        error instanceof Error
          ? error.message
          : "Failed to export studio configuration",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    onConfigError(null);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("Configuration file is not valid JSON");
      }
      await onImportConfig(parsed);
      flashBadge("Imported");
    } catch (error) {
      onConfigError(
        error instanceof Error
          ? error.message
          : "Failed to import studio configuration",
      );
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  };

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
        {statusBadge && (
          <span className="hidden items-center gap-1 font-mono text-[11px] text-emerald-400 md:inline-flex">
            <Check className="h-3 w-3" />
            {statusBadge}
          </span>
        )}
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
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          title="Import studio configuration (.json)"
          aria-label="Import configuration"
          className="inline-flex items-center gap-1.5 rounded border border-[#262934] bg-[#15171d] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden md:inline">Import</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          aria-label="Import configuration file"
          onChange={(e) => void handleImportFile(e)}
          className="hidden"
        />

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExport()}
          title="Export all studio configuration (speakers, pace, fonts, formatting, and drafts) to JSON"
          aria-label="Export configuration"
          className="inline-flex items-center gap-1.5 rounded border border-[#262934] bg-[#15171d] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden sm:inline">Export Config</span>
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
