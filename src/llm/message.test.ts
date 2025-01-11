import { expect } from "chai";
import { Message, Messages } from "./message.js";

describe("Message", () => {
  it("creates message with specified fields", () => {
    const msg = new Message("hello", "user", 1000);
    expect(msg.content).to.equal("hello");
    expect(msg.role).to.equal("user");
    expect(msg.timestamp).to.equal(1000);
  });

  it("generates unique ids for different messages", () => {
    const msg1 = new Message("hello", "user", 1000);
    const msg2 = new Message("hello", "user", 1001);
    expect(msg1.id).to.not.equal(msg2.id);
  });

  it("generates same id for identical messages", () => {
    const msg1 = new Message("hello", "user", 1000);
    const msg2 = new Message("hello", "user", 1000);
    expect(msg1.id).to.equal(msg2.id);
  });
});

describe("Messages", () => {
  let messages: Messages;
  let root: Message;
  let child1: Message;
  let child2: Message;
  let grandchild: Message;

  beforeEach(() => {
    root = new Message("root", "user", 1000);
    child1 = new Message("child1", "assistant", 1001, root.id);
    child2 = new Message("child2", "user", 1002, root.id);
    grandchild = new Message("grandchild", "assistant", 1003, child1.id);

    messages = new Messages([root, child1, child2, grandchild]);
  });

  it("gets root messages", () => {
    const roots = messages.getChildren();
    expect(roots).to.have.length(1);
    expect(roots[0].content).to.equal("root");
  });

  it("gets children of a message", () => {
    const children = messages.getChildren(root.id);
    expect(children).to.have.length(2);
    expect(children.map((m) => m.content)).to.include.members([
      "child1",
      "child2",
    ]);
  });

  it("gets siblings of a message", () => {
    const siblings = messages.getSiblings(child1.id);
    expect(siblings).to.have.length(1);
    expect(siblings[0].content).to.equal("child2");
  });

  it("gets thread from message to root", () => {
    const thread = messages.getThread(grandchild.id);
    expect(thread).to.have.length(3);
    expect(thread.map((m) => m.content)).to.deep.equal([
      "root",
      "child1",
      "grandchild",
    ]);
  });

  it("removes message and its children", () => {
    messages.remove(child1.id);
    expect(messages.get(child1.id)).to.be.undefined;
    expect(messages.get(grandchild.id)).to.be.undefined;
    expect(messages.get(child2.id)).to.not.be.undefined;
  });
});
