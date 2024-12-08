import Anthropic from "@anthropic-ai/sdk";

export interface ClaudeConfig {
  apiKey: string;
  cheapModel: string;
  qualityModel: string;
}

export class ClaudeClient {
  private client: Anthropic;
  readonly cheapModel: string;
  readonly qualityModel: string;

  constructor(config: ClaudeConfig) {
    this.client = new Anthropic({ apiKey: config.apiKey });
    this.cheapModel = config.cheapModel;
    this.qualityModel = config.qualityModel;
  }

  async sendMessage(content: string, model: string): Promise<string> {
    const message = await this.client.messages.create({
      model,
      max_tokens: 4096, // max for haiku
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

  async cheapQuery(content: string): Promise<string> {
    return this.sendMessage(content, this.cheapModel);
  }

  async qualityQuery(content: string): Promise<string> {
    return this.sendMessage(content, this.qualityModel);
  }
}
