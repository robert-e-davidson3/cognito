export class ChatMessage {
  readonly id: string;
  readonly sender: string;
  readonly timestampUnixMs: number;
  readonly content: string;
  readonly createdBy: string;
  readonly deleted: boolean;
  readonly contextMode: {
    type: "rolling" | "full";
    messageCount?: number;
  };

  constructor(
    id: string,
    sender: string,
    timestampUnixMs: number,
    content: string,
    createdBy: string,
    deleted: boolean,
    contextMode: { type: "rolling" | "full"; messageCount?: number },
  ) {
    this.id = id;
    this.sender = sender;
    this.timestampUnixMs = timestampUnixMs;
    this.content = content;
    this.createdBy = createdBy;
    this.deleted = deleted;
    this.contextMode = contextMode;
  }

  static create(
    id: string,
    sender: string,
    content: string,
    contextMode: { type: "rolling" | "full"; messageCount?: number },
  ): ChatMessage {
    return new ChatMessage(
      id,
      sender,
      Date.now(),
      content,
      sender,
      false,
      contextMode,
    );
  }

  update(content: string, updatedBy: string): ChatMessage {
    return new ChatMessage(
      this.id,
      this.sender,
      Date.now(),
      content,
      updatedBy,
      this.deleted,
      this.contextMode,
    );
  }

  delete(): ChatMessage {
    return new ChatMessage(
      this.id,
      this.sender,
      Date.now(),
      this.content,
      this.createdBy,
      true,
      this.contextMode,
    );
  }
}

export class ChatSummaryEntry {
  readonly timestampUnixMs: number;
  readonly deleted: boolean;
  readonly content: string;
  readonly createdBy: {
    type: "message" | "manual";
    messageId?: string;
  };

  constructor(
    timestampUnixMs: number,
    deleted: boolean,
    content: string,
    createdBy: { type: "message" | "manual"; messageId?: string },
  ) {
    this.timestampUnixMs = timestampUnixMs;
    this.deleted = deleted;
    this.content = content;
    this.createdBy = createdBy;
  }

  static create(
    content: string,
    createdBy: { type: "message" | "manual"; messageId?: string },
  ): ChatSummaryEntry {
    return new ChatSummaryEntry(Date.now(), false, content, createdBy);
  }

  delete(): ChatSummaryEntry {
    return new ChatSummaryEntry(Date.now(), true, this.content, this.createdBy);
  }
}

export class Chat {
  readonly id: string;
  readonly startedAtUnixMs: number;
  readonly summaries: ChatSummaryEntry[];
  readonly messages: ChatMessage[][];
  readonly defaultMessageCount: number;

  constructor(
    id: string,
    startedAtUnixMs: number,
    summaries: ChatSummaryEntry[] = [],
    messages: ChatMessage[][] = [],
    defaultMessageCount: number = 3,
  ) {
    this.id = id;
    this.startedAtUnixMs = startedAtUnixMs;
    this.summaries = summaries;
    this.messages = messages;
    this.defaultMessageCount = defaultMessageCount;
  }

  static create(id: string, defaultMessageCount: number = 3): Chat {
    return new Chat(id, Date.now(), [], [], defaultMessageCount);
  }

  // Virtual classes for cleaner operation syntax
  get message() {
    return {
      add: (message: ChatMessage) => {
        this.messages.push([message]);
      },
      insert: (message: ChatMessage, position: number) => {
        if (position < 0) position = 0;
        if (position > this.messages.length) position = this.messages.length;
        this.messages.splice(position, 0, [message]);
      },
      update: (
        messageId: string,
        updatedContent: string,
        updatedBy: string,
      ): boolean => {
        const messageVersions = this.messages.find((versions) =>
          versions.some((msg) => msg.id === messageId),
        );

        if (!messageVersions) return false;

        const latestMessage = this.getLatestMessage(messageVersions);
        if (!latestMessage) return false;

        messageVersions.push(latestMessage.update(updatedContent, updatedBy));
        return true;
      },
      delete: (messageId: string): boolean => {
        const messageVersions = this.messages.find((versions) =>
          versions.some((msg) => msg.id === messageId),
        );

        if (!messageVersions) return false;

        const latestMessage = this.getLatestMessage(messageVersions);
        if (!latestMessage) return false;

        messageVersions.push(latestMessage.delete());
        return true;
      },
      getActive: (messageCount?: number): ChatMessage[] => {
        const limit = messageCount ?? this.defaultMessageCount;
        return this.messages
          .map((versions) => this.getLatestMessage(versions))
          .filter((msg): msg is ChatMessage => msg !== null)
          .slice(-limit);
      },
      getAll: (): ChatMessage[] => {
        return this.messages
          .map((versions) => this.getLatestMessage(versions))
          .filter((msg): msg is ChatMessage => msg !== null);
      },
    };
  }

  get summary() {
    return {
      add: (summary: ChatSummaryEntry) => {
        this.summaries.push(summary);
      },
      update: (content: string, messageId?: string) => {
        const summary = ChatSummaryEntry.create(content, {
          type: messageId ? "message" : "manual",
          messageId,
        });
        this.summaries.push(summary);
      },
      delete: (summaryIndex: number): boolean => {
        if (summaryIndex < 0 || summaryIndex >= this.summaries.length)
          return false;

        const deleted = this.summaries[summaryIndex].delete();
        this.summaries[summaryIndex] = deleted;
        return true;
      },
      getCurrent: (): ChatSummaryEntry | null => {
        return this.getActiveSummary(this.summaries);
      },
    };
  }

  private getLatestMessage(versions: ChatMessage[]): ChatMessage | null {
    for (let i = versions.length - 1; i >= 0; i--) {
      if (!versions[i].deleted) {
        return versions[i];
      }
    }
    return null;
  }

  private getActiveSummary(
    summaries: ChatSummaryEntry[],
  ): ChatSummaryEntry | null {
    for (let i = summaries.length - 1; i >= 0; i--) {
      if (!summaries[i].deleted) {
        return summaries[i];
      }
    }
    return null;
  }
}
