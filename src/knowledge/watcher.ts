import { watch } from "chokidar";
import { stat, readdir } from "fs/promises";
import { basename, join } from "path";
import { resolve } from "path";
import ignore from "ignore";

export type WatchConfig = {
  path: string;
  patterns: string[];
  recursive: boolean;
};

export type FileNode = {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: FileNode[];
};

export class FileWatcher {
  private watchedConfigs: Map<string, WatchConfig> = new Map();
  private changeCallbacks: Set<() => void> = new Set();
  private watcher = watch([], {
    persistent: true,
    ignoreInitial: false,
  });

  constructor() {
    this.watcher
      .on("add", () => this.notifyChanges())
      .on("change", () => this.notifyChanges())
      .on("unlink", () => this.notifyChanges())
      .on("addDir", () => this.notifyChanges())
      .on("unlinkDir", () => this.notifyChanges());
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

  async addPath(config: WatchConfig) {
    const absPath = resolve(config.path);
    if (this.watchedConfigs.has(absPath)) return;

    this.watchedConfigs.set(absPath, {
      ...config,
      path: absPath,
    });

    // Update the watcher's ignore patterns
    const ig = ignore.default().add(config.patterns);
    this.watcher.options = {
      ...this.watcher.options,
      ignored: [(path: string) => ig.ignores(path)],
      depth: config.recursive ? undefined : 0,
    };

    this.watcher.add(absPath);
  }

  removePath(dirPath: string) {
    const absPath = resolve(dirPath);
    this.watchedConfigs.delete(absPath);
    this.watcher.unwatch(absPath);
  }

  getWatchedPaths(): WatchConfig[] {
    return Array.from(this.watchedConfigs.values());
  }

  async getTree(): Promise<FileNode[]> {
    const trees = await Promise.all(
      Array.from(this.watchedConfigs.entries()).map(([path, config]) =>
        this.scanDirectory(path, config.patterns, config.recursive),
      ),
    );
    return trees;
  }

  private async scanDirectory(
    dirPath: string,
    ignorePatterns: string[],
    recursive: boolean,
  ): Promise<FileNode> {
    const stats = await stat(dirPath);
    const name = basename(dirPath);

    if (!stats.isDirectory()) {
      return {
        name,
        path: dirPath,
        type: "file",
      };
    }

    if (!recursive) {
      return {
        name,
        path: dirPath,
        type: "directory",
        children: [],
      };
    }

    const entries = await readdir(dirPath);
    const ig = ignore.default().add(ignorePatterns);

    const children = await Promise.all(
      entries
        .filter((entry) => {
          const relativePath = entry;
          return !ig.ignores(relativePath);
        })
        .map((entry) =>
          this.scanDirectory(join(dirPath, entry), ignorePatterns, recursive),
        ),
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
