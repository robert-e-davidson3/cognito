// src/test/git-analyzer-test.ts
import { config } from "dotenv";
import { ClaudeClient, OllamaClient, type LLMClient } from "../llm-client.js";
import { analyzeProductivity } from "../git-analyzer.js";

// Load environment variables
config();

const AUGUR_PATH = "/home/robert/projects/deprecated/augur/augur";

async function testProductivityAnalysis(useLLM: "claude" | "ollama") {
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
    console.log(`\nAnalyzing commits using ${useLLM.toUpperCase()}...`);
    const analysis = await analyzeProductivity(AUGUR_PATH, projectGoal, llm, {
      since: "2019-01-01",
      until: "2019-04-01",
      teamContext,
    });

    console.log("\nAnalysis Results:");
    console.log(analysis);
  } catch (error) {
    console.error("Error during analysis:", error);
  }
}

// Run tests with both LLMs
console.log("Starting productivity analysis tests...");

// Default to Ollama if no preference specified
const preferredLLM = process.argv[2] as "claude" | "ollama" | undefined;

if (preferredLLM) {
  testProductivityAnalysis(preferredLLM).catch(console.error);
} else {
  testProductivityAnalysis("ollama").catch(console.error);
}
