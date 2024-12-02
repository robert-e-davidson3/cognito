// src/watcher.ts
import fs from "fs";
import path from "path";
import { watch } from "fs/promises";

export type FileNode = {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: FileNode[]; // Only for directories
};

export class FileWatcher {
  private watchedPaths: Set<string> = new Set();
  private watchers: Map<string, fs.FSWatcher> = new Map();

  constructor() {
    // Load watched paths from config
    this.loadWatchedPaths();
  }

  private loadWatchedPaths() {
    // TODO: Load from config file
    // For now, just watch the current directory
    this.addPath(process.cwd());
  }

  async addPath(dirPath: string) {
    const absPath = path.resolve(dirPath);
    if (this.watchedPaths.has(absPath)) return;

    this.watchedPaths.add(absPath);

    // Set up watcher
    const watcher = fs.watch(
      absPath,
      { recursive: true },
      (eventType, filename) => {
        // TODO: Notify clients of changes
        console.log(`File ${filename} changed: ${eventType}`);
      },
    );

    this.watchers.set(absPath, watcher);
  }

  removePath(dirPath: string) {
    const absPath = path.resolve(dirPath);
    this.watchedPaths.delete(absPath);

    const watcher = this.watchers.get(absPath);
    if (watcher) {
      watcher.close();
      this.watchers.delete(absPath);
    }
  }

  async getTree(): Promise<FileNode[]> {
    const trees = await Promise.all(
      Array.from(this.watchedPaths).map((p) => this.scanDirectory(p)),
    );
    return trees;
  }

  private async scanDirectory(dirPath: string): Promise<FileNode> {
    const stats = await fs.promises.stat(dirPath);
    const name = path.basename(dirPath);

    if (!stats.isDirectory()) {
      return {
        name,
        path: dirPath,
        type: "file",
      };
    }

    const entries = await fs.promises.readdir(dirPath);
    const children = await Promise.all(
      entries.map((entry) => this.scanDirectory(path.join(dirPath, entry))),
    );

    return {
      name,
      path: dirPath,
      type: "directory",
      children,
    };
  }

  cleanup() {
    for (const watcher of this.watchers.values()) {
      watcher.close();
    }
    this.watchers.clear();
  }
}
