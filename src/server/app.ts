import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express, { type Express } from "express";
import { WebSocketServer } from "ws";
import {
  CopyDraftInputSchema,
  CreateDraftInputSchema,
  CreateSpeakerInputSchema,
  StudioConfigImportSchema,
  UpdateDraftInputSchema,
  UpdateSpeakerInputSchema,
} from "../shared/protocol.js";
import {
  loadEmbeddedSeaAssets,
  resolveClientDistDir,
  type EmbeddedClientAsset,
} from "./assets.js";
import { getLanNetworkInfo } from "./network.js";
import { TeleprompterStore } from "./store.js";
import { TeleprompterHub } from "./ws.js";

export interface CreateServerOptions {
  dataFilePath?: string;
  port?: number;
  host?: string;
  clientDistDir?: string;
  embeddedAssets?: ReadonlyMap<string, EmbeddedClientAsset> | null;
}

export interface TeleprompterServerInstance {
  app: Express;
  httpServer: http.Server;
  wss: WebSocketServer;
  store: TeleprompterStore;
  hub: TeleprompterHub;
  start: (listenPort?: number) => Promise<{ port: number; host: string }>;
  stop: () => Promise<void>;
}

export async function createTeleprompterServer(
  options: CreateServerOptions = {},
): Promise<TeleprompterServerInstance> {
  const dataFilePath =
    options.dataFilePath ??
    path.resolve(process.cwd(), "data", "studio-state.json");
  const port = options.port ?? Number(process.env.PORT ?? 3000);
  const host = options.host ?? process.env.HOST ?? "0.0.0.0";
  const embeddedAssets =
    options.embeddedAssets !== undefined
      ? options.embeddedAssets
      : options.clientDistDir
        ? null
        : loadEmbeddedSeaAssets();
  const clientDistDir = resolveClientDistDir(options.clientDistDir);

  const store = new TeleprompterStore(dataFilePath);
  await store.load();

  const hub = new TeleprompterHub(store);
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  let boundPort = port;

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      serverTimeMs: Date.now(),
      clientsCount: hub.getConnectedClientsCount(),
    });
  });

  app.get("/api/network", (_req, res) => {
    res.json(getLanNetworkInfo(boundPort));
  });

  app.get("/api/state", (_req, res) => {
    res.json(hub.getSnapshot());
  });

  app.get("/api/drafts", (_req, res) => {
    res.json({
      activeDraftId: store.getActiveDraftId(),
      drafts: store.listDrafts(),
    });
  });

  app.post("/api/drafts", async (req, res) => {
    const parsed = CreateDraftInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid draft payload",
        details: parsed.error.flatten(),
      });
      return;
    }
    const draft = await store.createDraft(parsed.data);
    if (parsed.data.selectImmediately !== false) {
      hub.syncActiveDraftFromStore({ resetScroll: true });
    } else {
      hub.broadcastSnapshot();
    }
    res.status(201).json({ draft, snapshot: hub.getSnapshot() });
  });

  app.patch("/api/drafts/:id", async (req, res) => {
    const parsed = UpdateDraftInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid draft update payload",
        details: parsed.error.flatten(),
      });
      return;
    }
    const updated = await store.updateDraft(req.params.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: "Draft not found" });
      return;
    }
    if (updated.id === store.getActiveDraftId()) {
      if (
        parsed.data.title !== undefined ||
        parsed.data.content !== undefined
      ) {
        hub.syncActiveDraftFromStore({ resetScroll: false });
      } else {
        hub.syncActiveSpeakerFromStore();
      }
    } else {
      hub.broadcastSnapshot();
    }
    res.json({ draft: updated, snapshot: hub.getSnapshot() });
  });

  app.post("/api/drafts/:id/copy", async (req, res) => {
    const parsed = CopyDraftInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid copy payload",
        details: parsed.error.flatten(),
      });
      return;
    }
    const copied = await store.copyDraft(req.params.id, parsed.data);
    if (!copied) {
      res.status(404).json({ error: "Source draft not found" });
      return;
    }
    if (parsed.data.selectImmediately !== false) {
      hub.syncActiveDraftFromStore({ resetScroll: false });
    } else {
      hub.broadcastSnapshot();
    }
    res.status(201).json({ draft: copied, snapshot: hub.getSnapshot() });
  });

  app.delete("/api/drafts/:id", async (req, res) => {
    const wasActive = store.getActiveDraftId() === req.params.id;
    const deleted = await store.deleteDraft(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Draft not found" });
      return;
    }
    if (wasActive) {
      hub.syncActiveDraftFromStore({ resetScroll: true });
    } else {
      hub.broadcastSnapshot();
    }
    res.json({ ok: true, snapshot: hub.getSnapshot() });
  });

  app.post("/api/drafts/:id/select", async (req, res) => {
    const selected = await store.selectDraft(req.params.id);
    if (!selected) {
      res.status(404).json({ error: "Draft not found" });
      return;
    }
    const resetScroll = req.body?.resetScroll !== false;
    hub.syncActiveDraftFromStore({ resetScroll });
    res.json({ draft: selected, snapshot: hub.getSnapshot() });
  });

  app.get("/api/speakers", (_req, res) => {
    res.json({
      activeSpeakerId: store.getActiveSpeakerId(),
      speakers: store.listSpeakers(),
    });
  });

  app.post("/api/speakers", async (req, res) => {
    const parsed = CreateSpeakerInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid speaker payload",
        details: parsed.error.flatten(),
      });
      return;
    }
    const speaker = await store.createSpeaker(parsed.data);
    if (parsed.data.selectImmediately !== false) {
      hub.syncActiveSpeakerFromStore();
    } else {
      hub.broadcastSnapshot();
    }
    res.status(201).json({ speaker, snapshot: hub.getSnapshot() });
  });

  app.patch("/api/speakers/:id", async (req, res) => {
    const parsed = UpdateSpeakerInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid speaker update payload",
        details: parsed.error.flatten(),
      });
      return;
    }
    const updated = await store.updateSpeaker(req.params.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: "Speaker not found" });
      return;
    }
    if (updated.id === store.getActiveSpeakerId()) {
      hub.syncActiveSpeakerFromStore();
    } else {
      hub.broadcastSnapshot();
    }
    res.json({ speaker: updated, snapshot: hub.getSnapshot() });
  });

  app.delete("/api/speakers/:id", async (req, res) => {
    const wasActive = store.getActiveSpeakerId() === req.params.id;
    const deleted = await store.deleteSpeaker(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Speaker not found" });
      return;
    }
    if (wasActive) {
      hub.syncActiveSpeakerFromStore();
    } else {
      hub.broadcastSnapshot();
    }
    res.json({ ok: true, snapshot: hub.getSnapshot() });
  });

  app.post("/api/speakers/:id/select", async (req, res) => {
    const selected = await store.selectSpeaker(req.params.id);
    if (!selected) {
      res.status(404).json({ error: "Speaker not found" });
      return;
    }
    hub.syncActiveSpeakerFromStore();
    res.json({ speaker: selected, snapshot: hub.getSnapshot() });
  });

  app.get("/api/config/export", (_req, res) => {
    const exported = store.exportConfig();
    const dateStamp = exported.exportedAt.slice(0, 10);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="lan-teleprompter-config-${dateStamp}.json"`,
    );
    res.setHeader("Cache-Control", "no-store");
    res.send(JSON.stringify(exported, null, 2));
  });

  app.post("/api/config/import", async (req, res) => {
    const parsed = StudioConfigImportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid configuration file",
        details: parsed.error.flatten(),
      });
      return;
    }
    await store.importConfig(parsed.data);
    hub.syncAllFromStore({ resetScroll: true });
    res.json({ ok: true, snapshot: hub.getSnapshot() });
  });

  if (embeddedAssets && embeddedAssets.has("/index.html")) {
    const indexAsset = embeddedAssets.get("/index.html")!;
    app.use((req, res, next) => {
      if (
        (req.method !== "GET" && req.method !== "HEAD") ||
        req.path.startsWith("/api/") ||
        req.path === "/ws"
      ) {
        next();
        return;
      }

      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(req.path);
      } catch {
        res.status(400).send("Bad Request");
        return;
      }

      const lookupKey = decodedPath === "/" ? "/index.html" : decodedPath;
      const directAsset = embeddedAssets.get(lookupKey);
      if (directAsset) {
        res.setHeader("Content-Type", directAsset.contentType);
        res.setHeader("Cache-Control", directAsset.cacheControl);
        res.setHeader("Content-Length", String(directAsset.content.length));
        if (req.method === "HEAD") {
          res.status(200).end();
        } else {
          res.status(200).send(directAsset.content);
        }
        return;
      }

      if (decodedPath.startsWith("/assets/")) {
        res.status(404).send("Not Found");
        return;
      }

      if (req.method === "GET" || req.method === "HEAD") {
        res.setHeader("Content-Type", indexAsset.contentType);
        res.setHeader("Cache-Control", indexAsset.cacheControl);
        res.setHeader("Content-Length", String(indexAsset.content.length));
        if (req.method === "HEAD") {
          res.status(200).end();
        } else {
          res.status(200).send(indexAsset.content);
        }
        return;
      }

      next();
    });
  } else {
    const indexHtmlPath = path.join(clientDistDir, "index.html");
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(clientDistDir));
      app.use((req, res, next) => {
        if (
          req.method !== "GET" ||
          req.path.startsWith("/api/") ||
          req.path === "/ws"
        ) {
          next();
          return;
        }
        res.sendFile("index.html", { root: clientDistDir });
      });
    }
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });
  hub.attach(wss);

  const start = async (listenPort = port) => {
    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        httpServer.off("listening", onListening);
        reject(err);
      };
      const onListening = () => {
        httpServer.off("error", onError);
        const addr = httpServer.address();
        if (addr && typeof addr === "object") {
          boundPort = addr.port;
        }
        resolve();
      };
      httpServer.once("error", onError);
      httpServer.once("listening", onListening);
      httpServer.listen(listenPort, host);
    });
    return { port: boundPort, host };
  };

  const stop = async () => {
    for (const client of wss.clients) {
      client.terminate();
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  };

  return {
    app,
    httpServer,
    wss,
    store,
    hub,
    start,
    stop,
  };
}
