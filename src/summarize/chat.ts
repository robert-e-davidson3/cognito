import dedent from "dedent";
import type { LLMClient, Message } from "../llm/index.js";
import { BaseSummaryContent, parseJsonResponse } from "./common.js";
import { Chat } from "../chat/chat.js";
import { KnowledgeBase } from "../knowledge/knowledgebase.js";

// TODO summarize a message chain in a chat
//      if previous summaries exist, use the most recent and ignore messages before it
//      to override that behavior, do not pass in previous summaries
// TODO need a way to record that a previous summary was used
//      right now you record the URL for whole doc, and URL+selector for excerpt
//      excerpt works fine for chat but only if you summarize for the entire message range
//      so... it's a summary of a range of messages AND the summary of a previous range
//      the range of messages is actually specified in the URL... maybe I need to rethink this

// TODO function to summarize a single chat message
// TODO function to summarize a range of chat messages
// TODO combine below functions for rolling summary,
//      where the summary and query are done in one call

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

export namespace Rolling {
  // Ask LLM to summarize a single chat message, excluding the rest of chat.
  export async function summarizeMessage(llm: LLMClient, message: Message) {
    const prompt = dedent`
    TASK:
    You are summarizing a single chat message in a larger chat.
    
    METADATA:
    role: ${message.role}
    timestamp (unix epoch milliseconds): ${message.timestamp}
    first message in chat?: ${message.parentId ? "no" : "yes"}
    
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
    const summary = parseJsonResponse<MessageSummaryContent>(
      response.content,
      "chat message summary",
    );
    return [
      summary,
      response.tokenUsage.inputTokens,
      response.tokenUsage.outputTokens,
    ];
  }

  export interface MessageSummaryContent extends BaseSummaryContent {
    type: "chat message";
  }

  // Ask LLM to summarize a range of chat messages in a Chat.
  // Optionally use existing range summaries instead of the entire chat.
  export async function summarizeMessageRange(
    llm: LLMClient,
    kb: KnowledgeBase,
    chat: Chat,
    config: SummarizeMessageRangeConfig,
  ) {
    // Already exists so just return it.
    const extant = kb.metadata.get(kb.chat.messageRef(chat, config.end, true)); // TODO range
    if (extant) return { type: "chat message range", summary: extant.summary };

    const newMessage = chat.getMessage(config.end);
    if (!newMessage)
      throw new Error(`Message ${config.end} not found in chat.`);

    let previousSummary: string | null = null;
    let messages: Message[] = [];
    // Walk back through the chat history.
    // If using existing summaries then stop when you find one.
    let id = newMessage.parentId;
    if (id) {
      while (true) {
        const msg = chat.getMessage(id);
        if (!msg) throw new Error(`Message ${id} not found in chat.`);
        messages.push(msg);
        if (config.useExistingSummaries) {
          const meta = kb.metadata.get(
            kb.chat.messageRef(chat, config.end, true), // TODO range
          );
          if (meta?.summary) {
            previousSummary = meta.summary.summary;
            break;
          }
        }
      }
    }

    const prompt = dedent`
    DATA:
    Current summary:
    ${previousSummary ? previousSummary : "No summary yet."}

    Recent messages (last ${messages.length}):
    ${
      messages.length === 0
        ? "No messages yet."
        : messages
            .map((msg) => `<msg role=${msg.role}>\n${msg.content}\n</msg>`)
            .join("\n")
    }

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
    - Keep summary concise but complete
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

    const response = await llm.cheapQuery(prompt);
    const summary = parseJsonResponse<MessageRangeSummaryContent>(
      response.content,
      "chat message range",
    );

    // TODO update kb with the new summary.

    return [
      summary,
      response.tokenUsage.inputTokens,
      response.tokenUsage.outputTokens,
    ];

    // Grab all of the messages from end until the most recent summary, or the start if none.
    // Build prompt with summary and messages.
    // Update KB with the summary.

    // TODO implement
    // TODO
    // 1. If using existing summaries then use kb to find the most recent summary
    //    with the same start range. Note that messageId as a string has no start so
    //    it just goes to the beginning of the chat history.
    // 2. Else, pass the entire range to the LLM to summarize.
    //    The prompt should note that that is the start of the chat.
    // 3. If the end is the actual latest message then note that in the prompt.
    // 4. If the prompt would be too big for the context window then either summarize
    //    smaller ranges or throw an error, depending on what the user wants.
  }

  export interface SummarizeMessageRangeConfig {
    // When start is null then summarize from the beginning of the chat.
    start: string | null;
    end: string;
    // If true then use existing summaries in the KnowlegeBase instead of the
    // entire chat history, if possible.
    // Note that only summaries with the same start range will be used.
    useExistingSummaries: boolean;
    // If the prompt is too big for the context window then summarize subsets.
    // If false then throw an error.
    chunk: boolean; // TODO
  }

  export interface MessageRangeSummaryContent extends BaseSummaryContent {
    type: "chat message range";
  }
}
/*
export async function handleMessage(
  llm: LLMClient,
  chat: Chat,
  content: string,
  sender: string,
): Promise<[Message, number, number]> {
  const prompt = buildPrompt(chat, content);
  const llmResult = await llm.qualityQuery(prompt);
  const result = parseJsonResponse<ChatResponseContent>(
    llmResult.content,
    "chat response",
  );

  // Update chat state
  chat.summary.update(result.summary);

  const userMessage = Message.create(
    `msg_${Date.now()}_user`,
    sender,
    content,
    { type: "rolling", messageCount: chat.defaultMessageCount },
  );
  chat.message.add(userMessage);

  const assistantMessage = Message.create(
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
*/
