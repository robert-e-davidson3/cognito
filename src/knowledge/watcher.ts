import ignore from "ignore";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { watch, FSWatcher, ChokidarOptions } from "chokidar";
import { Stats } from "node:fs";
import EventEmitter from "node:events";

// Emits events when watched files change.
// Also emits events when beginning to watch.
// Filters out events for files that match gitignore patterns.
// Only recurses to sub-directories when asked to.
// Emits event with path and hash of file.
// Recommended not to watch the same directory multiple times.
export class Watcher extends EventEmitter {
  private watchers = new Map<
    string,
    { watcher: FSWatcher; config: WatchConfig }
  >();

  constructor(watched: WatchConfig[]) {
    super();
    for (const config of watched) {
      this.add(config);
    }
  }

  get watched(): string[] {
    return Array.from(this.watchers.keys());
  }

  add(config: WatchConfig) {
    console.log("Adding watcher for", config.path);
    const watcher = watch(config.path, this.makeChokidarOptions(config))
      .on("all", (event: string, path: string, stats?: Stats) => {
        console.log("watcher all:", event, path);
        if (event === "unlink") {
          // deleted
          this.emit("file", {
            path,
            hash: null,
            timestamp: stats?.mtimeMs || Date.now(),
          });
        } else if (!stats?.isFile()) {
          // only care about files
          // (deleted files do not stat as files, so this is after the unlink check)
          return;
        } else {
          // potentially changed or added
          readFile(path)
            .then((content: Buffer) => {
              const hash = createHash("sha256").update(content).digest("hex");
              const event: FileEvent = { path, hash, timestamp: stats.mtimeMs };
              this.emit("file", event);
            })
            .catch((err: Error) => {
              // If the file is deleted while we're reading it, we get an error.
              console.warn(`Error hashing file: ${path}`, err.message);
            });
        }
      })
      .on("error", (error: Error) => {
        throw new Error(`Watcher error for ${config.path}: ${error}`);
      });
    this.watchers.set(config.path, { watcher, config });
  }

  remove(path: string) {
    this.watchers.get(path)?.watcher.close();
    this.watchers.delete(path);
  }

  close() {
    for (const watcher of this.watchers.values()) {
      watcher.watcher.close();
    }
    this.watchers.clear();
  }

  async getTrees(): Promise<FileNode[]> {
    return Promise.all(
      Array.from(this.watchers.keys()).map(async (path: string) => {
        return this.getTree(path);
      }),
    );
  }

  async getTree(path: string): Promise<FileNode> {
    const watcher = this.watchers.get(path);
    if (!watcher) {
      throw new Error(`Path not being watched: ${path}`);
    }
    const { config } = watcher;
    const ig = ignore.default().add(config.ignored || []);

    async function scan(currentPath: string): Promise<FileNode> {
      const name = basename(currentPath);
      const entries = await readdir(currentPath, { withFileTypes: true });
      const children: FileNode[] = [];

      for (const entry of entries) {
        const fullPath = join(currentPath, entry.name);
        const relativePath = relative(path, fullPath);
        const normalizedPath = relativePath.replace(/\\/g, "/");

        if (entry.isDirectory()) {
          if (!ig.ignores(normalizedPath + "/")) {
            const node = await scan(fullPath);
            if (node.children && node.children.length > 0) {
              children.push(node);
            }
          }
        } else {
          if (!ig.ignores(normalizedPath)) {
            children.push({
              name: entry.name,
              path: fullPath,
              type: "file",
            });
          }
        }
      }

      return {
        name,
        path: currentPath,
        type: "directory",
        children: children.length > 0 ? children : undefined,
      };
    }

    return scan(path);
  }

  private makeChokidarOptions(config: WatchConfig): ChokidarOptions {
    const opts: ChokidarOptions = {
      persistent: true,
      awaitWriteFinish: {
        stabilityThreshold: 300,
        pollInterval: 100,
      },
    };
    if (!config.recursive) {
      opts.depth = 0; // TODO verify this should be 0 and not 1
    }
    if (config.ignored) {
      const ig = ignore.default().add(config.ignored);
      opts.ignored = (val: string): boolean => {
        try {
          const relativePath = relative(config.path, val).replace(/\\/g, "/");
          if (relativePath === "") return false;
          if (relativePath === "..") {
            console.warn(`Watched path likely does not exist: ${val}`);
            return false;
          }
          return ig.ignores(relativePath);
        } catch (err) {
          console.warn(`Error checking ignore for ${val}: ${err}`);
          return false;
        }
      };
    }
    return opts;
  }
}

export interface WatchConfig {
  path: string; // absolute local path
  ignored?: string[]; // gitignore patterns
  recursive: boolean; // whether to watch subdirectories
}

export interface FileEvent {
  path: string;
  hash: string | null; // null when deleted
  timestamp: number;
}

export type FileNode = {
  name: string;
  path: string;
  type: "file" | "directory";
  children?: FileNode[];
};

export function flattenFileNode(fileNode: FileNode): FileNode[] {
  const result: FileNode[] = [];
  const stack: FileNode[] = [fileNode];
  while (stack.length > 0) {
    const node = stack.pop()!;
    result.push(node);
    if (node.children) {
      stack.push(...node.children);
    }
  }
  return result;
}
