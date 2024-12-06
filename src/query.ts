import fs from "fs";
import type { ClaudeClient } from "./claude-client";
import type { DocumentStore } from "./document-store";
import type { QueryStore } from "./query-store";
import type {
  QueryContext,
  DocumentRef,
  DocumentSummaryContent,
} from "./types";

const MAX_INPUT_CHARS = 100000;

interface RelevantDocument {
  ref: DocumentRef;
  contentChars: number;
  content: string;
}

async function loadDocument(
  docStore: DocumentStore,
  path: string,
): Promise<RelevantDocument | null> {
  try {
    const content = await fs.promises.readFile(path, "utf8");
    const ref = await docStore.addDocument(path);
    return {
      ref,
      contentChars: content.length,
      content,
    };
  } catch (err) {
    console.error(`Failed to load document ${path}:`, err);
    return null;
  }
}

export async function findRelevantDocs(
  docStore: DocumentStore,
  question: string,
  maxTotalChars: number,
): Promise<RelevantDocument[]> {
  const docs = docStore.listDocuments();
  const relevantDocs: RelevantDocument[] = [];
  let totalChars = question.length;

  for (const path of docs) {
    const doc = await loadDocument(docStore, path);
    if (!doc) continue;

    if (totalChars + doc.contentChars <= maxTotalChars) {
      relevantDocs.push(doc);
      totalChars += doc.contentChars;
    } else {
      // Try using summary instead
      const summary = await docStore.getLatestSummary(path);
      if (!summary) continue;

      const summaryDoc = {
        ref: doc.ref,
        contentChars: summary.summary.length,
        content: `Summary of ${path}:\n${summary.summary}`,
      };

      if (totalChars + summaryDoc.contentChars <= maxTotalChars) {
        relevantDocs.push(summaryDoc);
        totalChars += summaryDoc.contentChars;
      }
    }

    if (totalChars >= maxTotalChars) break;
  }

  return relevantDocs;
}

function buildPrompt(question: string, docs: RelevantDocument[]): string {
  const context = docs.map((doc) => doc.content).join("\n\n");

  return `Context documents:
${context}

Question: ${question}

Please provide a direct, concise answer with these guidelines:
- Focus only on answering the specific question asked
- Avoid repeating code unless absolutely necessary
- Skip explanations unless explicitly requested
- Use simple, clear language
- Keep the response brief and to the point
- When asked about connections or relationships:
  - Do not assume correlation just because of shared terms or concepts
  - Only mention details that are directly relevant to both items
  - Be explicit about uncertainty or tenuous connections
- Exclude details that aren't directly relevant to the question`;
}

export async function recordQuery(
  queryStore: QueryStore,
  question: string,
  docs: RelevantDocument[],
  response: string,
): Promise<void> {
  const queryContext: QueryContext = {
    question,
    includedRefs: docs.map((d) => d.ref),
    totalInputChars:
      docs.reduce((sum, d) => sum + d.contentChars, 0) + question.length,
    responseChars: response.length,
    timestampUnixMs: Date.now(),
    response,
  };

  await queryStore.addQuery(queryContext);
}

export async function executeQuery(
  claude: ClaudeClient,
  docStore: DocumentStore,
  queryStore: QueryStore,
  question: string,
  maxInputChars: number = 100000,
): Promise<string> {
  const relevantDocs = await findRelevantDocs(
    docStore,
    question,
    maxInputChars,
  );
  const prompt = buildPrompt(question, relevantDocs);
  const response = await claude.sendMessage(prompt);
  await recordQuery(queryStore, question, relevantDocs, response);
  return response;
}
