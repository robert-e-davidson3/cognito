import OpenAI from "openai";
import { LLMClient, QueryResponse } from "./client.js";
import type { Message } from "./message.js";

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
    message: string | Message[],
    model: string,
  ): Promise<QueryResponse> {
    const messages: OpenAI.ChatCompletionMessageParam[] =
      typeof message === "string"
        ? [{ role: "user", content: message }]
        : message.map((m) => ({
            role: m.role === "user" ? "user" : "assistant",
            content: m.content,
          }));

    const completion = await this.client.chat.completions.create({
      model,
      messages,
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

  async cheapQuery(message: string | Message[]): Promise<QueryResponse> {
    return this.sendMessage(message, this.cheapModel);
  }

  async qualityQuery(message: string | Message[]): Promise<QueryResponse> {
    return this.sendMessage(message, this.qualityModel);
  }
}
