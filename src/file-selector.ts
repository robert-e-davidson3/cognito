import type { LLMClient } from "./llm-client.js";
import { parse } from "yaml";

interface FileInfo {
  path: string;
  name: string;
  // Add summary when implementing phase 2
  // summary?: string;
}

interface FileSelection {
  files: string[];
  reasoning: string;
}

export async function selectRelevantFiles(
  llm: LLMClient,
  files: FileInfo[],
  question: string,
): Promise<FileSelection> {
  const prompt = `Given this user question and list of files, identify which files are most likely to be relevant.
Only include files that are directly relevant to answering the question.
Favor specificity over breadth - exclude files that seem only tangentially related.

Question: ${question}

Available Files:
${files.map((file) => `- ${file.path}`).join("\n")}

Provide your response in YAML format with exactly these fields:
files:
  - [file path 1]
  - [file path 2]
reasoning: >-
  [Brief explanation of why these files were selected]

Important:
- Include ONLY files that are directly relevant
- Limit selection to most relevant files
- Base selection purely on file paths
- Do not include any additional fields or commentary`;

  const response = await llm.cheapQuery(prompt);
  const selection = parseResponse(response.content);

  return {
    files: selection.files,
    reasoning: selection.reasoning,
  };
}

function parseResponse(yamlContent: string): FileSelection {
  try {
    // Remove any markdown formatting if present
    const cleaned = yamlContent.replace(/^```ya?ml\n|\n```$/g, "");
    return parse(cleaned);
  } catch (err) {
    console.error("Failed to parse file selection response:", yamlContent);
    throw new Error(`Failed to parse file selection response: ${err}`);
  }
}
