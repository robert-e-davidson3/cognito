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
import { hashify } from "../knowledge/knowledgebase.js";
import { KnowledgeBase } from "../knowledge/index.js";
import type { DocumentRef } from "../knowledge/types.js";

export class Chat {
  private constructor(
    public meta: ChatMeta,
    private kb: KnowledgeBase,
    private messages: ChatMessage[] = [],
    private parentChildMap: Map<string, Set<string>> = new Map(),
  ) {}

  public chatUrl(): string {
    return `chat://${this.meta.id}`;
  }

  public messageRef(messageId: string): DocumentRef {
    return {
      url: this.messageUrl(messageId),
    };
  }

  public messageUrl(messageId: string): string {
    return `${this.chatUrl()}/message/${messageId}`;
  }

  public rangeRef(startId: string | null, endId: string): DocumentRef {
    return { url: this.rangeUrl(startId, endId) };
  }

  public rangeUrl(startId: string | null, endId: string): string {
    return `${this.chatUrl()}/range/${startId}/${endId}`;
  }

  private static generateChatId(): string {
    // Using ISO string for readability and sortability
    // Format: YYYY-MM-DDTHH:mm:ss.sssZ
    return new Date().toISOString();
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

  static async create(kb: KnowledgeBase, config: ChatConfig): Promise<Chat> {
    const meta: ChatMeta = {
      id: Chat.generateChatId(),
      config,
    };

    await mkdir(kb.path.chats, { recursive: true });
    const chatFile = join(kb.path.chats, `${meta.id}.yaml`);
    await writeFile(chatFile, yaml.stringify({ meta, messages: [] }));

    return new Chat(meta, kb);
  }

  static async load(kb: KnowledgeBase, chatId: string): Promise<Chat> {
    const chatFile = join(kb.path.chats, `${chatId}.yaml`);
    const chatContent = await readFile(chatFile, "utf8");
    const { meta, messages } = yaml.parse(chatContent) as {
      meta: ChatMeta;
      messages: ChatMessage[];
    };

    const chat = new Chat(
      meta,
      kb,
      messages,
      Chat.buildParentChildMap(messages),
    );

    return chat;
  }

  private async save(): Promise<void> {
    const chatFile = join(this.kb.path.chats, `${this.meta.id}.yaml`);
    await writeFile(
      chatFile,
      yaml.stringify({
        meta: this.meta,
        messages: this.messages,
      }),
    );
  }

  get message() {
    return {
      add: async (content: string, sender: string, parentId?: string) => {
        if (parentId && !this.messages.find((m) => m.id === parentId)) {
          throw new Error(`Parent message ${parentId} not found`);
        }

        const message: ChatMessage = {
          id: parentId ? hashify(parentId + content) : hashify(content),
          parentId: parentId || null,
          sender,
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

        await this.save();
        return message;
      },

      get: (messageId: string): ChatMessage | null => {
        return this.messages.find((m) => m.id === messageId) || null;
      },

      getThread: (messageId: string): ChatMessage[] | null => {
        const message = this.messages.find((m) => m.id === messageId);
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
      },

      getChildren: (messageId: string): ChatMessage[] => {
        const children = this.parentChildMap.get(messageId);
        if (!children) return [];

        return this.messages.filter((msg) => children.has(msg.id));
      },
    };
  }

  get summary() {
    return {
      get: (messageId: string): string | null => {
        const message = this.message.get(messageId);
        if (!message) return null;

        const metadata = this.kb.metadata.get(this.messageRef(messageId));
        return metadata?.summary?.summary || null;
      },

      getRolling: (messageId: string): string | null => {
        const message = this.message.get(messageId);
        if (!message) return null;

        const thread = this.message.getThread(messageId);
        if (!thread) return null;

        const metadata = this.kb.metadata.get(
          this.rangeRef(thread[0].id, messageId),
        );
        return metadata?.summary?.summary || null;
      },

      ensure: async (messageId: string): Promise<string> => {
        const message = this.message.get(messageId);
        if (!message) throw new Error(`Message ${messageId} not found`);

        const ref = this.messageRef(messageId);
        let metadata = this.kb.metadata.get(ref);

        if (!metadata?.summary) {
          // TODO: Generate summary using summarizer
          throw new Error("Summary generation not implemented");
        }

        return metadata.summary.summary;
      },

      ensureRolling: async (messageId: string): Promise<string> => {
        const message = this.message.get(messageId);
        if (!message) throw new Error(`Message ${messageId} not found`);

        const thread = this.message.getThread(messageId);
        if (!thread) throw new Error("Failed to get message thread");

        const ref = this.rangeRef(thread[0].id, messageId);
        let metadata = this.kb.metadata.get(ref);

        if (!metadata?.summary) {
          // TODO: Generate rolling summary using summarizer
          throw new Error("Rolling summary generation not implemented");
        }

        return metadata.summary.summary;
      },
    };
  }
}

export interface ChatMessage {
  id: string;
  parentId: string | null;
  sender: string;
  timestampUnixMs: number;
  content: string;
}

export interface ChatMeta {
  id: string;
  config: ChatConfig;
}

export interface ChatConfig {
  summarize: boolean;
  summaryInterval: number;
}
