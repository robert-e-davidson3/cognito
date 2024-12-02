// src/metadata.ts
import fs from "fs";
import path from "path";
import yaml from "yaml";

export type DocumentMetadata = {
  path: string; // Original document path
  lastUpdated: string; // ISO date string
  keywords: string[];
  summary: string;
  similarDocuments?: string[]; // Paths to similar documents
  // Can add more metadata fields as needed
};

export class MetadataStore {
  private storePath: string;

  constructor(storePath: string) {
    this.storePath = storePath;
    this.ensureStoreExists();
  }

  private ensureStoreExists() {
    if (!fs.existsSync(this.storePath)) {
      fs.mkdirSync(this.storePath, { recursive: true });
    }
  }

  private getMetadataPath(documentPath: string): string {
    // Convert absolute document path to relative path under metadata store
    const relativePath = path.relative(process.cwd(), documentPath);
    return path.join(this.storePath, `${relativePath}.yaml`);
  }

  async getMetadata(documentPath: string): Promise<DocumentMetadata | null> {
    const metadataPath = this.getMetadataPath(documentPath);

    try {
      const content = await fs.promises.readFile(metadataPath, "utf8");
      return yaml.parse(content);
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
    await fs.promises.mkdir(path.dirname(metadataPath), { recursive: true });

    // Save metadata
    const content = yaml.stringify(metadata);
    await fs.promises.writeFile(metadataPath, content, "utf8");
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

  // For cleanup/maintenance
  async removeMetadata(documentPath: string): Promise<void> {
    const metadataPath = this.getMetadataPath(documentPath);
    try {
      await fs.promises.unlink(metadataPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
  }

  // For migrations/backups
  async getAllMetadata(): Promise<DocumentMetadata[]> {
    const allMetadata: DocumentMetadata[] = [];

    async function walkDir(dir: string): Promise<void> {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walkDir(fullPath);
        } else if (entry.name.endsWith(".yaml")) {
          const content = await fs.promises.readFile(fullPath, "utf8");
          allMetadata.push(yaml.parse(content));
        }
      }
    }

    await walkDir(this.storePath);
    return allMetadata;
  }
}
