// src/watcher.ts
import { watch } from "chokidar";
import fs from "fs";
import path from "path";

export type FileNode = {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: FileNode[];
};

export class FileWatcher {
  private watchedPaths: Set<string> = new Set();
  private changeCallbacks: Set<() => void> = new Set();
  private watcher = watch([], {
    persistent: true,
    ignoreInitial: false,
  });

  constructor() {
    // Set up watchers
    this.watcher
      .on("add", () => this.notifyChanges())
      .on("change", () => this.notifyChanges())
      .on("unlink", () => this.notifyChanges())
      .on("addDir", () => this.notifyChanges())
      .on("unlinkDir", () => this.notifyChanges());

    // Load initial paths
    this.loadWatchedPaths();
  }

  private notifyChanges() {
    this.changeCallbacks.forEach((callback) => callback());
  }

  onChanges(callback: () => void) {
    this.changeCallbacks.add(callback);
  }

  offChanges(callback: () => void) {
    this.changeCallbacks.delete(callback);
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
    this.watcher.add(absPath);
  }

  removePath(dirPath: string) {
    const absPath = path.resolve(dirPath);
    this.watchedPaths.delete(absPath);
    this.watcher.unwatch(absPath);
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
    this.watcher.close();
  }
}
