import dedent from "dedent";
import type { LLMClient } from "../llm-client.js";
import { BaseSummaryContent, parseJsonResponse } from "./common.js";

export interface CodeSummaryContent extends BaseSummaryContent {
  type: "code";
  language: string;
  imports?: string[];
  functions: Array<{
    name: string;
    parameters: Array<{
      name: string;
      type: string;
    }>;
    return_type: string;
    throws?: string[];
    docstring: {
      exists: boolean;
      matches_implementation: boolean | "unknown";
    };
    summary?: string;
  }>;
}

export async function summarizeCode(
  llm: LLMClient,
  content: string,
  language: string,
): Promise<[CodeSummaryContent, number, number]> {
  const prompt = dedent`
    Analyze this ${language} code and provide output in JSON format following exactly this schema.
    Return only the raw JSON with no additional text, formatting, or markdown.

    Expected schema:
    {
      "type": "code",
      "language": "${language}",
      "functions": [
        {
          "name": "string",  // function name
          "parameters": [
            {
              "name": "string",  // param name
              "type": "string"   // param type - include full details for complex types
            }
          ],
          "return_type": "string",  // return type - include full details for complex types
          "throws": [
            // Include only explicitly documented/obvious exceptions, do not guess
            "string"  // exception type and when it's thrown
          ],
          "docstring": {
            "exists": "boolean",
            "matches_implementation": "boolean | unknown"
          },
          // Only include summary field if docstring is missing or unreliable
          "summary": "string"  // description of function purpose
        }
        // Repeat for each function
      ],
      "imports": [
        "string"  // import statement or dependency
      ],
      "summary": "string", // A concise summary of what this code does and how
      "meta": "string"     // Only include if you see patterns like:
                           // - Architectural implications
                           // - Scalability considerations
                           // - Maintainability concerns
                           // - Security implications
                           // - Technical debt indicators
                           // Leave empty if standard implementation
    }

    Code to analyze:
    ${content}`;

  const response = await llm.cheapQuery(prompt);
  const summary = parseJsonResponse<CodeSummaryContent>(
    response.content,
    "code",
  );
  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}
