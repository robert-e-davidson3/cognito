import { Embedding } from "./embedding.js";

export interface LLMClient {
  cheapModel: string;
  qualityModel: string;
  cheapQuery(content: string): Promise<QueryResponse>;
  qualityQuery(content: string): Promise<QueryResponse>;
  embedding(content: string): Promise<Embedding>;
}

export interface QueryResponse {
  content: string;
  tokenUsage: TokenUsage;
}

export interface TokenUsage {
  inputTokens: number; // 0 if unknown
  outputTokens: number; // 0 if unknown
  totalTokens: number;
}
