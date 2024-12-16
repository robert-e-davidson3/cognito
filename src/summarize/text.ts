import dedent from "dedent";
import type { LLMClient } from "../llm-client.js";
import type { TextSummaryContent } from "../types.js";
import { parseYAMLResponse } from "./common.js";

export async function summarizeText(
  llm: LLMClient,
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

  const response = await llm.cheapQuery(prompt);
  const summary = parseYAMLResponse<TextSummaryContent>(
    response.content,
    "text",
  );
  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}
