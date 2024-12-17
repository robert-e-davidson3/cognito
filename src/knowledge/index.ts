import { createHash } from "node:crypto";
import {
  writeFile,
  mkdir,
  readFile,
  access,
  readdir,
  stat,
} from "node:fs/promises";
import { join } from "node:path";
import { stringify, parse } from "yaml";
import { FileWatcher, WatchConfig, FileNode } from "./watcher.js";

export class KnowledgeBase {
  private fileWatcher: FileWatcher;

  constructor(
    private config: KnowledgeBaseConfig,
    private baseDir: string,
  ) {
    this.fileWatcher = new FileWatcher();
    this.fileWatcher.onChanges(() => this.handleFileChanges());
  }

  static async create(
    config: KnowledgeBaseConfig,
    baseDir: string,
  ): Promise<KnowledgeBase> {
    const kb = new KnowledgeBase(config, baseDir);
    await mkdir(join(baseDir, config.metadata_directory), { recursive: true });
    await mkdir(join(baseDir, config.cache_directory), { recursive: true });

    // Set up watchers for initial directories
    for (const watchConfig of config.watch_directories) {
      await kb.fileWatcher.addPath(watchConfig);
    }

    return kb;
  }

  static async load(baseDir: string): Promise<KnowledgeBase> {
    try {
      const configPath = join(baseDir, "config.yaml");
      const configText = await readFile(configPath, "utf8");
      const config = parse(configText) as KnowledgeBaseConfig;
      return await KnowledgeBase.create(config, baseDir);
    } catch (error) {
      throw new Error(
        "Failed to load existing knowledge base. If this is a new knowledge base, use create() instead.",
      );
    }
  }

  private async handleFileChanges() {
    const currentFiles = await this.fileWatcher.getTree();
    const processedPaths = new Set<string>();

    // Process all current files
    for (const tree of currentFiles) {
      await this.processFileNode(tree, processedPaths);
    }

    // Handle deletions by checking metadata directory
    const metadataDir = join(this.baseDir, this.config.metadata_directory);
    const metadataFiles = await readdir(metadataDir);

    for (const metadataFile of metadataFiles) {
      if (!metadataFile.endsWith(".yaml")) continue;

      const metadata = parse(
        await readFile(join(metadataDir, metadataFile), "utf8"),
      ) as DocumentMetadata;
      if (!metadata.document_url.startsWith("file://")) continue;

      const filePath = new URL(metadata.document_url).pathname;
      if (!processedPaths.has(filePath)) {
        // File no longer exists, add deletion entry
        await this.metadata.update(
          metadata.document_url,
          "",
          metadata.portion_selector,
        );
      }
    }
  }

  private async processFileNode(
    node: FileNode,
    processedPaths: Set<string>,
  ): Promise<void> {
    if (node.type === "directory" && node.children) {
      for (const child of node.children) {
        await this.processFileNode(child, processedPaths);
      }
      return;
    }

    if (node.type !== "file") return;

    const fileUrl = `file://${node.path}`;
    processedPaths.add(node.path);

    try {
      const content = await readFile(node.path);
      const hashSha256Hex = createHash("sha256").update(content).digest("hex");

      const existing = await this.metadata.get(fileUrl);

      if (!existing) {
        // New file
        const stats = await stat(node.path);
        await this.metadata.create(
          fileUrl,
          {
            content_type: this.inferContentType(node.path),
            created_date: stats.birthtime.toISOString(),
          },
          hashSha256Hex,
        );
      } else {
        // Check if content changed
        const lastEntry = existing.history[0];
        if (
          "deleted" in lastEntry ||
          lastEntry.content_hash !== hashSha256Hex
        ) {
          await this.metadata.update(fileUrl, hashSha256Hex);
        }
      }
    } catch (error) {
      console.error(`Error processing file ${node.path}:`, error);
    }
  }

  private inferContentType(filepath: string): string {
    const ext = filepath.split(".").pop()?.toLowerCase();
    const contentTypes: Record<string, string> = {
      txt: "text/plain",
      md: "text/markdown",
      json: "application/json",
      yaml: "application/yaml",
      yml: "application/yaml",
      js: "application/javascript",
      ts: "application/typescript",
      pdf: "application/pdf",
      doc: "application/msword",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };

    return contentTypes[ext ?? ""] || "application/octet-stream";
  }

