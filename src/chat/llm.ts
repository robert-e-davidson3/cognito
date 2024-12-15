import { Chat, ChatMessage } from "./types.js";
import type { LLMClient } from "../llm-client.js";

interface LLMChatResponse {
  summary: string;
  response: string;
}

export class ChatLLM {
  constructor(private llm: LLMClient) {}

  private buildPrompt(chat: Chat, newMessage: string): string {
    const currentSummary = chat.summary.getCurrent();
    const activeMessages = chat.message.getActive();

    return `You are managing an ongoing conversation. Keep track of important context via a summary, and respond to the newest message.

${
  currentSummary
    ? `Current conversation summary:
${currentSummary.content}`
    : "No summary yet."
}

Recent messages (last ${chat.defaultMessageCount}):
${activeMessages.map((msg) => `${msg.sender}: ${msg.content}`).join("\n")}

New message:
user: ${newMessage}

Provide TWO things:
1. An updated summary of the conversation that captures all important information
2. A natural, contextually appropriate response to the new message

Format your response in YAML with these exact fields:
summary: >-
  [updated summary incorporating new context]
response: >-
  [your response to the message]

RULES:
- Summaries should be concise but complete
- Capture names, key facts, specific numbers, and important context
- Respond naturally as an AI assistant
- Reference information from the summary when relevant
- Stay focused on the current topic
- Do NOT include any other content or explanation`;
  }

  private parseResponse(content: string): LLMChatResponse {
    try {
      // Remove any markdown formatting if present
      const yamlContent = content.replace(/```yaml\n?|\n?```/g, "");
      const lines = yamlContent.split("\n");

      // Find the summary and response sections
      let summaryLines: string[] = [];
      let responseLines: string[] = [];
      let inSummary = false;
      let inResponse = false;

      for (const line of lines) {
        if (line.startsWith("summary:")) {
          inSummary = true;
          inResponse = false;
          continue;
        } else if (line.startsWith("response:")) {
          inSummary = false;
          inResponse = true;
          continue;
        }

        if (inSummary) {
          summaryLines.push(line.trim());
        } else if (inResponse) {
          responseLines.push(line.trim());
        }
      }

      return {
        summary: summaryLines.join(" ").replace(/^>-\s*/, ""),
        response: responseLines.join(" ").replace(/^>-\s*/, ""),
      };
    } catch (err) {
      console.error("Failed to parse LLM response:", content);
      throw new Error(`Failed to parse LLM response: ${err}`);
    }
  }

  async handleMessage(
    chat: Chat,
    content: string,
    sender: string,
  ): Promise<ChatMessage> {
    // Send to LLM
    const prompt = this.buildPrompt(chat, content);
    const llmResult = await this.llm.qualityQuery(prompt);
    const { summary, response } = this.parseResponse(llmResult.content);

    // Update summary
    chat.summary.update(summary);

    // Add user's message first
    const userMessage = ChatMessage.create(
      `msg_${Date.now()}_user`,
      sender,
      content,
      { type: "rolling", messageCount: chat.defaultMessageCount },
    );
    chat.message.add(userMessage);

    // Then add assistant's response
    const assistantMessage = ChatMessage.create(
      `msg_${Date.now()}_assistant`,
      "assistant",
      response,
      { type: "rolling", messageCount: chat.defaultMessageCount },
    );
    chat.message.add(assistantMessage);

    return assistantMessage;
  }
}
