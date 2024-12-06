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
  meta?: string;
}

export interface EmailSummaryContent extends BaseSummaryContent {
  type: "email";
  participants: Array<{
    name: string;
    email?: string;
    address?: string;
  }>;
  interesting_facts: string[];
  key_points: string[];
  summary: string;
}

export interface CodeSummaryContent extends BaseSummaryContent {
  type: "code";
  language: string;
  functions: string[];
  imports: string[];
  summary: string;
}

export interface TextSummaryContent extends BaseSummaryContent {
  type: "text";
  summary: string;
  key_points: string[];
}

export interface QueryContext {
  question: string;
  includedRefs: DocumentRef[];
  totalInputChars: number;
  responseChars: number;
  timestampUnixMs: number;
  response: string;
}

export interface QueryHistory {
  path: string;
  queries: QueryContext[];
}
