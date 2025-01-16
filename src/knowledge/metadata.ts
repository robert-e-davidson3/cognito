import { DocumentRef, ExcerptRef, Versioned } from "./ref.js";

// Describes document.
// If the ref is versioned then this describes a specific version of the document.
// If unversioned then sizeBytes cannot be defined.
export interface DocumentMetadata {
  ref: DocumentRef | (DocumentRef & Versioned);
  sizeBytes?: number;
  summaries: Summary[];
  embeddings: Embedding[];
}

// Describes a portion of a document.
// If the ref.doc is versioned then this describes a portion of a specific
// version of the document.
// If ref.doc is unversioned then sizeBytes cannot be defined.
export interface ExcerptMetadata {
  ref: ExcerptRef;
  sizeBytes?: number;
  summaries: Summary[];
  embeddings: Embedding[];
}

// Analysis of a document (or portion thereof) using an LLM.
// Prompt is always versioned.
export interface Summary {
  summary: string;
  model: string; // ex: "claude-3-haiku-20240307""
  prompt: DocumentRef & Versioned;
}

// Embedding used for similarity analysis of documents.
// Prompt is always versioned.
export interface Embedding {
  vector: number[];
  model: string; // ex: "claude-3-haiku-20240307"
  prompt: DocumentRef & Versioned;
}
