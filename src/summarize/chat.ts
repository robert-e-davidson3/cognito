import dedent from "dedent";
import type { LLMClient, Message } from "../llm/index.js";
import { BaseSummaryContent, parseJsonResponse } from "./common.js";

export async function summarizeMessage(llm: LLMClient, message: Message) {
  const prompt = dedent`
  TASK:
  You are summarizing a single chat message in a larger chat.
  
  METADATA:
  role: ${message.role}
  timestamp (unix epoch milliseconds): ${message.timestamp}
  first message in chat?: ${message.parentId ? "no" : "yesyes"}
  
  CONTENT:
  ${message.content}

  REQUIRED OUTPUT:
  {
    "summary": "updated summary incorporating new context",
    "response": "your response to the message"
  }

  SUMMARY RULES:
  - Keep summary concise but complete
  - Focus on actionable and reference-worthy information
  - Drop obsolete context if it's no longer relevant
  - Capture names, key facts, numbers, and decisions
  - Highlight any unresolved items or open questions

  FORMAT:
  - Return only valid JSON with no additional content
  - Use exact field names as shown above
  - Do not include any explanation or markdown`;

  const response = await llm.cheapQuery(prompt);
  const summary = parseJsonResponse<BaseSummaryContent>(
    response.content,
    "chat message summary",
  );
  return [
    summary,
    response.tokenUsage.inputTokens,
    response.tokenUsage.outputTokens,
  ];
}
