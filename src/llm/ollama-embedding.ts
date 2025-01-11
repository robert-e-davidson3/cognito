import { EmbeddingClient, EmbeddingResponse } from "./embedding.js";
import fetch from "node-fetch";

export class OllamaEmbedder implements EmbeddingClient {
  constructor(readonly model = "nomic-embed-text") {}

  async embed(content: string): Promise<EmbeddingResponse> {
    const response = await fetch("http://localhost:11434/api/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        prompt: content,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(
        `Ollama embedding request failed (${response.status}): ${error}`,
      );
    }

    const raw = await response.json();
    if (!isOllamaEmbeddingResponse(raw)) {
      throw new Error(
        `Invalid Ollama embedding response: ${JSON.stringify(raw)}`,
      );
    }
    const result = raw as OllamaEmbeddingResponse;

    return {
      embedding: {
        vector: result.embedding,
        model: this.model,
        timestamp: Date.now(),
      },
      usage: result.prompt_eval_count || 0,
    };
  }
}

interface OllamaEmbeddingResponse {
  embedding: number[];
  prompt_eval_count?: number;
}

function isOllamaEmbeddingResponse(x: any): x is OllamaEmbeddingResponse {
  const y = x as OllamaEmbeddingResponse;
  return (
    y &&
    typeof y === "object" &&
    (typeof y.prompt_eval_count === "number" ||
      y.prompt_eval_count === undefined) &&
    Array.isArray(y.embedding) &&
    y.embedding.every((z) => typeof z === "number")
  );
}
