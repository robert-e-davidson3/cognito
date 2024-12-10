// src/test/git-analyzer-test.ts
import { config } from "dotenv";
import { ClaudeClient, ClaudeConfig } from "../claude-client.js";
import { analyzeProductivity } from "../git-analyzer.js";

// Load environment variables
config();

const AUGUR_PATH = "/home/robert/projects/deprecated/augur/augur";

const CLAUDE_CONFIG: ClaudeConfig = {
  apiKey: process.env.ANTHROPIC_API_KEY || "",
  cheapModel: "claude-3-haiku-20240307",
  qualityModel: "claude-3-sonnet-20240229",
};

async function testProductivityAnalysis() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY environment variable is required");
  }

  const claude = new ClaudeClient({
    ...CLAUDE_CONFIG,
    apiKey: process.env.ANTHROPIC_API_KEY,
  });

  const projectGoal = `
    Augur's primary goal is to create a decentralized prediction market platform.
    Key objectives include:
    - Building reliable market creation and resolution
    - Ensuring secure handling of funds and trades
    - Creating an efficient and usable interface
    - Optimizing for gas costs and blockchain performance
    Notes:
    - All development is on existing blockchains: Augur does not make its own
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
    // Test with a smaller time window first
    console.log("Analyzing Q1 2019 commits...");
    const q1Analysis = await analyzeProductivity(
      AUGUR_PATH,
      projectGoal,
      claude,
      {
        since: "2019-01-01",
        until: "2019-04-01",
        teamContext,
      },
    );

    console.log("\nQ1 2019 Analysis Results:");
    console.log(q1Analysis);
  } catch (error) {
    console.error("Error during analysis:", error);
  }
}

// Run the test
console.log("Starting productivity analysis test...");
testProductivityAnalysis().catch(console.error);
