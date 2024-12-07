import fs from "fs";
import crypto from "crypto";
import path from "path";
import yaml from "yaml";
import type {
  DocumentRef,
  DocumentSummaryFile,
  DocumentSummaryContent,
} from "./types";

export interface DocumentStoreConfig {
  summaryDirPath: string;
  // Path to a file containing newline-separated list of paths to watch
  documentListPath: string;
}

export class DocumentStore {
  private docPaths = new Set<string>();
  private summaryDirPath: string;

  constructor(config: DocumentStoreConfig) {
    this.summaryDirPath = config.summaryDirPath;
    fs.mkdirSync(this.summaryDirPath, { recursive: true });

    // Read paths from file
    const content = fs.readFileSync(config.documentListPath, "utf8");
    const paths = content.split("\n").filter((p) => p.trim());
    paths.forEach((p) => this.docPaths.add(p));
  }

  async addDocument(path: string): Promise<DocumentRef> {
    const content = await fs.promises.readFile(path);
    const hashSha256Hex = crypto
      .createHash("sha256")
      .update(content)
      .digest("hex");

    this.docPaths.add(path);
    return { path, hashSha256Hex };
  }

  removeDocument(path: string): void {
    this.docPaths.delete(path);
  }

  private getSummaryPath(docPath: string): string {
    return path.join(this.summaryDirPath, `${docPath}.yaml`);
  }

  async saveSummary(
    docPath: string,
    hashSha256Hex: string,
    content: DocumentSummaryContent,
    model: string,
  ): Promise<void> {
    const summaryPath = this.getSummaryPath(docPath);
    let summaryFile: DocumentSummaryFile;

    try {
      const existingContent = await fs.promises.readFile(summaryPath, "utf8");
      summaryFile = yaml.parse(existingContent);
    } catch (err) {
      summaryFile = {
        path: docPath,
        summaries: [],
      };
    }

    const stats = await fs.promises.stat(docPath);

    summaryFile.summaries.push({
      hashSha256Hex,
      fileSizeBytes: stats.size,
      extractedAtUnixMs: Date.now(),
      model,
      content,
    });

    await fs.promises.mkdir(path.dirname(summaryPath), { recursive: true });
    await fs.promises.writeFile(summaryPath, yaml.stringify(summaryFile));
  }

  async getSummaries(docPath: string): Promise<DocumentSummaryFile | null> {
    try {
      const content = await fs.promises.readFile(
        this.getSummaryPath(docPath),
        "utf8",
      );
      return yaml.parse(content);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async getLatestSummary(
    docPath: string,
  ): Promise<DocumentSummaryContent | null> {
    const summaries = await this.getSummaries(docPath);
    if (!summaries || summaries.summaries.length === 0) return null;
    return summaries.summaries[summaries.summaries.length - 1].content;
  }

  async needsUpdate(docPath: string): Promise<boolean> {
    const summaries = await this.getSummaries(docPath);
    if (!summaries || summaries.summaries.length === 0) return true;

    const content = await fs.promises.readFile(docPath);
    const currentHashSha256Hex = crypto
      .createHash("sha256")
      .update(content)
      .digest("hex");

    return (
      currentHashSha256Hex !==
      summaries.summaries[summaries.summaries.length - 1].hashSha256Hex
    );
  }

  listDocuments(): string[] {
    return Array.from(this.docPaths);
  }
}
