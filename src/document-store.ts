import { createHash } from "crypto";
import { mkdir, readFile, stat, writeFile } from "fs/promises";
import { mkdirSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { parse, stringify } from "yaml";
import type {
  DocumentRef,
  DocumentSummaryFile,
  DocumentSummaryContent,
  TokenUsage,
} from "./types.js";

export interface DocumentStoreConfig {
  summaryDirPath: string;
  documentListPath: string;
}

export class DocumentStore {
  private docPaths = new Set<string>();
  private summaryDirPath: string;

  constructor(config: DocumentStoreConfig) {
    this.summaryDirPath = config.summaryDirPath;
    mkdirSync(this.summaryDirPath, { recursive: true });

    const content = readFileSync(config.documentListPath, "utf8");
    const paths = content.split("\n").filter((p) => p.trim());
    paths.forEach((p) => this.docPaths.add(p));
  }

  async addDocument(path: string): Promise<DocumentRef> {
    const content = await readFile(path);
    const hashSha256Hex = createHash("sha256").update(content).digest("hex");

    this.docPaths.add(path);
    return { path, hashSha256Hex };
  }

  removeDocument(path: string): void {
    this.docPaths.delete(path);
  }

  private getSummaryPath(docPath: string): string {
    return join(this.summaryDirPath, `${docPath}.yaml`);
  }

  async saveSummary(
    docPath: string,
    hashSha256Hex: string,
    content: DocumentSummaryContent,
    model: string,
    inputTokens: number,
    outputTokens: number,
  ): Promise<void> {
    const summaryPath = this.getSummaryPath(docPath);
    let summaryFile: DocumentSummaryFile;

    try {
      const existingContent = await readFile(summaryPath, "utf8");
      summaryFile = parse(existingContent);
    } catch (err) {
      summaryFile = {
        path: docPath,
        summaries: [],
      };
    }

    const stats = await stat(docPath);

    summaryFile.summaries.push({
      hashSha256Hex,
      fileSizeBytes: stats.size,
      extractedAtUnixMs: Date.now(),
      model,
      content,
      tokenUsage: {
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
    });

    await mkdir(dirname(summaryPath), { recursive: true });
    await writeFile(summaryPath, stringify(summaryFile));
  }

  async getSummaries(docPath: string): Promise<DocumentSummaryFile | null> {
    try {
      const content = await readFile(this.getSummaryPath(docPath), "utf8");
      return parse(content);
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

    const content = await readFile(docPath);
    const currentHashSha256Hex = createHash("sha256")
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
