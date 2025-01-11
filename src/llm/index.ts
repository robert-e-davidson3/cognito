import { OllamaClient } from "./ollama.js";
import { ClaudeClient, makeClaudeConfig } from "./claude.js";
import { DeepSeekClient } from "./deepseek.js";
import { LLMClient } from "./common.js";

// Supported models
// First is "ollama" so the default does not cost money.
export const MODELS = ["ollama", "deepseek", "claude"] as const;
export type Model = (typeof MODELS)[number];

export { OllamaClient, ClaudeClient, makeClaudeConfig, DeepSeekClient };
export type { LLMClient };
