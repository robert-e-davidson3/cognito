import { config } from "dotenv";
import { join } from "path";
import { mkdir } from "fs/promises";
import { ClaudeClient, OllamaClient, type LLMClient } from "../llm-client.js";
import {
  generateCommitEvaluations,
  aggregateEvaluations,
  type TimeRange,
} from "../git-analyzer/git-analyzer.js";

// Load environment variables
config();

// const REPO_PATH = "/home/robert/projects/deprecated/augur/turbo";
const REPO_PATH = "/home/robert/projects/diana/llm/exhortos";
const EVAL_DIR = join(process.cwd(), "temp", "evaluations");
const START = new Date("2024-01-01");
const END = new Date("2024-12-31");
// const START = new Date("2021-03-01");
// const END = new Date("2021-03-28");
const MAX_CHUNK_CHARACTERS = 200000 - 2000; // haiku max minus approx. prompt
// const MAX_CHUNK_CHARACTERS = 10000 - 2000; // decent ollama max minus approx. prompt

async function analyzeCommits(useLLM: "claude" | "ollama") {
  let llm: LLMClient;

  if (useLLM === "claude") {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error(
        "ANTHROPIC_API_KEY environment variable is required for Claude",
      );
    }
    llm = new ClaudeClient({
      apiKey: process.env.ANTHROPIC_API_KEY,
      cheapModel: "claude-3-haiku-20240307",
      qualityModel: "claude-3-sonnet-20240229",
    });
  } else {
    llm = new OllamaClient("llama3.2", "llama3.2");
  }

  const projectGoal = `
    Augur's primary goal is to create a decentralized prediction market platform.
    Key objectives include:
    - Building reliable market creation and resolution
    - Ensuring secure handling of funds and trades
    - Creating an efficient and usable interface
    - Optimizing for gas costs and blockchain performance
  `;

  const teamContext = `
    Development Team Context:
    - Mix of full-time developers and contractors
    - Globally distributed team
    - Focus on blockchain/Solidity development
    - High priority on security and testing
    - Active code review process
  `;

  try {
    console.log(
      `\nGenerating commit evaluations using ${useLLM.toUpperCase()}...`,
    );

    // Create the evaluation directory
    await mkdir(EVAL_DIR, { recursive: true });

    const timeRange: TimeRange = { start: START, end: END };

    // Generate evaluations for each commit
    await generateCommitEvaluations(
      REPO_PATH,
      projectGoal,
      llm,
      EVAL_DIR,
      MAX_CHUNK_CHARACTERS,
      timeRange,
    );

    console.log("\nGenerating overall analysis...");
    const analysis = await aggregateEvaluations(
      EVAL_DIR,
      projectGoal,
      llm,
      teamContext,
    );

    console.log("\nFinal Analysis:");
    console.log(analysis);
  } catch (error) {
    console.error("Error during analysis:", error);
  }
}

// Run test
console.log("Starting commit analysis...");

// Default to Ollama if no preference specified
const preferredLLM = process.argv[2] as "claude" | "ollama" | undefined;

if (preferredLLM) {
  analyzeCommits(preferredLLM).catch(console.error);
} else {
  analyzeCommits("ollama").catch(console.error);
}
