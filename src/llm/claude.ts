import Anthropic from "@anthropic-ai/sdk";

import { LLMClient, QueryResponse } from "./common.js";

export class ClaudeClient implements LLMClient {
  private client: Anthropic;
  readonly cheapModel: string;
  readonly qualityModel: string;

  constructor(config: ClaudeConfig) {
    this.client = new Anthropic({ apiKey: config.apiKey });
    this.cheapModel = config.cheapModel;
    this.qualityModel = config.qualityModel;
  }

  private async sendMessage(
    content: string,
    model: string,
  ): Promise<QueryResponse> {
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

  async embedding(content: string): Promise<number[]> {
    throw new Error("ClaudeClient does not support embeddings");
  }
}

interface ClaudeConfig {
  apiKey: string;
  cheapModel: string;
  qualityModel: string;
}

export function makeClaudeConfig(cfg: Partial<ClaudeConfig>): ClaudeConfig {
  if (!cfg.apiKey) throw new Error("Missing Claude API key");
  return {
    apiKey: cfg.apiKey,
    cheapModel: DEFAULT_CHEAP_CLAUDE_MODEL,
    qualityModel: DEFAULT_QUALITY_CLAUDE_MODEL,
  };
}

export const DEFAULT_CHEAP_CLAUDE_MODEL = "claude-3-haiku-20240307";
export const DEFAULT_QUALITY_CLAUDE_MODEL = "claude-3-sonnet-20240229";
