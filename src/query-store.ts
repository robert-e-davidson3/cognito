import { readFile, writeFile } from "fs/promises";
import { existsSync } from "fs";
import { parse, stringify } from "yaml";
import type { QueryContext, QueryHistory } from "./types.js";

function parseQueryHistory(response: string, context: string): QueryHistory {
  try {
    return parse(response);
  } catch (err) {
    console.error(
      `Failed to parse Query History at ${context}. Content was:\n${response}`,
    );
    throw new Error(`Failed to parse YAML from ${context}: ${err}`);
  }
}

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
      writeFile(this.historyPath, stringify(emptyHistory));
    }
  }

  async addQuery(query: QueryContext): Promise<void> {
    const content = await readFile(this.historyPath, "utf8");
    const history = parseQueryHistory(content, this.historyPath);

    history.queries.push(query);

    await writeFile(this.historyPath, stringify(history));
  }

  async getQueries(): Promise<QueryContext[]> {
    const content = await readFile(this.historyPath, "utf8");
    const history = parseQueryHistory(content, this.historyPath);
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
