import dedent from "dedent";
import type { LLMClient } from "../llm/index.js";
import { BaseSummaryContent, parseJsonResponse } from "./common.js";
import { retry } from "../retry.js";

export async function summarizeEmail(
  llm: LLMClient,
  content: string,
): Promise<[EmailSummaryContent, number, number]> {
  const prompt = dedent`
    Analyze this email and provide output in JSON format following exactly this schema.
    Return only the raw JSON with no additional text, formatting, or markdown.

    Expected schema:
    {
      "type": "email",
      "participants": [
        {
          "name": "string",  // full name of person/org
          "email": "string", // optional, omit if not present
          "address": "string" // optional, omit if not present 
        }
        // repeat for each person or organization mentioned
      ],
      "interesting_facts": [
        // ARRAY of STRINGS.
        // Combine related facts. Split dissimilar items.
        // Include only:
        // - Unusual or unexpected items
        // - Organizational patterns/changes
        // - Non-obvious relationships
        // - Concrete numbers/metrics
        // DO NOT include general context or background info
        // Omit this field if none match criteria
      ],
      "key_points": [
        // Array of strings including:
        // - Direct action items/requests
        // - Hard deadlines or constraints
        // - Critical business decisions
        // - Changes to status quo
        // Do NOT include general context or background info
        // Omit if no concrete points match
      ],
      "summary": "string", // 1-2 sentence summary of entire email
      "meta": "string"     // Optional analysis of patterns, power dynamics, culture, risk or compliance concerns
                           // Omit if only routine communication
    }
    Email to analyze:
    ${content}`;

  const { response, summary } = await retry(3, async () => {
    const response = await llm.cheapQuery(prompt);
    const summary = parseJsonResponse<EmailSummaryContent>(
      response.content,
      "email summary",
    );
    return { response, summary };
  });

  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}

export interface EmailSummaryContent extends BaseSummaryContent {
  type: "email";
  participants: Array<{
    name: string;
    email?: string;
    address?: string;
  }>;
  interesting_facts?: string[];
  key_points?: string[];
}
