import { writeFile, mkdir, readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { stringify, parse } from "yaml";
import { FileWatcher, WatchConfig } from "../server/watcher.js";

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
    // Here you would implement the logic to update metadata when files change
    // For now, this is a placeholder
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

        const newEntry: HistoryEntry = {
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

export interface HistoryEntry {
  timestamp: string;
  content_hash: string;
  llm_analysis?: LLMAnalysis;
  embedding?: Embedding;
}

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
