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
 * - Summaries are stored in KnowledgeBase using message ranges as selectors
 * - All chat data is stored in a single YAML file for each chat
 *
 * Data Structure:
 * - Chat
 *   ├── Meta: id (ISO timestamp), config
 *   └── Messages: array of all messages in chat
 *      ├── Message 1 (root)
 *      ├── Message 2 (child of 1)
 *      ├── Message 3 (also child of 1, alternate branch)
 *      └── Message 4 (child of 2)
 *
 * URLs:
 * - Full chat: chat://{chatId}
 * - Single message: chat://{chatId}/message/{messageId}
 * - Message range: chat://{chatId}/range/{startId}/{endId}
 *
 * Usage:
 * 1. Create chat with config
 * 2. Add messages, specifying parent for replies/branches
 * 3. Navigate threads using getThread() and getChildren()
 * 4. Access summaries through KB integration
 */

import { join } from "path";
import * as yaml from "yaml";
import { readFile, writeFile, mkdir } from "fs/promises";
import dedent from "dedent";
import { hashify } from "../knowledge/knowledgebase.js";
import { KnowledgeBase } from "../knowledge/index.js";
import type { DocumentRef, Summary } from "../knowledge/types.js";
import type { LLMClient } from "../llm/common.js";

export class Chat {
  private messageCommands: MessageCommands;
  private summaryCommands: SummaryCommands;

  private constructor(
    public meta: ChatMeta,
    private kb: KnowledgeBase,
    llm: LLMClient,
    messages: ChatMessage[] = [],
    parentChildMap: Map<string, Set<string>> = new Map(),
  ) {
    this.messageCommands = new MessageCommands(
      this,
      llm,
      messages,
      parentChildMap,
    );
    this.summaryCommands = new SummaryCommands(this, kb);
  }

  get message(): MessageCommands {
    return this.messageCommands;
  }

  get summary(): SummaryCommands {
    return this.summaryCommands;
  }

  url(): string {
    return `chat://${this.meta.id}`;
  }
  static async create(
    kb: KnowledgeBase,
    llm: LLMClient,
    config: ChatConfig,
  ): Promise<Chat> {
    const meta: ChatMeta = {
      id: Chat.generateChatId(),
      config,
    };

    await mkdir(kb.path.chats, { recursive: true });
    const chatFile = join(kb.path.chats, `${meta.id}.yaml`);
    await writeFile(chatFile, yaml.stringify({ meta, messages: [] }));

    return new Chat(meta, kb, llm);
  }

  static async load(
    kb: KnowledgeBase,
    llm: LLMClient,
    chatId: string,
  ): Promise<Chat> {
    const chatFile = join(kb.path.chats, `${chatId}.yaml`);
    const chatContent = await readFile(chatFile, "utf8");
    const { meta, messages } = yaml.parse(chatContent) as {
      meta: ChatMeta;
      messages: ChatMessage[];
    };

    const chat = new Chat(meta, kb, llm, messages);

    return chat;
  }

  async save(): Promise<void> {
    const chatFile = join(this.kb.path.chats, `${this.meta.id}.yaml`);
    await writeFile(
      chatFile,
      yaml.stringify({
        meta: this.meta,
        messages: this.messageCommands,
      }),
    );
  }

  private static generateChatId(): string {
    // Using ISO string for readability and sortability
    // Format: YYYY-MM-DDTHH:mm:ss.sssZ
    return new Date().toISOString();
  }
}

export interface ChatMessage {
  id: string;
  parentId: string | null;
  sender: Sender;
  timestampUnixMs: number;
  content: string;
}

export type Sender = typeof USER_SENDER | typeof ASSISTANT_SENDER;
export const USER_SENDER = "user" as const;
export const ASSISTANT_SENDER = "assistant" as const;

export interface ChatMeta {
  id: string;
  config: ChatConfig;
}

export interface ChatConfig {
  summarize: boolean;
  summaryInterval: number;
}

class MessageCommands {
  private parentChildMap: Map<string, Set<string>>;

  constructor(
    private chat: Chat,
    private llm: LLMClient,
    private messages: ChatMessage[],
    parentChildMap?: Map<string, Set<string>>,
  ) {
    if (parentChildMap) {
      this.parentChildMap = parentChildMap;
    } else {
      this.parentChildMap = MessageCommands.buildParentChildMap(messages);
    }
  }

