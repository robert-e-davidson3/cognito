import { writeFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { jsonify, parseJsonResponse } from "../summarize/common.js";
import { Watcher, WatchConfig, FileEvent, FileNode } from "./watcher.js";
import { DocumentRef } from "./version.js";
import { DatabaseHandler } from "./database.js";
import type { Summary, Embedding } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const SCHEMA_PATH = join(__dirname, "schema.sql");

export class KnowledgeBase {
  private fsWatcher: Watcher | null = null;
  private db: DatabaseHandler;

  constructor(
    private config: KnowledgeBaseConfig,
    private baseDir: string,
  ) {
    this.db = new DatabaseHandler(this.path.db);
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
    await kb.db.initializeSchema(SCHEMA_PATH);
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
    const docId = this.db.setDocument({ url }, hash);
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
      get: async (ref: DocumentRef) => {
        return this.db.getDocument(ref);
      },

      set: async (ref: DocumentRef, hash: string | null) => {
        return this.db.setDocument(ref, hash);
      },

      addSummary: async (ref: DocumentRef, summary: Summary, hash: string) => {
        const docId = this.db.setDocument(ref, hash);
        await this.db.addSummary(docId, summary);
      },

      addEmbedding: async (
        ref: DocumentRef,
        embedding: Embedding,
        hash: string,
      ) => {
        const docId = this.db.setDocument(ref, hash);
        await this.db.addEmbedding(docId, embedding);
      },
    };
  }

  cleanup() {
    this.fsWatcher?.close();
    this.db.close();
  }
}

export interface KnowledgeBaseConfig {
  watch_directories: WatchConfig[];
  default_llm: string;
  default_embedding_model: string;
}

export type { Summary, Prompt, Embedding } from "./types.js";
