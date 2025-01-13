import dotenv from "dotenv";
import { execSync } from "child_process";
import { OllamaClient } from "./ollama.js";
import { ClaudeClient, makeClaudeConfig } from "./claude.js";
import { DeepSeekClient } from "./deepseek.js";
import { LLMClient, QueryResponse } from "./client.js";
import { Message, Messages } from "./message.js";

export const MODELS = ["ollama", "deepseek", "claude"] as const;
export type Model = (typeof MODELS)[number];

export function pickFromEnv(): LLMClient {
  return makeDefaultClient(modelFromEnv());
}

// Tries to load each model in sequence, same order as MODELS.
function modelFromEnv(): Model {
  dotenv.config(); // idempotent

  const { PREFERRED_LLM_MODEL, ANTHROPIC_API_KEY, DEEPSEEK_API_KEY } =
    process.env;

  if (PREFERRED_LLM_MODEL) {
    if (!MODELS.includes(PREFERRED_LLM_MODEL as Model)) {
      throw new Error(
        `PREFERRED_LLM_MODEL must be one of: ${MODELS.join(", ")}`,
      );
    }
    return PREFERRED_LLM_MODEL as Model;
  }

  for (const modelName of MODELS) {
    switch (modelName) {
      case "ollama":
        try {
          execSync("ollama --version");
          return modelName;
        } catch {
          continue;
        }
      case "claude":
        if (ANTHROPIC_API_KEY) {
          return modelName;
        }
        break;
      case "deepseek":
        if (DEEPSEEK_API_KEY) {
          return modelName;
        }
        break;
      default:
        throw new Error(`Unknown model: ${modelName}`);
    }
  }
  throw new Error("No available model");
}

export function makeDefaultClient(model: Model): LLMClient {
  dotenv.config(); // idempotent
  switch (model) {
    case "ollama":
      return new OllamaClient();
    case "claude": {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey)
        throw new Error("ANTHROPIC_API_KEY is required for claude model");
      return new ClaudeClient(makeClaudeConfig({ apiKey }));
    }
    case "deepseek": {
      const apiKey = process.env.DEEPSEEK_API_KEY;
      if (!apiKey)
        throw new Error("DEEPSEEK_API_KEY is required for deepseek model");
      return new DeepSeekClient(apiKey);
    }
  }
}

export {
  OllamaClient,
  ClaudeClient,
  makeClaudeConfig,
  DeepSeekClient,
  Message,
  Messages,
};
export type { LLMClient, QueryResponse };
