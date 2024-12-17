import { Router } from "express";
import { readFile } from "fs/promises";
import { FileWatcher } from "../knowledge/watcher.js";
import { MetadataStore } from "../metadata.js";
import { join } from "path";

export function createRoutes(
  watcher: FileWatcher,
  metadata: MetadataStore,
  dirname: string,
): Router {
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
      const content = await readFile(filePath, "utf8");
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

  // SSE endpoint for file changes
  router.get("/changes", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    // Helper to send updates
    const sendUpdate = () => {
      watcher.getTree().then((tree) => {
        res.write(`data: ${JSON.stringify(tree)}\n\n`);
      });
    };

    // Send initial tree
    sendUpdate();

    // Subscribe to file changes
    watcher.onChanges(sendUpdate);

    // Clean up on client disconnect
    req.on("close", () => {
      watcher.offChanges(sendUpdate);
    });
  });

  // Serve main HTML
  router.get("/", (req, res) => {
    res.sendFile(join(dirname, "public", "index.html"));
  });

  return router;
}
