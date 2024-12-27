import { expect } from "chai";
import { mkdir, rm } from "fs/promises";
import { existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { KnowledgeBase } from "../knowledge/index.js";
import { Chat, ChatConfig } from "./chat.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

describe.only("Chat", () => {
  const testDir = join(__dirname, "temp", "chat-test");
  let kb: KnowledgeBase;
  let chat: Chat;

  const defaultConfig: ChatConfig = {
    summarize: true,
    summaryInterval: 3,
  };

  async function setupTestDir() {
    if (existsSync(testDir)) {
      await rm(testDir, { recursive: true });
    }
    await mkdir(testDir, { recursive: true });

    const config = {
      watch_directories: [],
    };

    return await KnowledgeBase.create(config, testDir, {} as any); // Mock LLM for testing
  }

  beforeEach(async () => {
    kb = await setupTestDir();
    chat = await Chat.create(kb, defaultConfig);
  });

  afterEach(async () => {
    if (kb) {
      kb.cleanup();
    }
    if (existsSync(testDir)) {
      await rm(testDir, { recursive: true });
    }
  });

  describe("Message Management", () => {
    it("should add root message correctly", async () => {
      const content = "Hello, world!";
      const message = await chat.message.add(content, "user");

      expect(message).to.have.property("content", content);
      expect(message).to.have.property("sender", "user");
      expect(message.parentId).to.be.null;

      const retrieved = chat.message.get(message.id);
      expect(retrieved).to.deep.equal(message);
    });

    it("should add child message correctly", async () => {
      const parent = await chat.message.add("Parent message", "user");
      const child = await chat.message.add(
        "Child message",
        "assistant",
        parent.id,
      );

      expect(child.parentId).to.equal(parent.id);

      const children = chat.message.getChildren(parent.id);
      expect(children).to.have.lengthOf(1);
      expect(children[0]).to.deep.equal(child);
    });

    it("should handle multiple children for one parent", async () => {
      const parent = await chat.message.add("Parent message", "user");
      const child1 = await chat.message.add(
        "First response",
        "assistant",
        parent.id,
      );
      const child2 = await chat.message.add(
        "Alternative response",
        "assistant",
        parent.id,
      );

      const children = chat.message.getChildren(parent.id);
      expect(children).to.have.lengthOf(2);
      expect(children.map((c) => c.id)).to.include.members([
        child1.id,
        child2.id,
      ]);
    });

    it("should get complete thread correctly", async () => {
      const msg1 = await chat.message.add("First message", "user");
      const msg2 = await chat.message.add(
        "Second message",
        "assistant",
        msg1.id,
      );
      const msg3 = await chat.message.add("Third message", "user", msg2.id);

      const thread = chat.message.getThread(msg3.id);
      expect(thread).to.not.be.null;
      expect(thread).to.have.lengthOf(3);
      expect(thread?.map((m) => m.id)).to.deep.equal([
        msg1.id,
        msg2.id,
        msg3.id,
      ]);
    });

    it("should return null for non-existent messages", async () => {
      expect(chat.message.get("nonexistent")).to.be.null;
      expect(chat.message.getThread("nonexistent")).to.be.null;
      expect(chat.message.getChildren("nonexistent")).to.be.empty;
    });

    it("should throw error when adding message with non-existent parent", async () => {
      expect(
        async () =>
          await chat.message.add("Test message", "user", "nonexistent"),
      ).to.throw("Parent message nonexistent not found");
    });
  });

  describe("Persistence", () => {
    it("should save and load chat correctly", async () => {
      const msg1 = await chat.message.add("Test message", "user");
      const msg2 = await chat.message.add("Response", "assistant", msg1.id);

      // Load the same chat
      const loadedChat = await Chat.load(kb, chat.meta.id);

      // Verify messages
      const loadedMsg1 = loadedChat.message.get(msg1.id);
      const loadedMsg2 = loadedChat.message.get(msg2.id);

      expect(loadedMsg1).to.deep.equal(msg1);
      expect(loadedMsg2).to.deep.equal(msg2);

      // Verify relationships
      const loadedChildren = loadedChat.message.getChildren(msg1.id);
      expect(loadedChildren).to.have.lengthOf(1);
      expect(loadedChildren[0]).to.deep.equal(msg2);
    });
  });

  describe("URL Generation", () => {
    it("should generate correct URL formats", async () => {
      const msg = await chat.message.add("Test message", "user");

      expect(chat.chatUrl()).to.match(
        /^chat:\/\/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
      );
      expect(chat.messageRef(msg.id).url).to.equal(
        `${chat.chatUrl()}/message/${msg.id}`,
      );
      expect(chat.rangeRef(null, msg.id).url).to.equal(
        `${chat.chatUrl()}/range/null/${msg.id}`,
      );
    });
  });

  describe("Summary", () => {
    it("should return null for message summary when summarize is disabled", async () => {
      const noSummaryChat = await Chat.create(kb, {
        ...defaultConfig,
        summarize: false,
      });
      const msg = await noSummaryChat.message.add("Test message", "user");

      const summary = chat.summary.get(msg.id);
      expect(summary).to.be.null;
    });

    it("should return null for rolling summary when summarize is disabled", async () => {
      const noSummaryChat = await Chat.create(kb, {
        ...defaultConfig,
        summarize: false,
      });
      const msg = await noSummaryChat.message.add("Test message", "user");

      const summary = noSummaryChat.summary.getRolling(msg.id);
      expect(summary).to.be.null;
    });

    it("should ensure summary creates and returns summary", async () => {
      const msg = await chat.message.add("Test message", "user");

      // This will throw since we haven't implemented summary generation
      expect(async () => await chat.summary.ensure(msg.id)).to.throw(
        "Summary generation not implemented",
      );
    });

    it("should ensure rolling summary creates and returns summary", async () => {
      const msg = await chat.message.add("Test message", "user");

      // This will throw since we haven't implemented summary generation
      expect(async () => await chat.summary.ensureRolling(msg.id)).to.throw(
        "Rolling summary generation not implemented",
      );
    });
  });
});
