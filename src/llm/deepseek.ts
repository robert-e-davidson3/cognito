import OpenAI from "openai";
import { LLMClient, QueryResponse } from "./common.js";

export class DeepSeekClient implements LLMClient {
  private client: OpenAI;
  readonly cheapModel: string;
  readonly qualityModel: string;

  constructor(apiKey: string) {
    this.client = new OpenAI({
      baseURL: "https://api.deepseek.com",
      apiKey,
    });
    this.cheapModel = "deepseek-chat";
    this.qualityModel = "deepseek-chat";
  }

  private async sendMessage(
    content: string,
    model: string,
  ): Promise<QueryResponse> {
    const completion = await this.client.chat.completions.create({
      model,
      messages: [
        {
          role: "user",
          content,
        },
      ],
    });
    const response = completion.choices[0].message.content;
    if (response === null) throw new Error(`No response from DeepSeek API`);

    return {
      content: response,
      tokenUsage: {
        inputTokens: completion.usage?.prompt_tokens ?? 0,
        outputTokens: completion.usage?.completion_tokens ?? 0,
      },
    };
  }

  async cheapQuery(content: string): Promise<QueryResponse> {
    return this.sendMessage(content, this.cheapModel);
  }

  async qualityQuery(content: string): Promise<QueryResponse> {
    return this.sendMessage(content, this.qualityModel);
  }
}
