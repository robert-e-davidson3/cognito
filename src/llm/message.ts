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
    readonly parent_id?: string, // Optional parent message ID, for threading
  ) {
    this.id = this.generateId();
  }

  static create(content: string, role: string, parent_id?: string): Message {
    return new Message(content, role, Date.now(), parent_id);
  }

  private generateId(): string {
    const input = `${this.parent_id || "null"} ${this.timestamp} ${this.role} ${this.content}`;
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

    if (message.parent_id) {
      if (!this.children.has(message.parent_id)) {
        this.children.set(message.parent_id, new Set());
      }
      this.children.get(message.parent_id)!.add(message.id);
    }
  }

  remove(id: string): void {
    const message = this._messages.get(id);
    if (!message) return;

    // Remove from children map if it's a child
    if (message.parent_id) {
      this.children.get(message.parent_id)?.delete(id);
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
    return message?.parent_id
      ? this._messages.get(message.parent_id)
      : undefined;
  }

  getChildren(id?: string): Message[] {
    if (!id) {
      return Array.from(this._messages.values()).filter((m) => !m.parent_id);
    }
    const childIds = this.children.get(id) || new Set();
    return Array.from(childIds).map((id) => this._messages.get(id)!);
  }

  getSiblings(id: string): Message[] {
    const message = this._messages.get(id);
    if (!message?.parent_id) return [];

    return this.getChildren(message.parent_id).filter((m) => m.id !== id);
  }

  getThread(id: string): Message[] {
    const thread: Message[] = [];
    let current = this._messages.get(id);

    while (current) {
      thread.unshift(current);
      current = current.parent_id
        ? this._messages.get(current.parent_id)
        : undefined;
    }

    return thread;
  }

  get messages(): Message[] {
    return Array.from(this._messages.values());
  }
}
