import { extname } from "path";
import { summarizeEmail } from "./email.js";
import { summarizeCode } from "./code.js";
import { summarizeText } from "./text.js";
import type { LLMClient } from "../llm-client.js";
import { EmailSummaryContent } from "./email.js";
import { CodeSummaryContent } from "./code.js";
import { TextSummaryContent } from "./text.js";

// Union type for different kinds of summaries
export type DocumentSummaryContent =
  | EmailSummaryContent
  | CodeSummaryContent
  | TextSummaryContent;

export async function summarizeContent(
  llm: LLMClient,
  filePath: string,
  content: string,
): Promise<[DocumentSummaryContent, number, number]> {
  const ext = extname(filePath).toLowerCase();

  if (ext === ".eml" || ext === ".msg") {
    return summarizeEmail(llm, content);
  }

  if (
    [".ts", ".js", ".py", ".java", ".cpp", ".c", ".h", ".hpp"].includes(ext)
  ) {
    return summarizeCode(llm, content, ext.slice(1));
  }

  return summarizeText(llm, content);
}

export type { EmailSummaryContent, CodeSummaryContent, TextSummaryContent };
