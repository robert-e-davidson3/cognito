import { expect } from "chai";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { Chat, saveChat, loadChat } from "./chat.js";
import { TestLLMClient } from "../test/llm-client.mock.js";
import { LLMClient } from "../llm/index.js";
import { mkdir } from "fs/promises";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("Chat", () => {
  const tempDir = join(__dirname, "temp");
  let llm: LLMClient;
  let chat: Chat;

  beforeEach(async () => {
    llm = new TestLLMClient();
    chat = Chat.create(llm);
    await mkdir(tempDir, { recursive: true });
  });

  describe("Message Management", () => {
    it("should add messages in correct sequence", async () => {
      const assist1 = await chat.sendMessage("First message");
      const user1 = chat.getMessage(assist1.parent_id!);

      expect(user1?.content).to.equal("First message");
      expect(assist1.role).to.equal("assistant");

      const assist2 = await chat.sendMessage("Second message", assist1.id);
      const user2 = chat.getMessage(assist2.parent_id!);

      expect(user2?.parent_id).to.equal(assist1.id);
      expect(assist2.parent_id).to.equal(user2?.id);
    });

    it("should handle multiple children", async () => {
      const assist1 = await chat.sendMessage("First message");
      const user1 = chat.getMessage(assist1.parent_id!);

      const assist2 = await chat.sendMessage("Second Message", assist1.id);
      const user2 = chat.getMessage(assist2.parent_id!);

      const assist3 = await chat.sendMessage("Branch", assist1.id);
      const user3 = chat.getMessage(assist3.parent_id!);

      const children = chat.getChildren(assist1.id);
      console.log(
        "Children of assist1:",
        children.map((c) => c.content),
      );

      expect(children.length, "children.length").to.equal(2);
      expect(
        children.map((c) => c.content),
        "children content",
      ).to.include.members([user2?.content, user3?.content]);

      expect(user2?.parent_id, "user2.parent_id").to.equal(assist1.id);
      expect(user3?.parent_id, "user3.parent_id").to.equal(assist1.id);

      expect(user2?.id, "user2.id").to.not.equal(user3?.id);
      expect(assist2.id, "assist2.id").to.not.equal(assist3.id);
    });

    it("should get complete thread correctly", async () => {
      const assist1 = await chat.sendMessage("First");
      const user1 = chat.getMessage(assist1.parent_id!);
      const assist2 = await chat.sendMessage("Second", assist1.id);
      const user2 = chat.getMessage(assist2.parent_id!);

      const thread = chat.getThread(assist2.id);
      const contents = thread.map((m) => m.content);
      expect(contents).to.deep.equal([
        "First",
        "Test response for: First",
        "Second",
        "Test response for: First, Test response for: First",
      ]);
    });

    it("should handle non-existent messages", () => {
      expect(chat.getMessage("nonexistent")).to.be.undefined;
      expect(chat.getThread("nonexistent")).to.be.empty;
      expect(chat.getChildren("nonexistent")).to.be.empty;
    });
  });

  describe("Retry", () => {
    it.only("should create new branch on retry", async () => {
      const assist1 = await chat.sendMessage("Test message");
      const user1 = chat.getMessage(assist1.parent_id!);

      await sleep(1);
      const assist2 = await chat.retry(assist1.id);

      expect(
        assist2.parent_id,
        "Retry links to original user message",
      ).to.equal(user1?.id);
      expect(assist2.id, "Retry has unique ID").to.not.equal(assist1.id);
    });

    it("should reject retrying user messages", async () => {
      const assist1 = await chat.sendMessage("Test message");
      const user1 = chat.getMessage(assist1.parent_id!);

      try {
        await chat.retry(user1!.id);
        expect.fail("Should throw error");
      } catch (error: any) {
        expect(error.message).to.include("assistant messages");
      }
    });
  });

  describe("Persistence", () => {
    it("should maintain message structure", async () => {
      const assist1 = await chat.sendMessage("First");
      const user1 = chat.getMessage(assist1.parent_id!);
      const assist2 = await chat.sendMessage("Second", assist1.id);
      const user2 = chat.getMessage(assist2.parent_id!);

      await saveChat(chat, tempDir);
      const loaded = await loadChat(join(tempDir, `${chat.id}.yaml`), llm);

      expect(loaded.id).to.equal(chat.id);

      const loadedUser2 = loaded.getMessage(user2!.id);
      expect(loadedUser2?.parent_id).to.equal(assist1.id);

      const loadedAssist2 = loaded.getMessage(assist2.id);
      expect(loadedAssist2?.parent_id).to.equal(user2?.id);
    });
  });
});

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
