/* 
Basic unit of LLM usage is a message.
A message can have a parent; messages chained this way are a thread.
A message can be parent to many messages; this enables branching.
The goal of this feature is to provide a bedrock for building other features.
*/
import { createHash } from "crypto";

export class Message {
  readonly id: string;

  constructor(
    readonly content: string, // The actual message content
    readonly role: string, // Typically "user" or "assistant"
    readonly timestamp: number, // Creation timestamp (unix epoch ms) - enables branching
    readonly parentId?: string, // Optional parent message ID, for threading
  ) {
    this.id = this.generateId();
  }

  static create(content: string, role: string, parent_id?: string): Message {
    return new Message(content, role, Date.now(), parent_id);
  }

  private generateId(): string {
    const input = `${this.parentId || "null"} ${this.timestamp} ${this.role} ${this.content}`;
    return createHash("sha256").update(input).digest("hex");
  }
}

export class Messages {
  private _messages: Map<string, Message> = new Map();
  private children: Map<string, Set<string>> = new Map();

  constructor(messages: Message[] = []) {
    messages.forEach((msg) => this.add(msg));
  }

  add(message: Message): void {
    this._messages.set(message.id, message);

    if (message.parentId) {
      if (!this.children.has(message.parentId)) {
        this.children.set(message.parentId, new Set());
      }
      this.children.get(message.parentId)!.add(message.id);
    }
  }

  remove(id: string): void {
    const message = this._messages.get(id);
    if (!message) return;

    // Remove from children map if it's a child
    if (message.parentId) {
      this.children.get(message.parentId)?.delete(id);
    }

    // Recursively remove all children
    const childIds = this.children.get(id) || new Set();
    for (const childId of childIds) {
      this.remove(childId);
    }

    // Remove its children entries and the message itself
    this.children.delete(id);
    this._messages.delete(id);
  }

  get(id: string): Message | undefined {
    return this._messages.get(id);
  }

  getParent(id: string): Message | undefined {
    const message = this._messages.get(id);
    return message?.parentId ? this._messages.get(message.parentId) : undefined;
  }

  getChildren(id?: string): Message[] {
    if (!id) {
      return Array.from(this._messages.values()).filter((m) => !m.parentId);
    }
    const childIds = this.children.get(id) || new Set();
    return Array.from(childIds).map((id) => this._messages.get(id)!);
  }

  getSiblings(id: string): Message[] {
    const message = this._messages.get(id);
    if (!message?.parentId) return [];

    return this.getChildren(message.parentId).filter((m) => m.id !== id);
  }

  getThread(id: string): Message[] {
    const thread: Message[] = [];
    let current = this._messages.get(id);

    while (current) {
      thread.unshift(current);
      current = current.parentId
        ? this._messages.get(current.parentId)
        : undefined;
    }

    return thread;
  }

  get messages(): Message[] {
    return Array.from(this._messages.values());
  }
}
