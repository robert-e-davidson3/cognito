/**
 * Chat System Design
 *
 * Purpose:
 * Provides a branching conversation structure that maintains context across multiple
 * interaction paths. Designed to support exploration of different approaches or answers
 * to the same question while preserving the full context tree.
 *
 * Key Concepts:
 * - Messages form a tree structure where each message can have multiple children
 * - Message IDs are deterministic, based on content and parent hashes
 * - All chat data is stored in a single YAML file for each chat
 *
 * Data Structure:
 * - Chat
 *   ├── id: ISO timestamp
 *   └── Messages: array of all messages in chat
 *      ├── Message 1 (root)
 *      ├── Message 2 (child of 1)
 *      ├── Message 3 (also child of 1, alternate branch)
 *      └── Message 4 (child of 2)
 *
 * Usage:
 * 1. Create chat with LLM client
 * 2. Add messages, specifying parent for replies/branches
 * 3. Navigate threads using getThread() and getChildren()
 */

import { join } from "path";
import * as yaml from "yaml";
import { readFile, writeFile, mkdir } from "fs/promises";
import { Message, Messages } from "../llm/message.js";
import type { LLMClient } from "../llm/client.js";

export function createChat(llm: LLMClient): Chat {
  return new Chat(new Date().toISOString(), llm);
}

export class Chat {
  private _messages: Messages;
  readonly id: string;

  constructor(
    id: string,
    private llm: LLMClient,
    messages: Message[] = [],
  ) {
    this.id = id;
    this._messages = new Messages(messages);
  }

  static create(llm: LLMClient): Chat {
    const id = new Date().toISOString();
    return new Chat(id, llm);
  }

  async sendMessage(content: string, parentId?: string): Promise<Message> {
    const userMessage = Message.create(content, "user", parentId);
    this._messages.add(userMessage);

    const thread = parentId
      ? this._messages.getThread(parentId)
      : [userMessage];

    const response = await this.llm.qualityQuery(thread);

    const assistantMessage = Message.create(
      response.content,
      "assistant",
      userMessage.id,
    );
    this._messages.add(assistantMessage);

    return assistantMessage;
  }

  async retry(messageId: string): Promise<Message> {
    const message = this._messages.get(messageId);
    if (!message) {
      throw new Error(`Message ${messageId} not found`);
    }
    if (message.role !== "assistant") {
      throw new Error(`Can only retry assistant messages, got ${message.role}`);
    }

    const parent = this._messages.getParent(messageId);
    if (!parent) {
      throw new Error(`Parent message not found for ${messageId}`);
    }

    const thread = this._messages.getThread(parent.id);
    const response = await this.llm.qualityQuery(thread);

    const retryMessage = Message.create(
      response.content,
      "assistant",
      parent.id,
    );
    this._messages.add(retryMessage);
    return retryMessage;
  }

  getMessage(id: string): Message | undefined {
    return this._messages.get(id);
  }

  getThread(messageId: string): Message[] {
    return this._messages.getThread(messageId);
  }

  getChildren(messageId?: string): Message[] {
    return this._messages.getChildren(messageId);
  }

  get messages(): Message[] {
    return this._messages.messages;
  }

  toJSON() {
    return {
      id: this.id,
      messages: this._messages.messages,
    };
  }
}

export async function loadChat(path: string, llm: LLMClient): Promise<Chat> {
  const chatContent = await readFile(path, "utf8");
  const { id, messages } = yaml.parse(chatContent) as {
    id: string;
    messages: Message[];
  };
  return new Chat(id, llm, messages);
}

export async function saveChat(chat: Chat, directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  const path = join(directory, `${chat.id}.yaml`);
  await writeFile(path, yaml.stringify(chat));
}
