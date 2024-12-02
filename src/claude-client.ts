import Anthropic from "@anthropic-ai/sdk";
import dedent from "dedent";
import { parse } from "yaml";

import type { EmailSummary } from "./email-types";

export class ClaudeClient {
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async summarizeEmail(content: string): Promise<EmailSummary> {
    const raw = await this.sendMessage(dedent`
            Analyze this email and provide output in YAML format following exactly this structure.
            Do not add markdown formatting or extra content.
            Structure:

            participants:
              - name: [full name]
                email: [email address if present, otherwise omit]
                address: [physical address if present, otherwise omit]
              # repeat for each person mentioned
            
            interesting_facts:
              # 1-3 noteworthy or unusual pieces of information from the email
              - [fact 1]
              - [fact 2]  # optional
              - [fact 3]  # optional
            
            key_points:
              # main points, action items, or important context
              - [point 1]
              - [point 2]
              # add more as needed
            
            summary: >-
              [A concise 1-2 sentence summary of the entire email]

            meta: >-
              [Optional: Include analytical insights about broader context and significance, such as:
              - How this connects to larger business/historical events or patterns
              - Notable organizational or industry dynamics at play
              - Communication styles or behaviors typical of the era/industry/situation
              - Underlying issues that may reflect broader trends
              - Cultural or institutional patterns that provide context
              Only include if you identify meaningful connections or patterns beyond the immediate content.]

            Email to analyze:
            ${content}
        `);

    try {
      return parse(raw);
    } catch (e) {
      console.error("Failed to parse Claude response:", raw);
      throw e;
    }
  }

  async analyzeRelationships(content: string): Promise<string> {
    return this.sendMessage(dedent`
            Analyze the relationships and sentiment in this email. Focus on:
            - Sender's attitude toward recipients
            - Power dynamics
            - Any signs of tension or collaboration
            - Level of formality

            Email:
            ${content}
        `);
  }

  private async sendMessage(content: string): Promise<string> {
    const message = await this.client.messages.create({
      model: "claude-3-haiku-20240307",
      max_tokens: 1024,
      messages: [
        {
          role: "user",
          content,
        },
      ],
    });

    const contentPart = message.content[0];
    if (contentPart.type !== "text") {
      throw new Error(
        `Unexpected response type from Claude API: ${JSON.stringify(contentPart, null, 2)}`,
      );
    }

    return contentPart.text;
  }
}
