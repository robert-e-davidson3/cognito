// Analysis of a document (or portion thereof) using an LLM.
export interface Summary {
  summary: string;
  model: string; // ex: "claude-3-haiku-20240307""
  prompt: Prompt;
  tokenUsage?: TokenUsage;
}

export interface Prompt {
  prompt: string;
  source_url: string;
  source_hash: string;
}

// Embedding JSON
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
