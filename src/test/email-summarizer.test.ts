import { expect } from "chai";
import { config as dotenv } from "dotenv";
import { ClaudeClient, OllamaClient, type LLMClient } from "../llm-client.js";
import { summarizeEmail } from "../summarize/email.js";

// Load environment variables
dotenv();

async function testEmailSummarization(useLLM: "claude" | "ollama") {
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

  console.log(
    `\n=== Starting Email Summarization Test (using ${useLLM.toUpperCase()}) ===\n`,
  );

  // Test cases with different email structures and content
  const testEmails = [
    {
      name: "Basic Email",
      content: `
From: Alice <alice@example.com>
To: Bob <bob@example.com>
Subject: Project Update

Hi Bob,

The Q3 numbers look good. We're up 15% from last quarter.
Key highlights:
- Revenue: $2.5M
- New customers: 150
- Customer satisfaction: 92%

Let's discuss in our next meeting.

Best,
Alice
      `,
    },
    {
      name: "Multi-participant Thread",
      content: `
From: John Smith <john@example.com>
To: Team <team@example.com>
Cc: Alice <alice@example.com>, Bob <bob@example.com>
Subject: Re: Design Review Meeting

Thanks everyone for attending today's design review.

Action items:
1. Alice - Update the wireframes by Friday
2. Bob - Review security implications
3. Carol - Coordinate with the backend team

Next meeting scheduled for Tuesday at 2 PM.

/John Smith
Senior Design Lead
      `,
    },
    {
      name: "Complex Email with Addresses",
      content: `
From: "Support Team" <support@company.com>
To: "Jane Doe" <jane.doe@client.com>
Subject: Office Location Update
Reply-To: facilities@company.com

Dear Jane,

Our office is moving to a new location:

Company Name, Inc.
123 Business Street
Suite 456
Cityville, ST 12345

The move will be completed by March 15th. Please update your records.

Please direct any questions to our facilities team.

Regards,
Support Team
Company Name, Inc.
      `,
    },
  ];

  for (const testCase of testEmails) {
    console.log(`\nTesting: ${testCase.name}`);

    try {
      const [summary, inputTokens, outputTokens] = await summarizeEmail(
        llm,
        testCase.content,
      );

      console.log("\nSummary:", JSON.stringify(summary, null, 2));
      console.log("Token usage:");
      console.log(`- Input tokens: ${inputTokens}`);
      console.log(`- Output tokens: ${outputTokens}`);
      console.log(`- Total tokens: ${inputTokens + outputTokens}`);

      // Verify required fields exist and have correct types
      expect(summary).to.have.property("type", "email");
      expect(summary).to.have.property("participants").that.is.an("array");
      expect(summary).to.have.property("summary").that.is.a("string");

      // Verify participant structure
      summary.participants.forEach((participant) => {
        expect(participant).to.have.property("name").that.is.a("string");
        // email and address are optional
        if (participant.email) expect(participant.email).to.be.a("string");
        if (participant.address) expect(participant.address).to.be.a("string");
      });

      // If present, verify optional arrays
      if (summary.interesting_facts) {
        expect(summary.interesting_facts).to.be.an("array");
        summary.interesting_facts.forEach((fact) =>
          expect(fact).to.be.a("string"),
        );
      }

      if (summary.key_points) {
        expect(summary.key_points).to.be.an("array");
        summary.key_points.forEach((point) => expect(point).to.be.a("string"));
      }

      // Verify case-specific content
      switch (testCase.name) {
        case "Basic Email":
          expect(summary.participants).to.have.lengthOf(2); // Alice and Bob
          expect(
            summary.participants.some((p) => p.email === "alice@example.com"),
          ).to.be.true;
          expect(
            summary.participants.some((p) => p.email === "bob@example.com"),
          ).to.be.true;
          break;

        case "Multi-participant Thread":
          expect(summary.participants.length).to.be.at.least(4); // John, Team, Alice, Bob
          expect(summary.key_points).to.exist;
          break;

        case "Complex Email with Addresses":
          expect(summary.participants.some((p) => p.address)).to.be.true;
          break;
      }
    } catch (error) {
      console.error(`Error processing ${testCase.name}:`, error);
      throw error;
    }
  }
}

// Run the test
console.log("Starting email summarization test...");

// Default to Ollama if no preference specified
const preferredLLM =
  (process.argv[2] as "claude" | "ollama" | undefined) || "ollama";
testEmailSummarization(preferredLLM).catch(console.error);
