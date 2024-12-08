import { ClaudeClient, ClaudeConfig } from "../claude-client.js";
import { config } from "dotenv";

config();

const CLAUDE_CONFIG: ClaudeConfig = {
  apiKey: process.env.ANTHROPIC_API_KEY || "",
  cheapModel: "claude-3-haiku-20240307",
  qualityModel: "claude-3-sonnet-20240229",
};

const testEmail = `
From: John Smith <john.smith@enron.com>
To: Sarah Johnson <sarah.j@enron.com>
CC: Mike Peters <mike.p@enron.com>, operations@enron.com
Subject: Re: Q3 Trading Strategy Review Meeting

Sarah,

Thanks for organizing tomorrow's strategy review. I've reviewed the preliminary numbers from Bob Wilson (bob.wilson@consulting.com) and they look concerning, especially in the natural gas division.

Could you please:
1. Forward the latest P&L statement to the team
2. Schedule a pre-meeting with Lisa Chen from Risk Management
3. Ask David (david.miller@enron.com) to prepare the volatility reports

Also, I ran into Tom at lunch - he mentioned some interesting developments in the Asian markets that might affect our Q4 planning.

Let's make sure we address the $3M discrepancy in the offshore accounts before presenting to the board.

Best regards,
John

P.S. Don't forget we moved the office party to Friday - Mary from HR asked me to remind everyone.
`;

async function runTest() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY not found in environment");
  }

  const claude = new ClaudeClient({
    ...CLAUDE_CONFIG,
    apiKey: process.env.ANTHROPIC_API_KEY,
  });

  try {
    const summary = await claude.cheapQuery(testEmail);
    console.log("Summary Output:\n", summary);
    console.log("Model Used:", claude.cheapModel);
  } catch (error) {
    console.error("Error:", error);
  }
}

runTest().catch(console.error);
