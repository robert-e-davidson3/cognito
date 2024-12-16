import dedent from "dedent";
import type { LLMClient } from "../llm-client.js";
import type { CodeSummaryContent } from "../types.js";
import { parseYAMLResponse } from "./common.js";

export async function summarizeCode(
  llm: LLMClient,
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

  const response = await llm.cheapQuery(prompt);
  const summary = parseYAMLResponse<CodeSummaryContent>(
    response.content,
    "code",
  );
  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}
