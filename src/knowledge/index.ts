import Database from "better-sqlite3";
import ignore from "ignore";
import { createHash } from "node:crypto";
import { writeFile, mkdir, readFile, readdir } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { watch, FSWatcher, ChokidarOptions } from "chokidar";
import { Stats } from "node:fs";
import EventEmitter from "node:events";
import { fileURLToPath } from "node:url";
import { jsonify, parseJsonResponse } from "../summarize/common.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const SCHEMA_PATH = join(__dirname, "schema.sql");

export class KnowledgeBase {
  private fsWatcher: Watcher | null = null;
  private db: Database.Database;

  constructor(
    private config: KnowledgeBaseConfig,
    private baseDir: string,
  ) {
    this.db = new Database(this.path.db);
    if (this.config.watch_directories.length > 0) {
      this.fsWatcher = new Watcher(this.config.watch_directories);
      this.fsWatcher.on("file", this.handleFileChange.bind(this));
    }
  }

  static async create(
    config: KnowledgeBaseConfig,
    baseDir: string,
  ): Promise<KnowledgeBase> {
    await mkdir(baseDir, { recursive: true });
    const kb = new KnowledgeBase(config, baseDir);
    await mkdir(kb.path.prompts, { recursive: true });
    await mkdir(kb.path.accesses, { recursive: true });
    const schema = await readFile(SCHEMA_PATH, "utf8");
    kb.db.exec(schema);
    return kb;
  }

  static async load(baseDir: string): Promise<KnowledgeBase> {
    try {
      const configPath = join(baseDir, "config.json");
      const configText = await readFile(configPath, "utf8");
      const config = parseJsonResponse<KnowledgeBaseConfig>(
        configText,
        configPath,
      );
      return new KnowledgeBase(config, baseDir);
    } catch (error) {
      throw new Error(
        "Failed to load existing knowledge base. If this is a new knowledge base, use create() instead.",
      );
    }
  }

  get path() {
    return {
      db: join(this.baseDir, "knowledge.db"),
      schema: join(this.baseDir, "schema.sql"),
      prompts: join(this.baseDir, "prompts"),
      accesses: join(this.baseDir, "accesses"),
    };
  }

  private async handleFileChange(file: FileEvent) {
    const { path, hash } = file;
    const url = `file://${path}`;
    // Handles each case: file deleted/not, file changed/not, metadata exists/not.
    await this.metadata.set({ url }, hash);
  }

  async serialize(path: string): Promise<void> {
    await writeFile(path, jsonify(this.config), "utf8");
  }

  get watcher() {
    return {
      add: async (config: WatchConfig): Promise<void> => {
        this.config.watch_directories.push(config);
        if (this.fsWatcher) {
          this.fsWatcher.add(config);
        } else {
          this.fsWatcher = new Watcher(this.config.watch_directories);
          this.fsWatcher.on("file", this.handleFileChange.bind(this));
        }
      },

      remove: (dirPath: string) => {
        this.fsWatcher?.remove(dirPath);
        this.config.watch_directories = this.config.watch_directories.filter(
          (config) => config.path !== dirPath,
        );
      },

      watched: () => {
        return this.config.watch_directories;
      },

      getTrees: async (): Promise<FileNode[]> => {
        return this.fsWatcher?.getTrees() || [];
      },

      on: (event: "file", listener: (file: FileEvent) => void) => {
        this.fsWatcher?.on(event, listener);
      },

      off: (event: "file", listener: (file: FileEvent) => void) => {
        this.fsWatcher?.off(event, listener);
      },
    };
  }

