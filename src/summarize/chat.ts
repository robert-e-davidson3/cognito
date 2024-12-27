import dedent from "dedent";
import type { LLMClient } from "../llm-client.js";
import { BaseSummaryContent, parseJsonResponse } from "./common.js";
import { Chat, ChatMessage } from "../chat/chat.js";

export async function handleChatMessage(
  llm: LLMClient,
  chat: Chat,
  content: string,
  sender: string,
): Promise<[ChatMessage, number, number]> {
  const prompt = buildPrompt(chat, content);
  const llmResult = await llm.qualityQuery(prompt);
  const result = parseJsonResponse<ChatResponseContent>(
    llmResult.content,
    "chat response",
  );

  // Update chat state
  chat.summary.update(result.summary);

  const userMessage = ChatMessage.create(
    `msg_${Date.now()}_user`,
    sender,
    content,
    { type: "rolling", messageCount: chat.defaultMessageCount },
  );
  chat.message.add(userMessage);

  const assistantMessage = ChatMessage.create(
    `msg_${Date.now()}_assistant`,
    "assistant",
    result.response,
    { type: "rolling", messageCount: chat.defaultMessageCount },
  );
  chat.message.add(assistantMessage);

  return [
    assistantMessage,
    llmResult.tokenUsage.inputTokens,
    llmResult.tokenUsage.outputTokens,
  ];
}

function buildPrompt(chat: Chat, newMessage: string): string {
  const currentSummary = chat.summary.getCurrent();
  const activeMessages = chat.message.getActive();

  return dedent`
    DATA:
    Current summary:
    ${currentSummary ? currentSummary.content : "No summary yet."}

    Recent messages (last ${chat.defaultMessageCount}):
    ${activeMessages.map((msg) => `${msg.sender}: ${msg.content}`).join("\n")}

    New message:
    user: ${newMessage}

    TASK:
    You are managing an ongoing conversation. Maintain a rolling summary and provide contextually appropriate responses.

    REQUIRED OUTPUT:
    {
      "summary": "updated summary incorporating new context",
      "response": "your response to the message"
    }

    SUMMARY RULES:
    - Keep summaries concise but complete
    - Focus on actionable and reference-worthy information
    - Drop obsolete context once it's no longer relevant
    - Capture names, key facts, numbers, and decisions
    - Highlight any unresolved items or open questions

    RESPONSE RULES:
    - Directly acknowledge and address the latest message
    - Reference relevant context from summary when appropriate
    - Maintain the same level of formality/tone as previous messages
    - Stay focused on the current topic
    - Respond naturally as an AI assistant

    FORMAT:
    - Return only valid JSON with no additional content
    - Use exact field names as shown above
    - Do not include any explanation or markdown`;
}

export interface ChatResponseContent extends BaseSummaryContent {
  type: "chat";
  summary: string;
  response: string;
}
