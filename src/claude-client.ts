import Anthropic from "@anthropic-ai/sdk";

export class ClaudeClient {
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async sendMessage(content: string): Promise<string> {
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
