import { QueryResponse, LLMClient } from "./common.js";
import { Embedding } from "./embedding.js";
import fetch from "node-fetch";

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

  async embedding(content: string): Promise<Embedding> {
    throw new Error("Not implemented");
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
