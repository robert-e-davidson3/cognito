export interface DocumentMetadata {
  ref: DocumentRef;
  sizeBytes?: number;
  summary?: Summary;
  embedding?: Embedding;
}

// Document Reference has four kinds of reference, in two dimensions:
// - Full vs Excerpt
//   - Full: The whole document.
//   - Excerpt: A portion of the document. (selector is not null)
// - Head vs Version
//   - Head: The latest version of the document.
//   - Version: A specific version of the document. (hash is not null)
export interface DocumentRef {
  // Document URL. Might include # and such.
  url: string;
  // Optional selector for a portion of the document.
  // Useful when the # and such for the URL are misused by the server.
  selector?: string;
  // Hash of the document - for specifying a specific version.
  hash?: string;
  // When the hash was created; for narrowing down search.
  timestampUnixMs?: number;
  // Authentication info or anything else useful for fetching the document.
  access?: string;
}

export function documentRefString(ref: DocumentRef): string {
  let s = `DocumentRef(${ref.url}`;
  s += ref.selector ? `,${ref.selector}` : ",null";
  s += ref.hash ? `,${ref.hash}` : ",null";
  s += ref.timestampUnixMs ? `,${ref.timestampUnixMs}` : ",null";
  s += ref.access ? "secret" : ",null";
  return s + ")";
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

export type Access = NoAuthNeeded | BasicAuthAccess | OAuthAccess;

export interface NoAuthNeeded {
  kind: "none";
}

export interface OAuthAccess {
  kind: "oauth";
  accessToken: string;
  tokenType: string;
  expiresIn?: number;
  refreshToken?: string;
}

export interface BasicAuthAccess {
  kind: "basic_auth";
  username: string;
  password: string;
}
