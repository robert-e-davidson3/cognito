import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createRoutes } from "./routes.js";
import { KnowledgeBase, KnowledgeBaseConfig } from "../knowledge/index.js";

// Get __dirname equivalent in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const port = 3000;

// Initialize watchers and stores
const knowledgeDir = join(__dirname, "knowledge");
let knowledge: Promise<KnowledgeBase>;
try {
  knowledge = KnowledgeBase.load(knowledgeDir);
} catch {
  const config: KnowledgeBaseConfig = {
    watch_directories: [],
    default_llm: "claude-3-haiku-20240307",
    default_embedding_model: "Xenova/all-MiniLM-L6-v2",
  };
  knowledge = KnowledgeBase.create(config, knowledgeDir);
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
