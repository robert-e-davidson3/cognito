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

export function buildPrompt(
  question: string,
  docs: RelevantDocument[],
): string {
  const context = docs.map((doc) => doc.content).join("\n\n");

  return `Context documents:\n${context}\n\nQuestion: ${question}`;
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
): Promise<string> {
  const relevantDocs = await findRelevantDocs(
    docStore,
    question,
    MAX_INPUT_CHARS,
  );
  const prompt = buildPrompt(question, relevantDocs);
  const response = await claude.sendMessage(prompt);
  await recordQuery(queryStore, question, relevantDocs, response);
  return response;
}