  ref(idOrStartId?: string | null, endId?: string | null): DocumentRef {
    return { url: this.url(idOrStartId, endId) };
  }

  url(idOrStartId?: string | null, endId?: string | null): string {
    // URL for a single message
    if (idOrStartId && endId === undefined)
      return `${this.chat.url()}/message/${idOrStartId}`;

    // URL for a range
    idOrStartId = idOrStartId === undefined ? null : idOrStartId;
    endId = endId === undefined ? null : endId;
    return `${this.chat.url()}/range/${idOrStartId}/${endId}`;
  }

  get(messageId: string): ChatMessage | null {
    return this.messages.find((m) => m.id === messageId) || null;
  }

  getThread(childMessageId: string): ChatMessage[] | null {
    const message = this.messages.find((m) => m.id === childMessageId);
    if (!message) return null;

    const thread: ChatMessage[] = [];
    let current: ChatMessage | undefined = message;

    while (current) {
      thread.unshift(current);
      current = current.parentId
        ? this.messages.find((m) => m.id === current?.parentId)
        : undefined;
    }

    return thread;
  }

  getChildren(messageId: string): ChatMessage[] | null {
    const message = this.messages.find((m) => m.id === messageId);
    if (!message) return null;
    const children = this.parentChildMap.get(message.id);
    if (!children) return null;
    return Array.from(children.values())
      .map((id) => this.get(id))
      .filter((x: ChatMessage | null): x is ChatMessage => !!x);
  }

  // Adds user's message, sends to LLM, and adds assistant's response.
  // Returns the assistant's response.
  add(content: string, parentId?: string): ChatMessage {
    if (parentId && !this.messages.find((m) => m.id === parentId))
      throw new Error(`Parent message ${parentId} not found`);

    const message: ChatMessage = {
      id: parentId ? hashify(parentId + content) : hashify(content),
      parentId: parentId || null,
      sender: USER_SENDER,
      timestampUnixMs: Date.now(),
      content,
    };

    this.messages.push(message);

    if (parentId) {
      let children = this.parentChildMap.get(parentId);
      if (!children) {
        children = new Set();
        this.parentChildMap.set(parentId, children);
      }
      children.add(message.id);
    }

    // TODO build prompt
    const prompt = "";
    this.llm.qualityQuery(content);

    return message;
  }

  private buildPrompt(message: ChatMessage, rolling: boolean): string {
    return dedent`
      dd
      zz`;
  }

  private static buildParentChildMap(
    messages: ChatMessage[],
  ): Map<string, Set<string>> {
    const parentChildMap = new Map<string, Set<string>>();

    for (const message of messages) {
      if (message.parentId) {
        let children = parentChildMap.get(message.parentId);
        if (!children) {
          children = new Set();
          parentChildMap.set(message.parentId, children);
        }
        children.add(message.id);
      }
    }

    return parentChildMap;
  }
}

class SummaryCommands {
  private rollingCommands: RollingSummaryCommands;

  constructor(
    private chat: Chat,
    private kb: KnowledgeBase,
  ) {
    this.rollingCommands = new RollingSummaryCommands(chat, kb);
  }

  get rolling(): RollingSummaryCommands {
    return this.rollingCommands;
  }

  get(messageId: string): string | null {
    const message = this.chat.message.get(messageId);
    if (!message) return null;

    const metadata = this.kb.metadata.get(this.chat.message.ref(messageId));
    return metadata?.summary?.summary || null;
  }

  set(messageId: string, summary: Summary): void {
    const ref = this.chat.message.ref(messageId);
    this.kb.metadata.set(ref);
    this.kb.metadata.addSummary(ref, summary);
  }
}

class RollingSummaryCommands {
  constructor(
    private chat: Chat,
    private kb: KnowledgeBase,
  ) {}

  get(messageId: string): string | null {
    const thread = this.chat.message.getThread(messageId);
    if (!thread) throw new Error(`Thread from ${messageId} not found`);

    const metadata = this.kb.metadata.get(
      this.chat.message.ref(thread[0].id, messageId),
    );
    return metadata?.summary?.summary || null;
  }

  set(messageId: string, summary: Summary): void {
    const thread = this.chat.message.getThread(messageId);
    if (!thread) throw new Error(`Thread from ${messageId} not found`);

    const ref = this.chat.message.ref(thread[0].id, messageId);
    this.kb.metadata.set(ref); // only sets metadata if it doesn't exist
    this.kb.metadata.addSummary(ref, summary);
  }
}
