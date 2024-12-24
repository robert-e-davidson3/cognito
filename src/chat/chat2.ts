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
 * - All chat data is stored in a single YAML file for reliability
 *
 * Data Structure:
 * - Chat
 *   ├── Meta: timestamp, config
 *   └── Messages: array of all messages in the chat
 *      ├── Message 1 (root)
 *      ├── Message 2 (child of 1)
 *      ├── Message 3 (also child of 1, alternate branch)
 *      └── Message 4 (child of 2)
 *
 * Usage:
 * 1. Create chat with unique ID and config
 * 2. Add messages, specifying parent for replies/branches
 * 3. Navigate threads using getThread() and getChildren()
 * 4. Access summaries through KnowledgeBase when needed
 */

import { join } from "path";
import * as yaml from "yaml";
import { readFile, writeFile, mkdir } from "fs/promises";
import { hashify } from "../knowledge/knowledgebase.js";
import { KnowledgeBase, DocumentRef } from "../knowledge/index.js";

export interface ChatMessage {
  id: string;
  parentId: string | null; // null for root messages
  sender: string; // Who sent/generated this message
  timestampUnixMs: number;
  content: string;
}

export class Chat {
  private messages: ChatMessage[] = [];
  private parentChildMap: Map<string, Set<string>> = new Map();

  constructor(
    private meta: ChatMeta,
    private kb: KnowledgeBase,
  ) {}

  static async create(kb: KnowledgeBase, config: ChatConfig): Promise<Chat> {
    const meta: ChatMeta = {
      startedAtUnixMs: Date.now(),
      config,
    };

    // Create chat directory and save initial state
    await mkdir(kb.path.chats, { recursive: true });
    const chatFile = join(kb.path.chats, `${meta.startedAtUnixMs}.yaml`);
    await writeFile(chatFile, yaml.stringify({ meta, messages: [] }));

    return new Chat(meta, kb);
  }

  static async load(kb: KnowledgeBase, startedAtUnixMs: number): Promise<Chat> {
    const chatFile = join(kb.path.chats, `${startedAtUnixMs}.yaml`);
    const chatContent = await readFile(chatFile, "utf8");
    const { meta, messages } = yaml.parse(chatContent) as {
      meta: ChatMeta;
      messages: ChatMessage[];
    };

    const chat = new Chat(meta, kb);
    chat.messages = messages;

    // Rebuild parent-child map
    for (const message of messages) {
      if (message.parentId) {
        let children = chat.parentChildMap.get(message.parentId);
        if (!children) {
          children = new Set();
          chat.parentChildMap.set(message.parentId, children);
        }
        children.add(message.id);
      }
    }

    return chat;
  }

  private async save(): Promise<void> {
    const chatFile = join(
      this.kb.path.chats,
      `${this.meta.startedAtUnixMs}.yaml`,
    );
    await writeFile(
      chatFile,
      yaml.stringify({
        meta: this.meta,
        messages: this.messages,
      }),
    );
  }

  async addMessage(
    content: string,
    sender: string,
    parentId: string | null = null,
  ): Promise<ChatMessage> {
    // Validate parent exists if specified
    if (parentId && !this.messages.find((m) => m.id === parentId)) {
      throw new Error(`Parent message ${parentId} not found`);
    }

    const message: ChatMessage = {
      id: parentId ? hashify(parentId + hashify(content)) : hashify(content),
      parentId,
      sender,
      timestampUnixMs: Date.now(),
      content,
    };

    this.messages.push(message);

    // Update parent-child map
    if (parentId) {
      let children = this.parentChildMap.get(parentId);
      if (!children) {
        children = new Set();
        this.parentChildMap.set(parentId, children);
      }
      children.add(message.id);
    }

    await this.save();

    // Handle summarization if enabled
    if (this.meta.config.summarize) {
      const thread = await this.getThread(message.id);
      if (thread.length >= this.meta.config.summaryInterval) {
        // Create DocumentRef for this portion of the chat
        const chatRef = {
          url: `chat://${this.meta.startedAtUnixMs}`,
          selector: `messages/${thread[0].id}-${message.id}`,
          hash: message.id,
        };

        // Check if we already have a summary
        const existing = await this.kb.metadata.get(chatRef);
        if (!existing?.summary) {
          // We need to generate a new summary
          // Note: Implementation of generateSummary would be handled by a separate class
          // that knows how to interact with LLMs and format the content appropriately
          await this.generateSummary(thread, chatRef);
        }
      }
    }

    return message;
  }

  async getThread(messageId: string): Promise<ChatMessage[]> {
    const message = this.messages.find((m) => m.id === messageId);
    if (!message) throw new Error(`Message ${messageId} not found`);

    const thread: ChatMessage[] = [];
    let current: ChatMessage | undefined = message;

    // Walk up the parent chain
    while (current) {
      thread.unshift(current);
      current = current.parentId
        ? this.messages.find((m) => m.id === current?.parentId)
        : undefined;
    }

    return thread;
  }

  async getChildren(messageId: string): Promise<ChatMessage[]> {
    const children = this.parentChildMap.get(messageId);
    if (!children) return [];

    return this.messages.filter((msg) => children.has(msg.id));
  }

  // Gets the most recent summary for a given thread
  async getSummary(messageId: string): Promise<string | null> {
    if (!this.meta.config.summarize) return null;

    const thread = await this.getThread(messageId);
    const lastMessage = thread[thread.length - 1];

    // Look up summary in KnowledgeBase
    const chatRef = {
      url: `chat://${this.meta.startedAtUnixMs}`,
      selector: `messages/${thread[0].id}-${lastMessage.id}`,
      hash: lastMessage.id,
    };

    const metadata = await this.kb.metadata.get(chatRef);
    return metadata?.summary?.summary || null;
  }

  private async generateSummary(
    thread: ChatMessage[],
    ref: DocumentRef,
  ): Promise<void> {
    // This would be implemented by a class that knows how to:
    // 1. Format chat messages for the LLM
    // 2. Generate appropriate prompts
    // 3. Process the response
    // 4. Store the summary in KnowledgeBase
    throw new Error("Not implemented");
  }
}

export interface ChatMeta {
  startedAtUnixMs: number;
  config: ChatConfig;
}

export interface ChatConfig {
  summarize: boolean; // Whether to generate summaries for context
  summaryInterval: number; // How many messages before generating a new summary
}