  get metadata() {
    return {
      // Return the metadata for the document, if it exists.
      get: async (ref: DocumentRef): Promise<DocumentMetadata | null> => {
        const url = ref.url;
        const selector = ref.selector || null;
        return this.db.transaction(() => {
          const metadata = this.db
            .prepare(
              `SELECT * FROM DocumentMetadata WHERE url = ? AND selector IS ?`,
            )
            .get(url, selector) as
            | undefined
            | { url: string; selector: string | null };
          if (!metadata) return null;
          const history_ = this.db
            .prepare(
              `SELECT * FROM HistoryEntry
            WHERE document_url = ? AND document_selector IS ?
            ORDER BY timestamp DESC`,
            )
            .all(url, selector) as {
            timestamp: number;
            hash: string;
            summary_id: number | null;
            embedding_id: number | null;
          }[];
          const history = history_.map((entry) => {
            const result: HistoryEntry = {
              timestamp: entry.timestamp,
              hash: entry.hash,
            };
            if (entry.summary_id !== null) {
              const summary = this.db
                .prepare(
                  `SELECT summary,model,prompt FROM Summary WHERE id = ?`,
                )
                .get(entry.summary_id) as {
                summary: string;
                model: string;
                prompt: string | Prompt;
              };
              summary.prompt = this.db
                .prepare(
                  `SELECT prompt,source_url,source_hash FROM Prompt WHERE id = ?`,
                )
                .get(summary.prompt) as Prompt;
              result.summary = {
                summary: summary.summary,
                model: summary.model,
                prompt: summary.prompt,
              };
            }
            if (entry.embedding_id !== null) {
              const embedding = this.db
                .prepare(`SELECT vector,model FROM Embedding WHERE id = ?`)
                .get(entry.embedding_id) as { vector: number[]; model: string };
              result.embedding = embedding;
            }
            return result;
          });
          return {
            ref,
            history,
          };
        })();
      },

      // Append to metadata history. Create metadata if it doesn't exist.
      // Do not append if the hash has no changed, or if the document is still deleted.
      // If hash is null, the document is considered deleted.
      // If the metadata does not exist and the document is deleted, do nothing.
      set: async (ref: DocumentRef, hash: string | null): Promise<void> => {
        const timestamp = Date.now();
        const url = ref.url;
        const selector = ref.selector || null;

        this.db.transaction(() => {
          const metadataExists =
            this.db
              .prepare(
                `SELECT 1 FROM DocumentMetadata WHERE url = ? AND selector IS ?`,
              )
              .get(url, selector) !== undefined;

          // Do not create metadata for previously-unknown, deleted file.
          if (hash === null && !metadataExists) return;

          // Create metadata when hash is not null.
          if (!metadataExists) {
            this.db
              .prepare(
                "INSERT INTO DocumentMetadata (url, selector) VALUES (?, ?)",
              )
              .run([url, selector]);
          } else {
            const latestEntry = this.db
              .prepare(
                `
                SELECT hash FROM HistoryEntry 
                WHERE document_url = ? AND document_selector IS ? 
                ORDER BY timestamp DESC LIMIT 1
            `,
              )
              .get(url, selector) as { hash?: string | null };
            // Do not append if the latest entry is the same.
            if (latestEntry.hash === hash) return;
          }

          // Add entry to history
          this.db
            .prepare(
              `INSERT INTO HistoryEntry 
               (document_url, document_selector, timestamp, hash) 
               VALUES (?, ?, ?, ?)`,
            )
            .run([url, selector, timestamp, hash]);
        })();
      },

      // Update metadata by adding its summary.
      // The hash is to ensure the correct history entry is updated.
      addSummary: async (ref: DocumentRef, summary: Summary, hash: string) => {
        const url = ref.url;
        const selector = ref.selector || null;
        this.db.transaction(() => {
          const id = this.db
            .prepare(`INSERT INTO Summary (summary,model,prompt) VALUES (?)`)
            .run([summary.summary]).lastInsertRowid;
          this.db
            .prepare(
              `UPDATE HistoryEntry SET summary_id = ? WHERE document_url = ? AND document_selector = ? AND hash = ?`,
            )
            .run([id, url, selector, hash]);
        });
      },

      // Update metadata by adding its embedding.
      // The hash is to ensure the correct history entry is updated.
      addEmbedding: async (
        ref: DocumentRef,
        embedding: Embedding,
        hash: string,
      ) => {
        const url = ref.url;
        const selector = ref.selector || null;
        this.db.transaction(() => {
          const id = this.db
            .prepare(`INSERT INTO Embedding (vector,model) VALUES (?)`)
            .run([embedding.vector, embedding.model]).lastInsertRowid;
          this.db
            .prepare(
              `UPDATE HistoryEntry SET embedding_id = ? WHERE document_url = ? AND document_selector = ? AND hash = ?`,
            )
            .run([id, url, selector, hash]);
        });
      },
    };
  }

