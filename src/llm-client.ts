import Anthropic from "@anthropic-ai/sdk";
import fetch from "node-fetch";

// Supported models
// First is "ollama" so the default does not cost money.
export const MODELS = ["ollama", "claude"] as const;
export type Model = (typeof MODELS)[number];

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
  cheapModel: string;
  qualityModel: string;
  cheapQuery(content: string): Promise<QueryResponse>;
  qualityQuery(content: string): Promise<QueryResponse>;
}

interface ClaudeConfig {
  apiKey: string;
  cheapModel: string;
  qualityModel: string;
}

export const DEFAULT_CHEAP_CLAUDE_MODEL = "claude-3-haiku-20240307";
export const DEFAULT_QUALITY_CLAUDE_MODEL = "claude-3-sonnet-20240229";

export function makeClaudeConfig(cfg: Partial<ClaudeConfig>): ClaudeConfig {
  if (!cfg.apiKey) throw new Error("Missing Claude API key");
  return {
    apiKey: cfg.apiKey,
    cheapModel: DEFAULT_CHEAP_CLAUDE_MODEL,
    qualityModel: DEFAULT_QUALITY_CLAUDE_MODEL,
  };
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
    readonly cheapModel: string = "llama3.2",
    readonly qualityModel: string = "llama3.2",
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
