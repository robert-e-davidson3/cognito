import OpenAI from "openai";
import { Embedding } from "./embedding.js";
import { LLMClient, QueryResponse } from "./common.js";

export class DeepSeekClient implements LLMClient {
  private client: OpenAI;
  readonly cheapModel: string;
  readonly qualityModel: string;

  constructor(apiKey: string) {
    this.client = new OpenAI({
      baseURL: "https://api.deepseek.com",
      apiKey,
    });
    this.cheapModel = "deepseek-chat";
    this.qualityModel = "deepseek-chat";
  }

  private async sendMessage(
    content: string,
    model: string,
  ): Promise<QueryResponse> {
    const completion = await this.client.chat.completions.create({
      model,
      messages: [
        {
          role: "user",
          content,
        },
      ],
    });
    const response = completion.choices[0].message.content;
    if (response === null) throw new Error(`No response from DeepSeek API`);

    const inputTokens = completion.usage?.prompt_tokens ?? 0;
    const outputTokens = completion.usage?.completion_tokens ?? 0;
    const totalTokens = inputTokens + outputTokens;
    return {
      content: response,
      tokenUsage: { inputTokens, outputTokens, totalTokens },
    };
  }

  async cheapQuery(content: string): Promise<QueryResponse> {
    return this.sendMessage(content, this.cheapModel);
  }

  async qualityQuery(content: string): Promise<QueryResponse> {
    return this.sendMessage(content, this.qualityModel);
  }

  async embedding(content: string): Promise<Embedding> {
    throw new Error("DeepSeek does not support embeddings");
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
