import { ClaudeClient } from "../claude-client";
import dotenv from "dotenv";

dotenv.config();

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

  const client = new ClaudeClient(process.env.ANTHROPIC_API_KEY);

  try {
    const summary = await client.summarizeEmail(testEmail);
    console.log("Summary Output:\n", summary);
  } catch (error) {
    console.error("Error:", error);
  }
}

runTest();
