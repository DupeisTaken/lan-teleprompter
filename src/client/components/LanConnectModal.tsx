import { Check, Copy, Monitor, Smartphone, X } from "lucide-react";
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
      width: 192,
      color: {
        dark: "#f4f4f6",
        light: "#0c0d10",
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
      // clipboard API may be unavailable on plain HTTP LAN origins
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lan-connect-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md overflow-hidden rounded-lg border border-[#2c303b] bg-[#111318] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#22252e] px-5 py-3.5">
          <div>
            <h2
              id="lan-connect-title"
              className="text-sm font-semibold text-zinc-100"
            >
              Connect LAN Devices
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Open on another device connected to the same local network.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close LAN connection panel"
            className="rounded p-1.5 text-zinc-400 transition hover:bg-[#1a1d26] hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Role Target Switcher */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setTargetView("studio")}
              className={`flex items-center justify-center gap-1.5 rounded border px-3 py-2 text-xs font-semibold transition ${
                targetView === "studio"
                  ? "border-zinc-200 bg-zinc-100 text-zinc-950"
                  : "border-[#262934] bg-[#15171d] text-zinc-300 hover:border-zinc-500"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Controller
            </button>
            <button
              type="button"
              onClick={() => setTargetView("display")}
              className={`flex items-center justify-center gap-1.5 rounded border px-3 py-2 text-xs font-semibold transition ${
                targetView === "display"
                  ? "border-zinc-200 bg-zinc-100 text-zinc-950"
                  : "border-[#262934] bg-[#15171d] text-zinc-300 hover:border-zinc-500"
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Display
            </button>
          </div>

          {/* Interface Picker */}
          {network && network.addresses.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {network.addresses.map((addr, idx) => (
                <button
                  key={`${addr.interfaceName}-${addr.address}`}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`rounded border px-2 py-1 font-mono text-[11px] transition ${
                    selectedIndex === idx
                      ? "border-zinc-200 bg-zinc-100 font-semibold text-zinc-950"
                      : "border-[#262934] bg-[#15171d] text-zinc-400 hover:border-zinc-500 hover:text-zinc-100"
                  }`}
                >
                  {addr.interfaceName}: {addr.address}
                </button>
              ))}
            </div>
          )}

          {/* QR Code & URL */}
          <div className="flex flex-col items-center rounded border border-[#22252e] bg-[#0c0d10] p-4">
            {qrSvg ? (
              <div
                className="overflow-hidden rounded border border-[#22252e] bg-[#0c0d10] p-2"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            ) : (
              <div className="flex h-[208px] w-[208px] items-center justify-center rounded border border-[#22252e] text-xs text-zinc-500">
                Generating QR...
              </div>
            )}

            <div className="mt-3 flex w-full items-center gap-1.5">
              <code className="min-w-0 flex-1 truncate rounded border border-[#262934] bg-[#111318] px-2.5 py-1.5 font-mono text-xs text-zinc-200">
                {targetUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 rounded border border-[#2a2d38] bg-[#171920] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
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
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
              Connected ({clients.length})
            </div>
            <div className="max-h-28 space-y-1 overflow-y-auto">
              {clients.map((client) => (
                <div
                  key={client.id}
                  className="flex items-center justify-between rounded border border-[#20232c] bg-[#0e1014] px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-zinc-200">
                    {client.name}
                  </span>
                  <span className="font-mono text-[10px] tracking-wider text-zinc-400 uppercase">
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