  async serialize(path: string): Promise<void> {
    // Update watch_directories from actual watcher state
    this.config.watch_directories = this.fileWatcher.getWatchedPaths();
    await writeFile(path, stringify(this.config), "utf8");
  }

  get watcher() {
    return {
      get: (): ReadonlyArray<WatchConfig> => {
        return this.fileWatcher.getWatchedPaths();
      },

      add: async (
        dirPath: string,
        patterns: string[],
        recursive: boolean,
      ): Promise<void> => {
        await this.fileWatcher.addPath({ path: dirPath, patterns, recursive });
      },

      remove: (dirPath: string): boolean => {
        this.fileWatcher.removePath(dirPath);
        return true;
      },
    };
  }

  get metadata() {
    return {
      get: async (
        documentUrl: string,
        portionSelector?: string,
      ): Promise<DocumentMetadata | null> => {
        try {
          const metadataPath = this.getMetadataPath(
            documentUrl,
            portionSelector,
          );
          const content = await readFile(metadataPath, "utf8");
          return parse(content) as DocumentMetadata;
        } catch (error) {
          return null;
        }
      },

      create: async (
        documentUrl: string,
        staticMetadata: StaticMetadata,
        contentHash: string,
        portionSelector?: string,
      ): Promise<DocumentMetadata> => {
        const metadataPath = this.getMetadataPath(documentUrl, portionSelector);

        try {
          await access(metadataPath);
          throw new Error(
            `Metadata already exists for document: ${documentUrl}`,
          );
        } catch (error: any) {
          if (error.code !== "ENOENT") {
            throw error;
          }
        }

        const metadata: DocumentMetadata = {
          document_url: documentUrl,
          portion_selector: portionSelector,
          static_metadata: staticMetadata,
          history: [
            {
              timestamp: new Date().toISOString(),
              content_hash: contentHash,
            },
          ],
        };

        await writeFile(metadataPath, stringify(metadata), "utf8");
        return metadata;
      },

      update: async (
        documentUrl: string,
        contentHash: string,
        portionSelector?: string,
        llmAnalysis?: LLMAnalysis,
        embedding?: Embedding,
      ): Promise<DocumentMetadata> => {
        const existing = await this.metadata.get(documentUrl, portionSelector);
        if (!existing) {
          throw new Error(`No metadata found for document: ${documentUrl}`);
        }

        const newEntry: HistoryEntry =
          contentHash === ""
            ? {
                timestamp: new Date().toISOString(),
                deleted: true,
              }
            : {
                timestamp: new Date().toISOString(),
                content_hash: contentHash,
                llm_analysis: llmAnalysis,
                embedding: embedding,
              };

        existing.history.unshift(newEntry);

        const metadataPath = this.getMetadataPath(documentUrl, portionSelector);
        await writeFile(metadataPath, stringify(existing), "utf8");
        return existing;
      },
    };
  }

  cleanup() {
    this.fileWatcher.cleanup();
  }

  private getMetadataPath(
    documentUrl: string,
    portionSelector?: string,
  ): string {
    const urlSafe = encodeURIComponent(documentUrl).replace(/%/g, "_");
    const selectorPart = portionSelector
      ? `_${encodeURIComponent(portionSelector).replace(/%/g, "_")}`
      : "";
    return join(
      this.baseDir,
      this.config.metadata_directory,
      `${urlSafe}${selectorPart}.yaml`,
    );
  }
}

export interface KnowledgeBaseConfig {
  watch_directories: WatchConfig[];
  default_llm: string;
  default_embedding_model: string;
  metadata_directory: string;
  cache_directory: string;
}

export interface DocumentMetadata {
  document_url: string;
  portion_selector?: string;
  static_metadata: StaticMetadata;
  history: HistoryEntry[];
}

export type HistoryEntry =
  | {
      timestamp: string;
      content_hash: string;
      llm_analysis?: LLMAnalysis;
      embedding?: Embedding;
    }
  | {
      timestamp: string;
      deleted: true;
    };

export interface StaticMetadata {
  auth_info_url?: string;
  content_type: string;
  created_date: string;
}

export interface LLMAnalysis {
  summary_url: string;
  llm_id: string;
  prompt_url: string;
}

export interface Embedding {
  vector_url: string;
  model: string;
}
