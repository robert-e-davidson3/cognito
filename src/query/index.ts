import { DocumentRef, KnowledgeBase, TokenUsage } from "../knowledge/index.js";

import { readFile } from "fs/promises";
import type { LLMClient } from "../llm-client.js";
import type { QueryStore } from "./store.js";

interface RelevantDocument {
  ref: DocumentRef;
  contentChars: number;
  content: string;
}

async function loadDocument(
  knowledge: KnowledgeBase,
  path: string,
): Promise<RelevantDocument | null> {
  try {
    const content = await readFile(path, "utf8");
    const url = new URL(path, "file://").href;
    // TODO should get first before trying to set, and needs hash
    const ref = await knowledge.metadata.set({ url });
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
  knowledge: KnowledgeBase,
  question: string,
  maxTotalChars: number,
  useSummaryThreshold: number = 1000,
): Promise<RelevantDocument[]> {
  const docs = docStore.listDocuments();
  const relevantDocs: RelevantDocument[] = [];
  let totalChars = question.length;

  for (const path of docs) {
    const doc = await loadDocument(docStore, path);
    if (!doc) continue;

    if (doc.contentChars <= useSummaryThreshold) {
      if (totalChars + doc.contentChars <= maxTotalChars) {
        relevantDocs.push(doc);
        totalChars += doc.contentChars;
      }
      continue;
    }

    const summary = await docStore.getLatestSummary(path);
    if (!summary) continue;

    const formattedSummary = formatSummary(summary);
    const summaryDoc = {
      ref: doc.ref,
      contentChars: formattedSummary.length,
      content: formattedSummary,
    };

    if (totalChars + summaryDoc.contentChars <= maxTotalChars) {
      relevantDocs.push(summaryDoc);
      totalChars += summaryDoc.contentChars;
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

  return `Context documents:
${context}

Question: ${question}

Please provide a direct, concise answer following these requirements:
- Never invent or state specific numbers that don't appear in the context
- You may make reasonable logical connections between related information
- If you cannot find a specific detail being asked about, say so directly
- When asked about connections or relationships:
  - You may point out logical relationships between items
  - Only mention details that are directly relevant to both items
  - Be explicit about uncertainty when connections are tenuous
- Keep responses brief and focused
- Exclude details that aren't directly relevant to the question

Absolutely critical: If asked about specific values (like dates, amounts, numbers), 
only provide numbers that explicitly appear in the context. Never make up or infer
specific values that aren't present.`;
}

export async function recordQuery(
  queryStore: QueryStore,
  question: string,
  docs: RelevantDocument[],
  response: string,
  model: string,
  tokenUsage: TokenUsage,
): Promise<void> {
  const queryContext: QueryContext = {
    id: `query_${Date.now()}`,
    question,
    includedRefs: docs.map((d) => d.ref),
    totalInputChars:
      docs.reduce((sum, d) => sum + d.contentChars, 0) + question.length,
    responseChars: response.length,
    timestampUnixMs: Date.now(),
    response,
    model,
    tokenUsage,
  };

  await queryStore.addQuery(queryContext);
}

export async function executeQuery(
  llm: LLMClient,
  docStore: DocumentStore,
  queryStore: QueryStore,
  question: string,
  maxInputChars: number = 250000,
  useSummaryThreshold: number = 1000,
): Promise<string> {
  const relevantDocs = await findRelevantDocs(
    docStore,
    question,
    maxInputChars,
    useSummaryThreshold,
  );
  const prompt = buildPrompt(question, relevantDocs);
  const response = await llm.qualityQuery(prompt);
  await recordQuery(
    queryStore,
    question,
    relevantDocs,
    response.content,
    "llm_model", // Generic model identifier since we don't know the specific type
    response.tokenUsage,
  );
  return response.content;
}
