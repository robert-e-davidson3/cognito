import type { LLMClient, QueryResponse } from "../llm/common.js";

export class TestLLMClient implements LLMClient {
  readonly cheapModel = "test-cheap";
  readonly qualityModel = "test-quality";

  public cheapQueries: string[] = [];
  public qualityQueries: string[] = [];
  public mockResponses: Map<string, string> = new Map();

  async cheapQuery(content: string): Promise<QueryResponse> {
    this.cheapQueries.push(content);
    return {
      content:
        this.mockResponses.get(content) || `Test response for: ${content}`,
      tokenUsage: {
        inputTokens: content.length,
        outputTokens: 20,
        totalTokens: content.length + 20,
      },
    };
  }

  async qualityQuery(content: string): Promise<QueryResponse> {
    this.qualityQueries.push(content);
    return {
      content:
        this.mockResponses.get(content) || `Test response for: ${content}`,
      tokenUsage: {
        inputTokens: content.length,
        outputTokens: 20,
        totalTokens: content.length + 20,
      },
    };
  }

  setMockResponse(query: string, response: string): void {
    this.mockResponses.set(query, response);
  }

  reset(): void {
    this.cheapQueries = [];
    this.qualityQueries = [];
    this.mockResponses.clear();
  }
}
