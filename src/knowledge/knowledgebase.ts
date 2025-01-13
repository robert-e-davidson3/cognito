/*
KnowledgeBase is a store of information used by AI and humans to guide action.
AI agents use it as their source of specialist knowledge and instruction.
Humans use it for a few purposes:
1. To control the AI agents.
2. As a store of personal knowledge (notes, etc) with AI-assisted organization.

KnowledgeBase manages a directory and the files therein.
Personal documents etc may be stored in one of the subdirectories but KB may
watch other directories and files as well.
KB also manages "virtual" directories by pretending that databases, APIs, etc
are directories and their contents are files or subdirectories.

Chats and AI agents may use documents and excerpts of documents for context.
Full documents can be any text or image.
Excerpts are derived in various specific ways, like `jq` for json or using the
symbol table to identify specific functions or other semantic structures in
code.
*/

import { createHash } from "node:crypto";
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { jsonify, parseJsonResponse } from "../summarize/common.js";
import { Watcher, WatchConfig, FileEvent, FileNode } from "./watcher.js";
import { DatabaseHandler } from "./database.js";
import type {
  DocumentMetadata,
  DocumentRef,
  Summary,
  Embedding,
} from "./types.js";
import { documentRefString } from "./types.js";
import type { LLMClient } from "../llm/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const SCHEMA_PATH = join(__dirname, "schema.sql");

export class KnowledgeBase {
  private fsWatcher: Watcher | null = null;
  private db: DatabaseHandler;

  constructor(
    private config: KnowledgeBaseConfig,
    private baseDir: string,
    public llm: LLMClient,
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
    llm: LLMClient,
  ): Promise<KnowledgeBase> {
    await mkdir(baseDir, { recursive: true });
    const kb = new KnowledgeBase(config, baseDir, llm);
    await mkdir(kb.path.prompts, { recursive: true });
    await mkdir(kb.path.accesses, { recursive: true });
    await kb.db.initializeSchema(SCHEMA_PATH);
    return kb;
  }

  static async load(baseDir: string, llm: LLMClient): Promise<KnowledgeBase> {
    try {
      const configPath = join(baseDir, "config.json");
      const configText = await readFile(configPath, "utf8");
      const config = parseJsonResponse<KnowledgeBaseConfig>(
        configText,
        configPath,
      );
      return new KnowledgeBase(config, baseDir, llm);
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
      chats: join(this.baseDir, "chats"),
    };
  }

  private async handleFileChange(file: FileEvent) {
    const url = `file://${file.path}`;
    const hash = file.hash || (await hashFile(file.path));
    this.db.setDocument({ url, hash: hash });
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
      ensure: (ref: DocumentRef): DocumentMetadata => {
        this.db.setDocument(ref); // only inserts if needed
        return this.db.getDocument(ref)!;
      },

      get: (ref: DocumentRef): DocumentMetadata | null => {
        return this.db.getDocument(ref);
      },

      set: (ref: DocumentRef): void => {
        this.db.setDocument(ref);
      },

      addSummary: (ref: DocumentRef, summary: Summary): DocumentMetadata => {
        if (!this.db.getDocument(ref))
          throw new Error(`Document not found: ${documentRefString(ref)}`);
        this.db.addSummary(ref, summary);
        const m = this.db.getDocument(ref);
        if (!m)
          throw new Error(`Document not found(2): ${documentRefString(ref)}`);
        return m;
      },

      addEmbedding: (ref: DocumentRef, embedding: Embedding) => {
        if (!this.db.getDocument(ref))
          throw new Error(`Document not found: ${documentRefString(ref)}`);
        this.db.addEmbedding(ref, embedding);
        const m = this.db.getDocument(ref);
        if (!m)
          throw new Error(`Document not found(2): ${documentRefString(ref)}`);
        return m;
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
}

export async function hashFile(path: string): Promise<string> {
  const content = await readFile(path);
  return hashify(content);
}

export function hashify(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}
