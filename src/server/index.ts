import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createRoutes } from "./routes.js";
import { KnowledgeBase, KnowledgeBaseConfig } from "../knowledge/index.js";
import {
  LLMClient,
  ClaudeClient,
  makeClaudeConfig,
  Model,
  MODELS,
  OllamaClient,
} from "../llm-client.js";
import dotenv from "dotenv";

dotenv.config();

// Get __dirname equivalent in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();

const port = process.env.PORT || 3000;

const llmModel: Model = (() => {
  const model = process.env.LLM_MODEL as Model;
  return MODELS.includes(model) ? model : MODELS[0];
})();

const llm: LLMClient = (() => {
  switch (llmModel) {
    case "ollama":
      return new OllamaClient();
    case "claude": {
      const apiKey = process.env.CLAUDE_API_KEY;
      return new ClaudeClient(makeClaudeConfig({ apiKey }));
    }
    default:
      throw new Error(`Invalid LLM model: ${llmModel}`);
  }
})();

// Initialize watchers and stores
const knowledgeDir = join(__dirname, "knowledge");
let knowledge: Promise<KnowledgeBase>;
try {
  knowledge = KnowledgeBase.load(knowledgeDir, llm);
} catch {
  const config: KnowledgeBaseConfig = {
    watch_directories: [],
  };
  knowledge = KnowledgeBase.create(config, knowledgeDir, llm);
}

// Cleanup on exit
process.on("SIGINT", () => {
  knowledge.then((k) => k.cleanup());
  process.exit();
});

knowledge.then((knowledge) => {
  // Parse JSON bodies
  app.use(express.json());

  // Serve static files from dist/public
  app.use(express.static(join(__dirname, "public")));

  // API
  app.use("/api", createRoutes(knowledge, __dirname));

  app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
  });
});
