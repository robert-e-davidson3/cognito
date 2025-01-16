import { DocumentRef } from "./ref.js";

export interface DocumentMetadata {
  ref: DocumentRef;
  sizeBytes?: number;
  summary?: Summary;
  embedding?: Embedding;
}

// Analysis of a document (or portion thereof) using an LLM.
export interface Summary {
  summary: string;
  model: string; // ex: "claude-3-haiku-20240307""
  prompt: DocumentRef;
  tokenUsage?: TokenUsage;
}

// Embedding used for similarity analysis of documents.
export interface Embedding {
  model: string; // ex: "claude-3-haiku-20240307"
  vector: number[];
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}
