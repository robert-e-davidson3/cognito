import { mkdir, writeFile, readFile } from "fs/promises";
import { existsSync, rmSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { config as dotenv } from "dotenv";

import { ClaudeClient, OllamaClient, type LLMClient } from "../llm-client.js";
import { DocumentStore } from "../document-store.js";
import { QueryStore } from "../query-store.js";
import { summarizeContent } from "../summarize/index.js";
import { executeQuery } from "../query.js";

// Load environment variables
dotenv();

// Get __dirname equivalent in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function runTest(useLLM: "claude" | "ollama") {
  // Set up temp directories and files
  const testDir = join(__dirname, "temp");
  const summaryDir = join(testDir, "summaries");
  const historyPath = join(testDir, "query_history.yaml");
  const docListPath = join(testDir, "docs.txt");

  // Clean up from previous runs
  if (existsSync(testDir)) {
    rmSync(testDir, { recursive: true });
  }
  await mkdir(testDir, { recursive: true });

  // Create test documents
  const emailPath = join(testDir, "test.eml");
  await writeFile(
    emailPath,
    `
From: Alice <alice@example.com>
To: Bob <bob@example.com>
Subject: Project Update

Hi Bob,

The Q3 numbers look good. We're up 15% from last quarter.
Key highlights:
- Revenue: $2.5M
- New customers: 150
- Customer satisfaction: 92%

Let's discuss in our next meeting.

Best,
Alice
  `,
  );

  const codePath = join(testDir, "example.ts");
  await writeFile(
    codePath,
    `
/**
 * Calculates the total revenue from an array of transactions
 */
function calculateRevenue(transactions: Array<{ amount: number }>): number {
  return transactions.reduce((sum, t) => sum + t.amount, 0);
}

/**
 * Formats a number as currency
 * @throws Error if value is negative
 */
function formatCurrency(value: number): string {
  if (value < 0) throw new Error('Negative values not supported');
  return \`$\${value.toFixed(2)}\`;
}
  `,
  );

  // Create document list
  await writeFile(docListPath, `${emailPath}\n${codePath}`);

  // Initialize LLM client based on preference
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

  // Initialize stores
  const docStore = new DocumentStore({
    summaryDirPath: summaryDir,
    documentListPath: docListPath,
  });
  const queryStore = new QueryStore(historyPath);

  console.log(
    `\n=== Starting Token Tracking Test (using ${useLLM.toUpperCase()}) ===\n`,
  );
  console.log("1. Testing Document Summarization...");

  // Track total tokens used
  let totalSummaryTokens = 0;

  // Summarize both documents
  for (const docPath of [emailPath, codePath]) {
    if (await docStore.needsUpdate(docPath)) {
      console.log(`\nSummarizing ${docPath}...`);
      const content = await readFile(docPath, "utf8");
      const [summary, inputTokens, outputTokens] = await summarizeContent(
        llm,
        docPath,
        content,
      );
      const ref = await docStore.addDocument(docPath);

      await docStore.saveSummary(
        docPath,
        ref.hashSha256Hex,
        summary,
        llm instanceof ClaudeClient ? llm.cheapModel : "ollama",
        inputTokens,
        outputTokens,
      );

      const totalTokens = inputTokens + outputTokens;
      totalSummaryTokens += totalTokens;
      console.log(`Token usage for ${docPath}:`);
      console.log(`- Input tokens: ${inputTokens}`);
      console.log(`- Output tokens: ${outputTokens}`);
      console.log(`- Total tokens: ${totalTokens}`);
    }
  }

  console.log(`\nTotal tokens used for summarization: ${totalSummaryTokens}`);

  console.log("\n2. Testing Queries...");

  // Track total query tokens
  let totalQueryTokens = 0;

  const queries = [
    "What was the Q3 revenue mentioned in the email?",
    "What does the code do with negative numbers?",
    "What's the connection between the email and the code?",
  ];

  for (const question of queries) {
    console.log(`\nQuery: ${question}`);
    const response = await executeQuery(
      llm,
      docStore,
      queryStore,
      question,
      250000,
    );

    // Get the latest query to access token usage
    const queryHistory = await queryStore.getQueries();
    const latestQuery = queryHistory[queryHistory.length - 1];

    totalQueryTokens += latestQuery.tokenUsage.totalTokens;
    console.log("Response:", response);
    console.log("Token usage:");
    console.log(`- Input tokens: ${latestQuery.tokenUsage.inputTokens}`);
    console.log(`- Output tokens: ${latestQuery.tokenUsage.outputTokens}`);
    console.log(`- Total tokens: ${latestQuery.tokenUsage.totalTokens}`);
  }

  console.log(`\nTotal tokens used for queries: ${totalQueryTokens}`);
  console.log(
    `\nGrand total tokens used: ${totalSummaryTokens + totalQueryTokens}`,
  );

  // Verify everything was recorded
  console.log("\n3. Verifying Records...");

  const summaries = await Promise.all([
    docStore.getSummaries(emailPath),
    docStore.getSummaries(codePath),
  ]);
  console.log("\nDocument Summaries with token usage:");
  summaries.forEach((summary) => {
    if (summary) {
      console.log(`\nFile: ${summary.path}`);
      summary.summaries.forEach((s) => {
        console.log("Token usage:", s.tokenUsage);
      });
    }
  });

  const queryHistory = await queryStore.getQueries();
  console.log("\nQuery History with token usage:");
  queryHistory.forEach((q, i) => {
    console.log(`\nQuery ${i + 1}: ${q.question}`);
    console.log("Token usage:", q.tokenUsage);
  });
}

// Run the test
console.log("Starting integration test...");

// Default to Ollama if no preference specified
const preferredLLM = process.argv[2] as "claude" | "ollama" | undefined;

if (preferredLLM) {
  runTest(preferredLLM).catch(console.error);
} else {
  runTest("ollama").catch(console.error);
}
