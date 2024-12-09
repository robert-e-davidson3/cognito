import { extname } from "path";
import { parse, stringify } from "yaml";
import dedent from "dedent";
import type { ClaudeClient } from "./claude-client.js";
import type {
  DocumentSummaryContent,
  EmailSummaryContent,
  CodeSummaryContent,
  TextSummaryContent,
} from "./types.js";

function parseClaudeResponse<T>(response: string, context: string): T {
  try {
    return parse(response);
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
): Promise<[EmailSummaryContent, number, number]> {
  const prompt = dedent`
    Analyze this email and provide output in YAML format following exactly this structure.
    Do not add any formatting, markers, quotes, or other content.
    The response must be pure YAML, starting with 'type: email' with no prefixes or suffixes.
    Structure:

    type: email
    participants:
      # Include mentioned or involved people and organizations.
      - name: [full name]
        email: [email address if present, otherwise omit]
        address: [physical address if present, otherwise omit]
      # repeat for each person or organization mentioned
    interesting_facts:
      # Include only items that are:
      # - Unusual or unexpected for business email
      # - Signal organizational patterns or changes
      # - Highlight non-obvious relationships or dynamics
      # - Reference concrete numbers or metrics
      # When facts are related, combine them into a single entry. Examples:
      # - If revenue grew by X% to reach $Y, combine both facts
      # - If X employees were hired reaching total of Y, combine both facts
      # - If project A was completed under budget B saving C, combine all facts
      # Do NOT include routine business details
      # Do NOT split related numerical facts into separate entries
      # Order from most significant to least significant
      # Exclude this field if nothing matches these criteria
    key_points:
      # Include only:
      # - Direct action items or requests
      # - Hard deadlines or constraints
      # - Critical business decisions
      # - Changes to status quo
      # Do NOT include general context or background info
      # List all matching points, no maximum
      # Combine similar items; split dissimilar items.
      # Exclude if no concrete points match criteria
    summary: >-
      [A concise 1-2 sentence summary of the entire email]
    meta: >-
      # Only include if you see patterns like:
      # - Changes in communication style over time
      # - Power dynamics or org structure hints
      # - Company culture indicators
      # - Business strategy shifts
      # - Risk or compliance concerns
      # Leave empty if only routine business communication

    Email to analyze:
    ${content}`;

  const response = await claude.cheapQuery(prompt);
  const summary = parseClaudeResponse<EmailSummaryContent>(
    response.content,
    "email",
  );
  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}

export async function summarizeCode(
  claude: ClaudeClient,
  content: string,
  language: string,
): Promise<[CodeSummaryContent, number, number]> {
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
        # Only include summary field if docstring is missing or unreliable
        summary: [description of function purpose]
      # Repeat for each function
    imports:
      - [import statement or dependency]
    summary: >-
      [A concise summary of what this code does and how]
    meta: >-
      # Only include if you see patterns like:
      # - Architectural implications
      # - Scalability considerations
      # - Maintainability concerns
      # - Security implications
      # - Technical debt indicators
      # Leave empty if standard implementation

    Code to analyze:
    ${content}`;

  const response = await claude.cheapQuery(prompt);
  const summary = parseClaudeResponse<CodeSummaryContent>(
    response.content,
    "code",
  );
  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}

export async function summarizeText(
  claude: ClaudeClient,
  content: string,
): Promise<[TextSummaryContent, number, number]> {
  const prompt = dedent`
    Analyze this text and provide output in YAML format following exactly this structure.
    Do not add any formatting, markers, quotes, or other content.
    The response must be pure YAML, starting with 'type: text' with no prefixes or suffixes.
    Structure:

    type: text
    interesting_facts:
      # Include only items that are:
      # - Counter-intuitive or surprising
      # - Statistical or quantitative
      # - Historically significant
      # - Technically notable
      # Do NOT include routine observations
      # Include all matching facts, no maximum
      # Exclude if nothing interesting found
    key_points:
      # Include only:
      # - Core arguments or claims
      # - Critical evidence or support
      # - Important caveats or limitations
      # - Significant implications
      # Do NOT include background or context
      # List all relevant points, no maximum
      # Exclude if no significant points found
    summary: >-
      [A concise 1-2 sentence summary of the text]
    meta: >-
      # Only include if you see patterns like:
      # - Historical or scientific significance
      # - Methodological implications
      # - Technical or domain-specific relevance
      # - Broader research impact
      # Leave empty if standard informational text

    Text to analyze:
    ${content}`;

  const response = await claude.cheapQuery(prompt);
  const summary = parseClaudeResponse<TextSummaryContent>(
    response.content,
    "text",
  );
  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}

export async function summarizeContent(
  claude: ClaudeClient,
  filePath: string,
  content: string,
): Promise<[DocumentSummaryContent, number, number]> {
  const ext = extname(filePath).toLowerCase();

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
