import Anthropic from "@anthropic-ai/sdk";

export interface ClaudeConfig {
  apiKey: string;
  cheapModel: string;
  qualityModel: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface QueryResponse {
  content: string;
  tokenUsage: TokenUsage;
}

export class ClaudeClient {
  private client: Anthropic;
  readonly cheapModel: string;
  readonly qualityModel: string;

  constructor(config: ClaudeConfig) {
    this.client = new Anthropic({ apiKey: config.apiKey });
    this.cheapModel = config.cheapModel;
    this.qualityModel = config.qualityModel;
  }

  async sendMessage(content: string, model: string): Promise<QueryResponse> {
    const message = await this.client.messages.create({
      model,
      max_tokens: 4096,
      messages: [
        {
          role: "user",
          content,
        },
      ],
    });

    const contentPart = message.content[0];
    if (contentPart.type !== "text") {
      throw new Error(
        `Unexpected response type from Claude API: ${JSON.stringify(contentPart, null, 2)}`,
      );
    }

    return {
      content: contentPart.text,
      tokenUsage: {
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
        totalTokens: message.usage.input_tokens + message.usage.output_tokens,
      },
    };
  }

  async cheapQuery(content: string): Promise<QueryResponse> {
    return this.sendMessage(content, this.cheapModel);
  }

  async qualityQuery(content: string): Promise<QueryResponse> {
    return this.sendMessage(content, this.qualityModel);
  }
}
