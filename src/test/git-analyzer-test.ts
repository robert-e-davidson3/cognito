// src/git-analyzer/developer-analyzer.test.ts
import { expect } from "chai";
import { analyzeContributions } from "./developer-analyzer.js";
import type { DeveloperImpact } from "./types.js";

// Test data
const mockImpacts: DeveloperImpact[] = [
  {
    hash: "abc123",
    author: "Robert Davidson",
    date: "2024-03-12",
    timestamp: 1710432000000,
    impactScore: 8,
    alignmentScore: 9,
  },
  {
    hash: "def456",
    author: "robert",
    date: "2024-03-13",
    timestamp: 1710518400000,
    impactScore: 7,
    alignmentScore: 8,
  },
  {
    hash: "ghi789",
    author: "Robert E. Davidson III",
    date: "2024-03-14",
    timestamp: 1710604800000,
    impactScore: 9,
    alignmentScore: 9,
  },
  {
    hash: "jkl012",
    author: "Diana Smith",
    date: "2024-03-15",
    timestamp: 1710691200000,
    impactScore: 8.5,
    alignmentScore: 9,
  },
  {
    hash: "mno345",
    author: "diana.smith",
    date: "2024-03-16",
    timestamp: 1710777600000,
    impactScore: 7.5,
    alignmentScore: 8,
  },
  {
    hash: "pqr678",
    author: "John Doe",
    date: "2024-03-17",
    timestamp: 1710864000000,
    impactScore: 6,
    alignmentScore: 7,
  },
  {
    hash: "stu901",
    author: "Bob Wilson",
    date: "2024-03-18",
    timestamp: 1710950400000,
    impactScore: 7,
    alignmentScore: 8,
  },
  {
    hash: "vwx234",
    author: "Robert Wilson",
    date: "2024-03-19",
    timestamp: 1711036800000,
    impactScore: 8,
    alignmentScore: 8,
  },
];

describe("Developer Identity Combination", () => {
  let analysis: Map<string, any>;

  before(() => {
    analysis = analyzeContributions(mockImpacts);
  });

  it("combines case variations and shortened names", () => {
    const robertEntries = Array.from(analysis.entries()).filter(
      ([author]) =>
        author.toLowerCase().includes("robert") &&
        author.toLowerCase().includes("davidson"),
    );

    expect(robertEntries).to.have.lengthOf(
      1,
      "Should combine Robert Davidson variations into one entry",
    );

    const robertAnalysis = robertEntries[0][1];
    expect(robertAnalysis.totalCommits).to.equal(
      3,
      "Should have combined all Robert Davidson commits",
    );
    expect(robertAnalysis.author).to.equal(
      "Robert E. Davidson III",
      "Should use the most complete name version",
    );
  });

  it("combines names with different separators", () => {
    const dianaEntries = Array.from(analysis.entries()).filter(([author]) =>
      author.toLowerCase().includes("diana"),
    );

    expect(dianaEntries).to.have.lengthOf(
      1,
      "Should combine Diana Smith variations into one entry",
    );

    const dianaAnalysis = dianaEntries[0][1];
    expect(dianaAnalysis.totalCommits).to.equal(
      2,
      "Should have combined all Diana Smith commits",
    );
    expect(dianaAnalysis.author).to.equal(
      "Diana Smith",
      "Should use the cleaner name version",
    );
  });

  it("combines names with different forms (Bob/Robert)", () => {
    const wilsonEntries = Array.from(analysis.entries()).filter(([author]) =>
      author.toLowerCase().includes("wilson"),
    );

    expect(wilsonEntries).to.have.lengthOf(
      1,
      "Should combine Wilson variations into one entry",
    );

    const wilsonAnalysis = wilsonEntries[0][1];
    expect(wilsonAnalysis.totalCommits).to.equal(
      2,
      "Should have combined all Wilson commits",
    );
    expect(wilsonAnalysis.author).to.equal(
      "Robert Wilson",
      "Should use the more formal name version",
    );
  });

  it("keeps distinct names separate", () => {
    const johnEntries = Array.from(analysis.entries()).filter(([author]) =>
      author.toLowerCase().includes("john"),
    );

    expect(johnEntries).to.have.lengthOf(
      1,
      "Should keep John Doe as a separate entry",
    );

    const johnAnalysis = johnEntries[0][1];
    expect(johnAnalysis.totalCommits).to.equal(
      1,
      "Should have only John's commits",
    );
    expect(johnAnalysis.author).to.equal(
      "John Doe",
      "Should preserve the original name",
    );
  });

  it("correctly aggregates metrics for combined identities", () => {
    const robertEntry = Array.from(analysis.entries()).find(
      ([author]) => author === "Robert E. Davidson III",
    );

    expect(robertEntry).to.exist;
    const robertAnalysis = robertEntry![1];

    // Calculate expected values
    const expectedImpact = 8 + 7 + 9; // Sum of all impact scores
    const expectedAlignment = (9 + 8 + 9) / 3; // Average of alignment scores

    expect(robertAnalysis.totalImpact).to.equal(
      expectedImpact,
      "Should correctly sum impact scores",
    );
    expect(robertAnalysis.averageAlignment).to.be.closeTo(
      expectedAlignment,
      0.01,
      "Should correctly average alignment scores",
    );
  });

  it("preserves chronological information", () => {
    const dianaEntry = Array.from(analysis.entries()).find(
      ([author]) => author === "Diana Smith",
    );

    expect(dianaEntry).to.exist;
    const dianaAnalysis = dianaEntry![1];

    expect(dianaAnalysis.timeRange).to.equal(
      "2024-03-15 to 2024-03-16",
      "Should maintain correct time range across combined commits",
    );
  });
});
