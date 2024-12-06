import path from "path";
import yaml from "yaml";
import dedent from "dedent";
import type { ClaudeClient } from "./claude-client";
import type {
  DocumentSummaryContent,
  EmailSummaryContent,
  CodeSummaryContent,
  TextSummaryContent,
} from "./types";

function parseClaudeResponse<T>(response: string, context: string): T {
  try {
    return yaml.parse(response);
  } catch (err) {
    console.error(
      `Failed to parse Claude response for ${context}. Response was:\n${response}`,
    );
    throw new Error(`Failed to parse YAML from Claude for ${context}: ${err}`);
  }
}

export async function summarizeEmail(
  claude: ClaudeClient,
  content: string,
): Promise<EmailSummaryContent> {
  const prompt = dedent`
    Analyze this email and provide output in YAML format following exactly this structure.
    Do not add any formatting, markers, quotes, or other content.
    The response must be pure YAML, starting with 'type: email' with no prefixes or suffixes.
    Structure:

    type: email
    participants:
      - name: [full name]
        email: [email address if present, otherwise omit]
        address: [physical address if present, otherwise omit]
      # repeat for each person mentioned
    interesting_facts:
      # 1-3 noteworthy or unusual pieces of information
      - [fact 1]
      - [fact 2]  # optional
      - [fact 3]  # optional
    key_points:
      # main points, action items, or important context
      - [point 1]
      - [point 2]
      # add more as needed
    summary: >-
      [A concise 1-2 sentence summary of the entire email]
    meta: >-
      [Optional: Include analytical insights about broader context and significance, such as:
      - How this connects to larger business/historical events or patterns
      - Notable organizational or industry dynamics at play
      - Communication styles or behaviors typical of the era/industry/situation
      - Underlying issues that may reflect broader trends
      - Cultural or institutional patterns that provide context
      Only include if you identify meaningful connections or patterns beyond the immediate content.]

    Email to analyze:
    ${content}`;

  const response = await claude.sendMessage(prompt);
  return parseClaudeResponse<EmailSummaryContent>(response, "email");
}

export async function summarizeCode(
  claude: ClaudeClient,
  content: string,
  language: string,
): Promise<CodeSummaryContent> {
  const prompt = dedent`
    Analyze this ${language} code and provide output in YAML format following exactly this structure.
    Do not add any formatting, markers, quotes, or other content.
    The response must be pure YAML, starting with 'type: code' with no prefixes or suffixes.
    Structure:

    type: code
    language: ${language}
    functions:
      - name: [function name]
        parameters:
          - name: [param name]
            type: >-
              [param type - use block scalar for complex types]
        return_type: >-
          [return type - use block scalar for complex types]
        throws:
          # Include only explicitly documented/obvious exceptions, do not guess
          - [exception type and when it's thrown]
        docstring:
          exists: [true/false]
          matches_implementation: [true/false/unknown]
          # Only include summary if docstring exists or function's purpose is very clear
          summary: [brief description of what function does]
      # Repeat for each function
    imports:
      - [import statement or dependency]
    interesting_facts:
      # 1-3 notable aspects of the code
      - [interesting implementation detail, pattern, or concern]
    key_points:
      # main points about the code's structure and purpose
      - [key point about the code]
    summary: >-
      [A concise summary of what this code does and how]
    meta: >-
      [Optional: Include broader context like:
      - Notable design patterns or architectural choices
      - Potential scalability or maintenance considerations
      - Historical context of the technologies used
      Only include if you identify meaningful patterns beyond the immediate code.]

    Code to analyze:
    ${content}`;

  const response = await claude.sendMessage(prompt);
  return parseClaudeResponse<CodeSummaryContent>(response, "code");
}

export async function summarizeText(
  claude: ClaudeClient,
  content: string,
): Promise<TextSummaryContent> {
  const prompt = dedent`
    Analyze this text and provide output in YAML format following exactly this structure.
    Do not add any formatting, markers, quotes, or other content.
    The response must be pure YAML, starting with 'type: text' with no prefixes or suffixes.
    Structure:

    type: text
    interesting_facts:
      # 1-3 notable or unusual pieces of information
      - [interesting fact 1]
      - [interesting fact 2]  # optional
      - [interesting fact 3]  # optional
    key_points:
      # main points or important context
      - [key point 1]
      - [key point 2]
      # add more as needed
    summary: >-
      [A concise 1-2 sentence summary of the text]
    meta: >-
      [Optional: Include analytical insights about broader context and significance.
      Only include if you identify meaningful patterns beyond the immediate content.]

    Text to analyze:
    ${content}`;

  const response = await claude.sendMessage(prompt);
  return parseClaudeResponse<TextSummaryContent>(response, "text");
}

// Helper to choose appropriate summarizer
export async function summarizeContent(
  claude: ClaudeClient,
  filePath: string,
  content: string,
): Promise<DocumentSummaryContent> {
  const ext = path.extname(filePath).toLowerCase();

  if (ext === ".eml" || ext === ".msg") {
    return summarizeEmail(claude, content);
  }

  if (
    [".ts", ".js", ".py", ".java", ".cpp", ".c", ".h", ".hpp"].includes(ext)
  ) {
    return summarizeCode(claude, content, ext.slice(1));
  }

  return summarizeText(claude, content);
}
