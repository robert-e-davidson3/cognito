import Anthropic from "@anthropic-ai/sdk";
import { LLMClient, QueryResponse } from "./client.js";
import type { Message } from "./message.js";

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
    message: string | Message[],
    model: string,
  ): Promise<QueryResponse> {
    const messages: Anthropic.MessageParam[] =
      typeof message === "string"
        ? [{ role: "user", content: message }]
        : message.map((m) => ({
            role: m.role === "user" ? "user" : "assistant",
            content: m.content,
          }));

    const response = await this.client.messages.create({
      model,
      max_tokens: 4096,
      messages,
    });

    const contentPart = response.content[0];
    if (contentPart.type !== "text") {
      throw new Error(
        `Unexpected response type from Claude API: ${JSON.stringify(contentPart, null, 2)}`,
      );
    }

    return {
      content: contentPart.text,
      tokenUsage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
    };
  }

  async cheapQuery(message: string | Message[]): Promise<QueryResponse> {
    return this.sendMessage(message, this.cheapModel);
  }

  async qualityQuery(message: string | Message[]): Promise<QueryResponse> {
    return this.sendMessage(message, this.qualityModel);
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
