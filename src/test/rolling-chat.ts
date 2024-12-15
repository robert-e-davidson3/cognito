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

  // Simulate a conversation focused on project planning
  const messages = [
    "I need to plan out the new dashboard feature. Can you help me break down the requirements?",
    "The main things we need are: user authentication, real-time data updates, and customizable widgets.",
    "For authentication, we should support both OAuth and email/password.",
    "The real-time updates should use WebSocket connections.",
    "Let's talk about the widget system. Each widget needs to be independently configurable.",
    "The widgets should support drag-and-drop positioning.",
    "Going back to the authentication - we should also support SSO for enterprise customers.",
  ];

  // Process each message using rolling context
  for (const msg of messages) {
    console.log(`\nProcessing message from alice: ${msg}`);
    await chatLLM.handleMessage(chat, msg, "alice");

    // Show current state
    console.log("\nCurrent Summary:");
    const currentSummary = chat.summary.getCurrent();
    if (currentSummary) {
      console.log(currentSummary.content);
    }

    console.log("\nActive Messages (last 3):");
    const activeMessages = chat.message.getActive(3);
    activeMessages.forEach((msg) => {
      console.log(`${msg.sender}: ${msg.content}`);
    });
  }

  // Now demonstrate the difference with full context
  console.log("\n=== Testing Full Context vs Rolling Context ===\n");

  const newMessage =
    "Can you summarize all the authentication requirements we discussed?";

  console.log("Processing with full context...");
  const fullContextMessages = chat.message.getAll();
  console.log(`\nAll messages available (${fullContextMessages.length}):`);
  fullContextMessages.forEach((msg) => {
    console.log(`${msg.sender}: ${msg.content}`);
  });

  // Process the same message with full context
  const fullContextResponse = await chatLLM.handleMessage(
    chat,
    newMessage,
    "alice",
  );
  console.log("\nFull Context Response:");
  console.log(fullContextResponse.content);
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
