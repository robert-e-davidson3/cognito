import type { LLMClient, QueryResponse, Message } from "../llm/index.js";

export class TestLLMClient implements LLMClient {
  readonly cheapModel = "test-cheap";
  readonly qualityModel = "test-quality";

  public cheapQueries: string[] = [];
  public qualityQueries: string[] = [];
  public mockResponses: Map<string, string> = new Map();

  async cheapQuery(message: string | Message[]): Promise<QueryResponse> {
    return this.generateResponse(message);
  }

  async qualityQuery(message: string | Message[]): Promise<QueryResponse> {
    return this.generateResponse(message);
  }

  private generateResponse(message: string | Message[]): QueryResponse {
    const content =
      typeof message === "string"
        ? message
        : message.map((m) => m.content).join(", ");
    return {
      content: `Test response for: ${content}`,
      tokenUsage: {
        inputTokens: 10,
        outputTokens: 10,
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