  cleanup() {
    this.fsWatcher?.close();
    this.db.close();
  }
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

export interface KnowledgeBaseConfig {
  watch_directories: WatchConfig[];
  default_llm: string;
  default_embedding_model: string;
}

// Typescript representation of the metadata store.
// Serialized as sqlite and JSON files.
export interface MetadataStore {
  config: KnowledgeBaseConfig;
  metadata: Map<string, DocumentMetadata>;
  // Prompts are stored on-disk as JSON files with internal versioning.
  prompts: Map<string, Prompt>;
  // Access info is stored on-disk as JSON files.
  // Intended to be encrypted and otherwise access-restricted due to sensitive contents.
  accesses: Map<string, Access>;
}

// Encoding of DocumentRef's url and selector, if present.
export type MetadataFilename = string;

export interface DocumentMetadata {
  ref: DocumentRef;
  // Metadata for each version of the document.
  // The first entry is the most recent.
  history: HistoryEntry[];
}

export interface DocumentRef {
  // URL of the document.
  // Doesn't need to be local.
  // Can include # and such.
  url: string;
  // Optional selector for a portion of the document.
  // Useful when the # and such for the URL are misused by the server.
  selector?: string;
  // Authentication info or anything else useful for fetching the document.
  access?: string;
}

export type HistoryEntry = HistoryEntryPresent | HistoryEntryDeleted;
export interface HistoryEntryPresent {
  timestamp: number; // when this entry was added
  hash: string; // hash of the content
  summary?: Summary; // LLM summary of the content
  embedding?: Embedding; // base64 encoded embedding of the content
}
export interface HistoryEntryDeleted {
  deleted: true; // indicates this entry is a deletion
  timestamp: string; // when this entry was added
}
export function isHistoryEntryDeleted(
  entry: HistoryEntry,
): entry is HistoryEntryDeleted {
  return (entry as any).deleted !== undefined;
}
export function isHistoryEntryPresent(
  entry: HistoryEntry,
): entry is HistoryEntryPresent {
  return !isHistoryEntryDeleted(entry);
}

// Analysis of a document (or portion thereof) using an LLM.
export interface Summary {
  summary: string;
  model: string; // ex: "claude-3-haiku-20240307""
  prompt: Prompt;
}

export interface Prompt {
  prompt: string;
  source_url: string;
  source_hash: string;
}

// Embedding JSON
// Embedding used for similarity analysis of documents.
export interface Embedding {
  model: string; // ex: "claude-3-haiku-20240307"
  vector: number[];
}

export type Access = NoAuthNeeded | BasicAuthAccess | OAuthAccess;

export interface NoAuthNeeded {
  kind: "none";
}

export interface OAuthAccess {
  kind: "oauth";
  accessToken: string;
  tokenType: string;
  expiresIn?: number;
  refreshToken?: string;
}

export interface BasicAuthAccess {
  kind: "basic_auth";
  username: string;
  password: string;
}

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
    const watcher = watch(config.path, this.makeChokidarOptions(config))
      .on("all", (event: string, path: string, stats?: Stats) => {
        if (event === "unlink") {
          // deleted
          this.emit("file", { path, hash: null });
        } else if (!stats?.isFile()) {
          // only care about files
          // (deleted files do not stat as files, so this is after the unlink check)
          return;
        } else {
          // potentially changed or added
          readFile(path)
            .then((content: Buffer) => {
              const hash = createHash("sha256").update(content).digest("hex");
              const event: FileEvent = { path, hash };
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
}
