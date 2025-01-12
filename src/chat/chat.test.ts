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
      const resp1 = await chat.sendMessage("First message");
      const user1 = chat.getMessage(resp1.parent_id!);

      expect(user1?.content, "First user message content").to.equal(
        "First message",
      );
      expect(resp1.role, "First response should be assistant").to.equal(
        "assistant",
      );

      const resp2 = await chat.sendMessage("Second message", user1?.id);
      const user2 = chat.getMessage(resp2.parent_id!);

      expect(
        user2?.parent_id,
        "Second user message should link to first response",
      ).to.equal(resp1.id);
      expect(
        resp2.parent_id,
        "Second response links to second user message",
      ).to.equal(user2?.id);
    });

    it("should handle multiple children", async () => {
      const resp1 = await chat.sendMessage("First message");
      const user1 = chat.getMessage(resp1.parent_id!);
      const resp2 = await chat.retry(resp1.id);

      const children = chat.getChildren(user1!.id);
      expect(
        children.length,
        "Original message should have both responses",
      ).to.equal(2);
      expect(children.map((c) => c.id)).to.include.members([
        resp1.id,
        resp2.id,
      ]);
    });

    it("should get complete thread correctly", async () => {
      const resp1 = await chat.sendMessage("First");
      const user1 = chat.getMessage(resp1.parent_id!);
      const resp2 = await chat.sendMessage("Second", user1?.id);

      const thread = chat.getThread(resp2.id);
      const contents = thread.map((m) => m.content);
      expect(contents).to.include.members(["First", "Second"]);
    });

    it("should handle non-existent messages", () => {
      expect(chat.getMessage("nonexistent"), "Message lookup").to.be.undefined;
      expect(chat.getThread("nonexistent"), "Thread lookup").to.be.empty;
      expect(chat.getChildren("nonexistent"), "Children lookup").to.be.empty;
    });
  });

  describe("Retry", () => {
    it("should create new branch on retry", async () => {
      const resp1 = await chat.sendMessage("Test message");
      const resp2 = await chat.retry(resp1.id);

      expect(resp2.parent_id, "Retry links to original user message").to.equal(
        resp1.parent_id,
      );
      expect(resp2.id, "Retry has unique ID").to.not.equal(resp1.id);
    });

    it("should reject retrying user messages", async () => {
      const resp = await chat.sendMessage("Test message");
      try {
        await chat.retry(resp.parent_id!);
        expect.fail("Should throw error");
      } catch (error: any) {
        expect(error.message).to.include("assistant messages");
      }
    });
  });

  describe("Persistence", () => {
    it("should maintain message structure", async () => {
      const resp1 = await chat.sendMessage("First");
      const user1 = chat.getMessage(resp1.parent_id!);
      const resp2 = await chat.sendMessage("Second", user1?.id);
      const user2 = chat.getMessage(resp2.parent_id!);

      await saveChat(chat, tempDir);
      const loaded = await loadChat(join(tempDir, `${chat.id}.yaml`), llm);

      expect(loaded.id).to.equal(chat.id);

      const loadedUser2 = loaded.getMessage(user2!.id);
      expect(loadedUser2?.parent_id).to.equal(resp1.id);

      const loadedResp2 = loaded.getMessage(resp2.id);
      expect(loadedResp2?.parent_id).to.equal(user2?.id);
    });
  });
});
