import { Message } from "./message.js";

export interface LLMClient {
  cheapModel: string;
  qualityModel: string;
  cheapQuery(messageOrThread: string | Message[]): Promise<QueryResponse>;
  qualityQuery(messageOrThread: string | Message[]): Promise<QueryResponse>;
}

export interface QueryResponse {
  content: string;
  tokenUsage: TokenUsage;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}
