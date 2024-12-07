import fs from "fs";
import path from "path";
import { ClaudeClient, ClaudeConfig } from "../claude-client";
import { DocumentStore } from "../document-store";
import { QueryStore } from "../query-store";
import { summarizeContent } from "../summarizers";
import { executeQuery } from "../query";
import dotenv from "dotenv";

// Load environment variables
dotenv.config();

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
  const testDir = path.join(__dirname, "temp");
  const summaryDir = path.join(testDir, "summaries");
  const historyPath = path.join(testDir, "query_history.yaml");
  const docListPath = path.join(testDir, "docs.txt");

  // Clean up from previous runs
  if (fs.existsSync(testDir)) {
    fs.rmSync(testDir, { recursive: true });
  }
  fs.mkdirSync(testDir, { recursive: true });

  // Create test documents
  const emailPath = path.join(testDir, "test.eml");
  fs.writeFileSync(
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

  const codePath = path.join(testDir, "example.ts");
  fs.writeFileSync(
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
  fs.writeFileSync(docListPath, `${emailPath}\n${codePath}`);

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
      const content = await fs.promises.readFile(docPath, "utf8");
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
