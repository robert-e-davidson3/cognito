import fs from "fs";
import { ClaudeClient } from "./claude-client";
import type { DocumentStore } from "./document-store";
import type { QueryStore } from "./query-store";
import type {
  QueryContext,
  DocumentRef,
  DocumentSummaryContent,
  EmailSummaryContent,
  CodeSummaryContent,
  TextSummaryContent,
} from "./types";

function formatEmailSummary(summary: EmailSummaryContent): string {
  const parts: string[] = [];
  parts.push(`Type: Email`);
  parts.push(`Summary: ${summary.summary}`);

  if (summary.participants?.length) {
    parts.push("Participants:");
    summary.participants.forEach((p) => {
      let info = `- ${p.name}`;
      if (p.email) info += ` <${p.email}>`;
      if (p.address) info += ` (${p.address})`;
      parts.push(info);
    });
  }

  if (summary.key_points?.length) {
    parts.push("Key Points:");
    summary.key_points.forEach((point) => parts.push(`- ${point}`));
  }

  if (summary.interesting_facts?.length) {
    parts.push("Notable Facts:");
    summary.interesting_facts.forEach((fact) => parts.push(`- ${fact}`));
  }

  if (summary.meta) {
    parts.push(`Additional Context: ${summary.meta}`);
  }

  return parts.join("\n");
}

function formatCodeSummary(summary: CodeSummaryContent): string {
  const parts: string[] = [];
  parts.push(`Type: Code (${summary.language})`);
  parts.push(`Summary: ${summary.summary}`);

  if (summary.imports?.length) {
    parts.push("Imports:");
    summary.imports.forEach((imp) => parts.push(`- ${imp}`));
  }

  if (summary.functions?.length) {
    parts.push("Functions:");
    summary.functions.forEach((fn) => {
      parts.push(`- ${fn.name}:`);
      parts.push(`  Returns: ${fn.return_type}`);
      if (fn.parameters.length) {
        parts.push("  Parameters:");
        fn.parameters.forEach((p) => parts.push(`    - ${p.name}: ${p.type}`));
      }
      if (fn.throws?.length) {
        parts.push("  Throws:");
        fn.throws.forEach((t) => parts.push(`    - ${t}`));
      }
      if (fn.summary) {
        parts.push(`  Purpose: ${fn.summary}`);
      }
    });
  }

  if (summary.meta) {
    parts.push(`Additional Context: ${summary.meta}`);
  }

  return parts.join("\n");
}

function formatTextSummary(summary: TextSummaryContent): string {
  const parts: string[] = [];
  parts.push(`Type: Text`);
  parts.push(`Summary: ${summary.summary}`);

  if (summary.key_points?.length) {
    parts.push("Key Points:");
    summary.key_points.forEach((point) => parts.push(`- ${point}`));
  }

  if (summary.interesting_facts?.length) {
    parts.push("Notable Facts:");
    summary.interesting_facts.forEach((fact) => parts.push(`- ${fact}`));
  }

  if (summary.meta) {
    parts.push(`Additional Context: ${summary.meta}`);
  }

  return parts.join("\n");
}

function formatSummary(summary: DocumentSummaryContent): string {
  switch (summary.type) {
    case "email":
      return formatEmailSummary(summary);
    case "code":
      return formatCodeSummary(summary);
    case "text":
      return formatTextSummary(summary);
    default:
      return `Unknown summary type: ${JSON.stringify(summary)}`;
  }
}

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
  useSummaryThreshold: number = 1000, // If document is larger than this, try using summary
): Promise<RelevantDocument[]> {
  const docs = docStore.listDocuments();
  const relevantDocs: RelevantDocument[] = [];
  let totalChars = question.length;

  for (const path of docs) {
    const doc = await loadDocument(docStore, path);
    if (!doc) continue;

    // If document is small enough, just use it directly
    if (doc.contentChars <= useSummaryThreshold) {
      if (totalChars + doc.contentChars <= maxTotalChars) {
        relevantDocs.push(doc);
        totalChars += doc.contentChars;
      }
      continue;
    }

    // Document is large, try using summary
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
): Promise<void> {
  const queryContext: QueryContext = {
    question,
    includedRefs: docs.map((d) => d.ref),
    totalInputChars:
      docs.reduce((sum, d) => sum + d.contentChars, 0) + question.length,
    responseChars: response.length,
    timestampUnixMs: Date.now(),
    response,
    model,
  };

  await queryStore.addQuery(queryContext);
}

export async function executeQuery(
  claude: ClaudeClient,
  docStore: DocumentStore,
  queryStore: QueryStore,
  question: string,
  maxInputChars: number = 250000,
  useSummaryThreshold: number = 1000, // If document is larger than this, try using summary
): Promise<string> {
  const relevantDocs = await findRelevantDocs(
    docStore,
    question,
    maxInputChars,
    useSummaryThreshold,
  );
  const prompt = buildPrompt(question, relevantDocs);
  const response = await claude.qualityQuery(prompt);
  await recordQuery(
    queryStore,
    question,
    relevantDocs,
    response,
    claude.qualityModel,
  );
  return response;
}
