import { QueryResponse, LLMClient } from "./client.js";
import type { Message } from "./message.js";
import fetch from "node-fetch";

export class OllamaClient implements LLMClient {
  constructor(
    readonly cheapModel: string = "llama3.2",
    readonly qualityModel: string = "llama3.2",
  ) {}

  private async sendMessage(
    message: string | Message[],
    model: string,
  ): Promise<QueryResponse> {
    const messages =
      typeof message === "string"
        ? [{ role: "user", content: message }]
        : message.map((m) => ({
            role: m.role === "user" ? "user" : "assistant",
            content: m.content,
          }));

    const response = await fetch("http://localhost:11434/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Ollama request failed (${response.status}): ${error}`);
    }

    const result = (await response.json()) as OllamaResponse;
    return {
      content: result.message.content,
      tokenUsage: {
        inputTokens: result.prompt_eval_count,
        outputTokens: result.eval_count,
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

interface OllamaResponse {
  message: {
    role: "assistant";
    content: string;
  };
  eval_count: number;
  prompt_eval_count: number;
  eval_duration: number;
  prompt_eval_duration: number;
  done: boolean;
  done_reason?: string;
}
