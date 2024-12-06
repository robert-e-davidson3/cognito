import fs from "fs";
import yaml from "yaml";
import type { QueryContext, QueryHistory } from "./types";

function parseQueryHistory(response: string, context: string): QueryHistory {
  try {
    return yaml.parse(response);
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
    if (!fs.existsSync(this.historyPath)) {
      const emptyHistory: QueryHistory = {
        path: this.historyPath,
        queries: [],
      };
      fs.writeFileSync(this.historyPath, yaml.stringify(emptyHistory));
    }
  }

  async addQuery(query: QueryContext): Promise<void> {
    const content = await fs.promises.readFile(this.historyPath, "utf8");
    const history = parseQueryHistory(content, this.historyPath);

    history.queries.push(query);

    await fs.promises.writeFile(this.historyPath, yaml.stringify(history));
  }

  async getQueries(): Promise<QueryContext[]> {
    const content = await fs.promises.readFile(this.historyPath, "utf8");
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
