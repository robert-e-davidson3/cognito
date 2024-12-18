export interface DocumentRef {
  path: string;
  hashSha256Hex: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

// For storing the summary history of a single document
export interface DocumentSummaryFile {
  path: string;
  summaries: Array<{
    hashSha256Hex: string;
    fileSizeBytes: number;
    extractedAtUnixMs: number;
    model: string;
    tokenUsage: TokenUsage;
    content: DocumentSummaryContent;
  }>;
}

// Union type for different kinds of summaries
export type DocumentSummaryContent =
  | EmailSummaryContent
  | CodeSummaryContent
  | TextSummaryContent;

// Base interface for all summary types
interface BaseSummaryContent {
  summary: string;
  meta?: string;
}

export interface EmailSummaryContent extends BaseSummaryContent {
  type: "email";
  participants: Array<{
    name: string;
    email?: string;
    address?: string;
  }>;
  interesting_facts?: string[];
  key_points?: string[];
}

export interface CodeSummaryContent extends BaseSummaryContent {
  type: "code";
  language: string;
  imports?: string[];
  functions: Array<{
    name: string;
    parameters: Array<{
      name: string;
      type: string;
    }>;
    return_type: string;
    throws?: string[];
    docstring: {
      exists: boolean;
      matches_implementation: boolean | "unknown";
    };
    summary?: string;
  }>;
}

export interface TextSummaryContent extends BaseSummaryContent {
  type: "text";
  interesting_facts?: string[];
  key_points?: string[];
}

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
