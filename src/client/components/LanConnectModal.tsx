import { Check, Copy, Monitor, Smartphone, Wifi, X } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type {
  ConnectedClient,
  NetworkInfoResponse,
} from "../../shared/protocol.js";
import { fetchNetworkInfo } from "../lib/api.js";

export interface LanConnectModalProps {
  open: boolean;
  clients: ConnectedClient[];
  onClose: () => void;
}

export function LanConnectModal({
  open,
  clients,
  onClose,
}: LanConnectModalProps) {
  const [network, setNetwork] = useState<NetworkInfoResponse | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [targetView, setTargetView] = useState<"studio" | "display">("studio");
  const [qrSvg, setQrSvg] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    void fetchNetworkInfo()
      .then((info) => {
        setNetwork(info);
        setSelectedIndex(0);
      })
      .catch(() => undefined);
  }, [open]);

  const currentOrigin =
    typeof window !== "undefined" ? window.location.origin : "";
  const selectedAddr = network?.addresses[selectedIndex];
  const targetUrl = selectedAddr
    ? targetView === "display"
      ? selectedAddr.displayUrl
      : selectedAddr.studioUrl
    : targetView === "display"
      ? `${currentOrigin}/display`
      : `${currentOrigin}/`;

  useEffect(() => {
    if (!open || !targetUrl) return;
    let cancelled = false;
    void QRCode.toString(targetUrl, {
      type: "svg",
      margin: 1,
      width: 196,
      color: {
        dark: "#f4f4f5",
        light: "#09090b",
      },
    })
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [open, targetUrl]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard API may be unavailable over non-HTTPS origins
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lan-connect-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/35">
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="lan-connect-title"
                className="text-base font-semibold text-zinc-100"
              >
                Connect LAN Devices
              </h2>
              <p className="text-xs text-zinc-400">
                Scan or open on any phone, tablet, or screen on the same Wi-Fi.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close LAN connection panel"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Role Target Switcher */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTargetView("studio")}
              className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                targetView === "studio"
                  ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Smartphone className="h-4 w-4" />
              Remote Controller
            </button>
            <button
              type="button"
              onClick={() => setTargetView("display")}
              className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                targetView === "display"
                  ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Monitor className="h-4 w-4" />
              Fullscreen Display
            </button>
          </div>

          {/* Network Interface Picker */}
          {network && network.addresses.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {network.addresses.map((addr, idx) => (
                <button
                  key={`${addr.interfaceName}-${addr.address}`}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                    selectedIndex === idx
                      ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {addr.interfaceName}: {addr.address}
                </button>
              ))}
            </div>
          )}

          {/* QR Code & URL */}
          <div className="flex flex-col items-center rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            {qrSvg ? (
              <div
                className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 p-2"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            ) : (
              <div className="flex h-[212px] w-[212px] items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-500">
                Generating QR...
              </div>
            )}

            <div className="mt-3 flex w-full items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-sky-300">
                {targetUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Connected Devices */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-400">
              Connected Devices ({clients.length})
            </div>
            <div className="max-h-32 space-y-1.5 overflow-y-auto">
              {clients.map((client) => (
                <div
                  key={client.id}
                  className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-900/60 px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-zinc-200">
                    {client.name}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      client.role === "display"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    {client.role}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
