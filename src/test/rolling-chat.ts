import { config } from "dotenv";
import { Chat } from "../chat/types.js";
import { ChatLLM } from "../chat/llm.js";
import { ClaudeClient, OllamaClient, type LLMClient } from "../llm-client.js";

// Load environment variables
config();

async function testChat(useLLM: "claude" | "ollama") {
  let llm: LLMClient;

  if (useLLM === "claude") {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error(
        "ANTHROPIC_API_KEY environment variable is required for Claude",
      );
    }
    llm = new ClaudeClient({
      apiKey: process.env.ANTHROPIC_API_KEY,
      cheapModel: "claude-3-haiku-20240307",
      qualityModel: "claude-3-sonnet-20240229",
    });
  } else {
    llm = new OllamaClient("llama3.2", "llama3.2");
  }

  const chatLLM = new ChatLLM(llm);

  console.log(`=== Starting Chat Test (using ${useLLM}) ===\n`);

  // Create a new chat
  const chat = Chat.create("test-chat-1");
  console.log("Created new chat:", chat.id);

  // Simulate a conversation
  const messages = [
    {
      sender: "alice",
      content: "Hi! I need help with the quarterly sales report.",
    },
    { sender: "alice", content: "Which quarter are we looking at?" },
    { sender: "alice", content: "Q4 2023. Revenue was up 12% to $2.3M." },
    { sender: "bob", content: "Great news! How about customer satisfaction?" },
    { sender: "alice", content: "CSAT improved from 87% to 92%." },
  ];

  // Process each message
  for (const msg of messages) {
    console.log(`\nProcessing message from ${msg.sender}: ${msg.content}`);
    await chatLLM.handleMessage(chat, msg.content, msg.sender);

    // Show current state
    console.log("\nCurrent Summary:");
    const currentSummary = chat.summary.getCurrent();
    if (currentSummary) {
      console.log(currentSummary.content);
    }

    console.log("\nActive Messages:");
    const activeMessages = chat.message.getActive();
    activeMessages.forEach((msg) => {
      console.log(`${msg.sender}: ${msg.content}`);
    });
  }
}

// Run test
console.log("Starting chat test...");

// Default to Ollama if no preference specified
const preferredLLM = process.argv[2] as "claude" | "ollama" | undefined;

if (preferredLLM) {
  testChat(preferredLLM).catch(console.error);
} else {
  testChat("ollama").catch(console.error);
}
