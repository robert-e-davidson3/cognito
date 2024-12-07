export interface DocumentRef {
  path: string;
  hashSha256Hex: string;
}

// For storing the summary history of a single document
export interface DocumentSummaryFile {
  path: string;
  summaries: Array<{
    hashSha256Hex: string;
    fileSizeBytes: number;
    extractedAtUnixMs: number;
    model: string;
    content: DocumentSummaryContent;
  }>;
}

export interface DocumentEmbedding {
  text: string;
  embedding: number[];
  extractedAtUnixMs: number;
  model: string;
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
    summary?: string; // Only include if docstring missing/unreliable
  }>;
}

export interface TextSummaryContent extends BaseSummaryContent {
  type: "text";
  interesting_facts?: string[];
  key_points?: string[];
}

export interface QueryContext {
  question: string;
  includedRefs: DocumentRef[];
  totalInputChars: number;
  responseChars: number;
  timestampUnixMs: number;
  response: string;
  model: string;
}

export interface QueryHistory {
  path: string;
  queries: QueryContext[];
}
