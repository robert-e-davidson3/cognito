import fs from "fs";
import type { ClaudeClient } from "./claude-client";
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

Please provide a direct, concise answer following these STRICT requirements:
- If you cannot find specific information in the provided context, say "I cannot find that information in the available context"
- Never make assumptions or infer details that aren't explicitly stated
- If only partial information is available, clearly state what is and isn't known
- When asked about connections or relationships:
  - Do not assume correlation just because of shared terms or concepts
  - Only mention details that are directly relevant to both items
  - Be explicit about uncertainty or tenuous connections
- Keep responses brief and focused
- Exclude details that aren't directly relevant to the question
- If working with numerical values, only state numbers that appear explicitly in the context`;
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
