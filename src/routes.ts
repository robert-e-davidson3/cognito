// src/routes.ts
import { Router } from "express";
import fs from "fs";
import { FileWatcher } from "./watcher";
import { MetadataStore } from "./metadata";

export function createRoutes(watcher: FileWatcher, metadata: MetadataStore) {
  const router = Router();

  // Get file tree
  router.get("/tree", async (req, res) => {
    try {
      const tree = await watcher.getTree();
      res.json(tree);
    } catch (err) {
      res.status(500).json({ error: "Failed to get file tree" });
    }
  });

  // Get file content
  router.get("/file/:path(*)", async (req, res) => {
    try {
      const filePath = req.params.path;
      const content = await fs.promises.readFile(filePath, "utf8");
      res.send(content);
    } catch (err) {
      res.status(500).send("Failed to read file");
    }
  });

  // Add watched path
  router.post("/watch", async (req, res) => {
    try {
      const { path } = req.body;
      await watcher.addPath(path);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to add watch path" });
    }
  });

  // Remove watched path
  router.delete("/watch", async (req, res) => {
    try {
      const { path } = req.body;
      watcher.removePath(path);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to remove watch path" });
    }
  });

  return router;
}
