import Anthropic from "@anthropic-ai/sdk";
import fetch from "node-fetch";

import { RateLimitConfig } from "./rate-limiter.js";

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface QueryResponse {
  content: string;
  tokenUsage: TokenUsage;
}

export interface LLMClient {
  cheapQuery(content: string): Promise<QueryResponse>;
  qualityQuery(content: string): Promise<QueryResponse>;
}

interface ClaudeConfig {
  apiKey: string;
  cheapModel: string;
  qualityModel: string;
}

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
}

// Example configuration for Anthropic API
export const ANTHROPIC_RATE_LIMIT_CONFIG: RateLimitConfig = {
  maxCallsPerWindow: 5, // Adjust based on your tier
  windowMs: 60 * 1000, // 1 minute
  retryDelayMs: 2000, // 2 seconds
  maxRetries: 3,
};

interface OllamaResponse {
  response: string;
  eval_count: number;
  prompt_eval_count: number;
  eval_duration: number;
  prompt_eval_duration: number;
  done: boolean;
  done_reason?: string;
}

export class OllamaClient implements LLMClient {
  constructor(
    private cheapModel: string = "llama3.2",
    private qualityModel: string = "llama3.2",
  ) {}

  private async query(content: string, model: string): Promise<QueryResponse> {
    const token_count = content.length; // TODO actually count tokens
    // const tokenizer = await LlamaTokenizer.from_pretrained("llama");
    // const token_count = tokenizer.encode(content).length;
    console.log("Querying Ollama:", { model, content, token_count });
    const response = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt: content,
        stream: false,
        // raw: true,
        options: {
          // num_ctx: 1024 * 8,
          num_ctx: token_count,
        },
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error("Ollama error:", error);
      throw new Error(`Ollama request failed (${response.status}): ${error}`);
    }

    const result = (await response.json()) as OllamaResponse;
    console.log("Ollama response:", result);

    return {
      content: result.response,
      tokenUsage: {
        inputTokens: result.prompt_eval_count,
        outputTokens: result.eval_count,
        totalTokens: result.prompt_eval_count + result.eval_count,
      },
    };
  }

  async cheapQuery(content: string): Promise<QueryResponse> {
    return this.query(content, this.cheapModel);
  }

  async qualityQuery(content: string): Promise<QueryResponse> {
    return this.query(content, this.qualityModel);
  }
}

// Example configuration for Ollama local API
export const OLLAMA_RATE_LIMIT_CONFIG: RateLimitConfig = {
  maxCallsPerWindow: 10, // Adjust based on your setup
  windowMs: 60 * 1000, // 1 minute
  retryDelayMs: 1000, // 1 second
  maxRetries: 3,
};
