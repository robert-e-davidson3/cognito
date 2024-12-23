import { readFile, writeFile } from "fs/promises";
import { existsSync } from "fs";
import type { QueryContext, QueryHistory } from "./types.js";
import { jsonify, parseJsonResponse } from "./summarize/common.js";

export class QueryStore {
  private historyPath: string;

  constructor(historyPath: string) {
    this.historyPath = historyPath;
    this.ensureHistoryFileExists();
  }

  private ensureHistoryFileExists(): void {
    if (!existsSync(this.historyPath)) {
      const emptyHistory: QueryHistory = {
        path: this.historyPath,
        queries: [],
      };
      writeFile(this.historyPath, jsonify(emptyHistory));
    }
  }

  async addQuery(query: QueryContext): Promise<void> {
    const content = await readFile(this.historyPath, "utf8");
    const history = parseJsonResponse<QueryHistory>(content, this.historyPath);

    history.queries.push(query);

    await writeFile(this.historyPath, JSON.stringify(history));
  }

  async getQueries(): Promise<QueryContext[]> {
    const content = await readFile(this.historyPath, "utf8");
    const history = parseJsonResponse<QueryHistory>(content, this.historyPath);
    return history.queries;
  }

  async getQueriesAfter(timestampUnixMs: number): Promise<QueryContext[]> {
    const queries = await this.getQueries();
    return queries.filter((q) => q.timestampUnixMs > timestampUnixMs);
  }

  async getQueriesInvolvingDocument(docPath: string): Promise<QueryContext[]> {
    const queries = await this.getQueries();
    return queries.filter((q) =>
      q.includedRefs.some((ref) => ref.path === docPath),
    );
  }
}
