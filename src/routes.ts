// src/routes.ts
import { Router } from "express";
import { FileWatcher } from "./watcher";
import { MetadataStore } from "./metadata";

export function createRoutes(watcher: FileWatcher, metadata: MetadataStore) {
  const router = Router();

  // File tree routes
  router.get("/tree", async (_, res) => {
    try {
      const tree = await watcher.getTree();
      res.json(tree);
    } catch (err) {
      res.status(500).json({ error: "Failed to get file tree" });
    }
  });

  router.post("/watch", async (req, res) => {
    try {
      const { path } = req.body;
      await watcher.addPath(path);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to add watch path" });
    }
  });

  router.delete("/watch", async (req, res) => {
    try {
      const { path } = req.body;
      watcher.removePath(path);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to remove watch path" });
    }
  });

  // Metadata routes
  router.get("/metadata/:path(*)", async (req, res) => {
    try {
      const docPath = req.params.path;
      const meta = await metadata.getMetadata(docPath);
      if (meta) {
        res.json(meta);
      } else {
        res.status(404).json({ error: "Metadata not found" });
      }
    } catch (err) {
      res.status(500).json({ error: "Failed to get metadata" });
    }
  });

  router.put("/metadata/:path(*)", async (req, res) => {
    try {
      const docPath = req.params.path;
      await metadata.updateMetadata(docPath, req.body);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to update metadata" });
    }
  });

  return router;
}
