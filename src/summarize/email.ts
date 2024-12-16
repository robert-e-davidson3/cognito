import dedent from "dedent";
import type { LLMClient } from "../llm-client.js";
import type { EmailSummaryContent } from "../types.js";
import { parseYAMLResponse } from "./common.js";

export async function summarizeEmail(
  llm: LLMClient,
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

  const response = await llm.cheapQuery(prompt);
  const summary = parseYAMLResponse<EmailSummaryContent>(
    response.content,
    "email",
  );
  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}
