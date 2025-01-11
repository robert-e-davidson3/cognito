import { OllamaClient } from "./ollama.js";
import { ClaudeClient, makeClaudeConfig } from "./claude.js";
import { DeepSeekClient } from "./deepseek.js";
import { LLMClient, QueryResponse } from "./client.js";
import { Message, Messages } from "./message.js";

export const MODELS = ["ollama", "deepseek", "claude"] as const;
export type Model = (typeof MODELS)[number];

export {
  OllamaClient,
  ClaudeClient,
  makeClaudeConfig,
  DeepSeekClient,
  Message,
  Messages,
};
export type { LLMClient, QueryResponse };
