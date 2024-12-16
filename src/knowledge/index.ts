import { writeFile, mkdir, readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { stringify, parse } from "yaml";

export class KnowledgeBase {
  constructor(
    private config: KnowledgeBaseConfig,
    private baseDir: string,
  ) {}

  static async create(
    config: KnowledgeBaseConfig,
    baseDir: string,
  ): Promise<KnowledgeBase> {
    const kb = new KnowledgeBase(config, baseDir);
    await mkdir(join(baseDir, config.metadata_directory), { recursive: true });
    await mkdir(join(baseDir, config.cache_directory), { recursive: true });
    return kb;
  }

  static async load(baseDir: string): Promise<KnowledgeBase> {
    try {
      const configPath = join(baseDir, "config.yaml");
      const configText = await readFile(configPath, "utf8");
      const config = parse(configText) as KnowledgeBaseConfig;
      return new KnowledgeBase(config, baseDir);
    } catch (error) {
      throw new Error(
        "Failed to load existing knowledge base. If this is a new knowledge base, use create() instead.",
      );
    }
  }

  async serialize(path: string): Promise<void> {
    await writeFile(path, stringify(this.config), "utf8");
  }

  get watcher() {
    return {
      get: (): ReadonlyArray<WatchDirectory> => {
        return this.config.watch_directories;
      },

      add: (dirPath: string, patterns: string[], recursive: boolean): void => {
        this.config.watch_directories.push({
          path: dirPath,
          patterns,
          recursive,
        });
      },

      remove: (dirPath: string): boolean => {
        const initialCount = this.config.watch_directories.length;
        this.config.watch_directories = this.config.watch_directories.filter(
          (wd) => wd.path !== dirPath,
        );
        return this.config.watch_directories.length < initialCount;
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
  watch_directories: WatchDirectory[];
  default_llm: string;
  default_embedding_model: string;
  metadata_directory: string;
  cache_directory: string;
}

export interface WatchDirectory {
  path: string;
  patterns: string[];
  recursive: boolean;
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
