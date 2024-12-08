import { mkdir, writeFile, readFile } from "fs/promises";
import { existsSync, rmSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { config as dotenv } from "dotenv";

import { ClaudeClient, ClaudeConfig } from "../claude-client.js";
import { DocumentStore } from "../document-store.js";
import { QueryStore } from "../query-store.js";
import { summarizeContent } from "../summarizers.js";
import { executeQuery } from "../query.js";

// Load environment variables
dotenv();

// Get __dirname equivalent in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const CLAUDE_CONFIG: ClaudeConfig = {
  apiKey: process.env.ANTHROPIC_API_KEY || "",
  cheapModel: "claude-3-haiku-20240307",
  qualityModel: "claude-3-sonnet-20240229",
};

async function runTest() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY environment variable is required");
  }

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

  // Initialize everything
  const claude = new ClaudeClient({
    ...CLAUDE_CONFIG,
    apiKey: process.env.ANTHROPIC_API_KEY,
  });
  const docStore = new DocumentStore({
    summaryDirPath: summaryDir,
    documentListPath: docListPath,
  });
  const queryStore = new QueryStore(historyPath);

  console.log("Summarizing documents...");

  // Summarize both documents
  for (const docPath of [emailPath, codePath]) {
    if (await docStore.needsUpdate(docPath)) {
      console.log(`Summarizing ${docPath}...`);
      const content = await readFile(docPath, "utf8");
      const summary = await summarizeContent(claude, docPath, content);
      const ref = await docStore.addDocument(docPath);
      await docStore.saveSummary(
        docPath,
        ref.hashSha256Hex,
        summary,
        claude.cheapModel,
      );
    }
  }

  console.log("Running test queries with full content...");

  // Test queries with full content
  const queries = [
    "What was the Q3 revenue mentioned in the email?",
    "What does the code do with negative numbers?",
    "What's the connection between the email and the code?",
  ];

  for (const question of queries) {
    console.log(`\nQuery (full content): ${question}`);
    const response = await executeQuery(
      claude,
      docStore,
      queryStore,
      question,
      250000,
    );
    console.log(`Response: ${response}`);
  }

  console.log("\nRunning test queries with summaries only...");

  // Test same queries with summaries only
  for (const question of queries) {
    console.log(`\nQuery (summaries): ${question}`);
    const response = await executeQuery(
      claude,
      docStore,
      queryStore,
      question,
      250000,
      0,
    );
    console.log(`Response: ${response}`);
  }

  // Verify everything was recorded
  const summaries = await Promise.all([
    docStore.getSummaries(emailPath),
    docStore.getSummaries(codePath),
  ]);
  console.log("\nDocument Summaries:", JSON.stringify(summaries, null, 2));

  const queryHistory = await queryStore.getQueries();
  console.log("\nQuery History:", JSON.stringify(queryHistory, null, 2));
}

// Run the test
runTest().catch(console.error);
