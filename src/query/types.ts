import { DocumentRef, TokenUsage } from "../knowledge/index.js";

export interface QueryContext {
  id: string; // Unique identifier for the query
  question: string;
  includedRefs: DocumentRef[];
  totalInputChars: number;
  responseChars: number;
  timestampUnixMs: number;
  response: string;
  model: string;
  tokenUsage: TokenUsage;
  previousQueryId?: string; // Reference to previous query for chat continuity
}

export interface QueryHistory {
  path: string;
  queries: QueryContext[];
}
