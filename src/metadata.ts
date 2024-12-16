import { mkdir, readFile, writeFile, unlink, readdir } from "fs/promises";
import { existsSync } from "fs";
import { dirname, join, relative } from "path";
import { parse, stringify } from "yaml";

export type DocumentMetadata = {
  path: string; // Original document path
  lastUpdated: string; // ISO date string
  keywords: string[];
  summary: string;
  similarDocuments?: string[]; // Paths to similar documents
};

export class MetadataStore {
  private storePath: string;

  constructor(storePath: string) {
    this.storePath = storePath;
    this.ensureStoreExists();
  }

  private ensureStoreExists() {
    if (!existsSync(this.storePath)) {
      mkdir(this.storePath, { recursive: true });
    }
  }

  private getMetadataPath(documentPath: string): string {
    // Convert absolute document path to relative path under metadata store
    const relativePath = relative(process.cwd(), documentPath);
    return join(this.storePath, `${relativePath}.yaml`);
  }

  async getMetadata(documentPath: string): Promise<DocumentMetadata | null> {
    const metadataPath = this.getMetadataPath(documentPath);

    try {
      const content = await readFile(metadataPath, "utf8");
      return parse(content);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  async saveMetadata(metadata: DocumentMetadata): Promise<void> {
    const metadataPath = this.getMetadataPath(metadata.path);

    // Ensure directory exists
    await mkdir(dirname(metadataPath), { recursive: true });

    // Save metadata
    const content = stringify(metadata);
    await writeFile(metadataPath, content, "utf8");
  }

  async updateMetadata(
    documentPath: string,
    updates: Partial<DocumentMetadata>,
  ): Promise<void> {
    const existing = (await this.getMetadata(documentPath)) || {
      path: documentPath,
      lastUpdated: new Date().toISOString(),
      keywords: [],
      summary: "",
    };

    await this.saveMetadata({
      ...existing,
      ...updates,
      lastUpdated: new Date().toISOString(),
    });
  }

  async removeMetadata(documentPath: string): Promise<void> {
    const metadataPath = this.getMetadataPath(documentPath);
    try {
      await unlink(metadataPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
  }

  async getAllMetadata(): Promise<DocumentMetadata[]> {
    const allMetadata: DocumentMetadata[] = [];

    async function walkDir(dir: string): Promise<void> {
      const entries = await readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          await walkDir(fullPath);
        } else if (entry.name.endsWith(".yaml")) {
          const content = await readFile(fullPath, "utf8");
          allMetadata.push(parse(content));
        }
      }
    }

    await walkDir(this.storePath);
    return allMetadata;
  }
}
