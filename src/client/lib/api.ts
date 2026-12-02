import type {
  Draft,
  NetworkInfoResponse,
  TeleprompterSnapshot,
} from "../../shared/protocol.js";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // ignore json parse error on non-json responses
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export function fetchInitialState(): Promise<TeleprompterSnapshot> {
  return requestJson<TeleprompterSnapshot>("/api/state");
}

export function fetchNetworkInfo(): Promise<NetworkInfoResponse> {
  return requestJson<NetworkInfoResponse>("/api/network");
}

export function createDraftApi(input: {
  title: string;
  content: string;
  selectImmediately?: boolean;
}): Promise<{ draft: Draft; snapshot: TeleprompterSnapshot }> {
  return requestJson("/api/drafts", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateDraftApi(
  id: string,
  input: { title?: string; content?: string },
): Promise<{ draft: Draft; snapshot: TeleprompterSnapshot }> {
  return requestJson(`/api/drafts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function copyDraftApi(
  sourceId: string,
  input?: { title?: string; content?: string; selectImmediately?: boolean },
): Promise<{ draft: Draft; snapshot: TeleprompterSnapshot }> {
  return requestJson(`/api/drafts/${encodeURIComponent(sourceId)}/copy`, {
    method: "POST",
    body: JSON.stringify(input ?? {}),
  });
}

export function deleteDraftApi(
  id: string,
): Promise<{ ok: boolean; snapshot: TeleprompterSnapshot }> {
  return requestJson(`/api/drafts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function selectDraftApi(
  id: string,
  resetScroll = true,
): Promise<{ draft: Draft; snapshot: TeleprompterSnapshot }> {
  return requestJson(`/api/drafts/${encodeURIComponent(id)}/select`, {
    method: "POST",
    body: JSON.stringify({ resetScroll }),
  });
}
