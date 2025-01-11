export interface LLMClient {
  cheapModel: string;
  qualityModel: string;
  cheapQuery(content: string): Promise<QueryResponse>;
  qualityQuery(content: string): Promise<QueryResponse>;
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
