import { parse } from "yaml";
import type { LLMClient } from "../llm-client.js";
import type {
  CommitInfo,
  DeveloperImpact,
  MaxChunkCharacters,
} from "./types.js";
import { splitDiffIntoChunks } from "./commit-splitter.js";
import {
  evaluate500Error,
  evaluateRateLimit,
  withRetry,
} from "../rate-limiter.js";

function parseYamlResponse(yamlString: string): any {
  try {
    return parse(
      yamlString
        .trim()
        .replace(/^```ya?ml\n/, "")
        .replace(/\n```$/, "")
        .replace(/^```\n/, ""),
    );
  } catch (err) {
    console.error("Failed to parse YAML:", yamlString);
    throw err;
  }
}

export async function evaluateCommit(
  llm: LLMClient,
  commit: CommitInfo,
  projectGoal: string,
): Promise<DeveloperImpact> {
  const chunkContext = commit.chunk
    ? `\nNote: This is chunk ${commit.chunk.index} of ${commit.chunk.total} for this commit.`
    : "";

  const prompt = `
Based on this commit, evaluate it against the project goal on two dimensions: impact and alignment.
The purpose of this evaluation is to avoid dumb metrics like "lines changed".${chunkContext}

----------------------------------------

Commit:
${commit.fullDiff}

----------------------------------------

Project Goal:
${projectGoal}

----------------------------------------

When evaluating impact, consider how much progress was made towards the goal.
Large feature additions are high impact (9-10).
Fixed typos are low impact (1).
Updating packages and such is low impact (1-2).
Fixing bugs depends on the severity of the bug but usually isn't above a 7.
Use your best judgment.

When evaluating alignment, consider how much the change deviates from the goal.
Most changes are likely to be highly aligned (9-10).
Examples of misalignment are over-engineering and playing with new tools.
Use your best judgment.

EXTREMELY IMPORTANT:
Your response must be YAML formatted with two fields: impact_score and alignment_score.
Do not add any other fields or content.
Do not include any markdown formatting or explanation.
Absolutely nothing else should be in the response.
Do NOT provide explanation. Do NOT add markdown.

YAML Structure:

impact_score: [number 1-10]
alignment_score: [number 1-10]
`;

  const response = await withRetry(
    () => llm.cheapQuery(prompt),
    (err: unknown) => evaluateRateLimit(err) || evaluate500Error(err),
  );
  console.log("\nRaw YAML response:\n", response.content);
  const evaluation = parseYamlResponse(response.content);
  console.log("Parsed evaluation:", evaluation);

  let impact_score: number = NaN;
  let alignment_score: number = NaN;
  if (Array.isArray(evaluation)) {
    for (const e of evaluation) {
      if (e.impact_score) impact_score = e.impact_score;
      if (e.alignment_score) alignment_score = e.alignment_score;
    }
  } else {
    impact_score = evaluation.impact_score;
    alignment_score = evaluation.alignment_score;
  }
  if (isNaN(impact_score) || isNaN(alignment_score)) {
    throw new Error("Invalid evaluation response");
  }

  return {
    hash: commit.hash,
    author: commit.author,
    date: commit.date,
    timestamp: commit.timestamp,
    impactScore: impact_score,
    alignmentScore: alignment_score,
  };
}

export async function evaluateChunkedCommit(
  llm: LLMClient,
  commit: CommitInfo,
  projectGoal: string,
  maxChunkCharacters: MaxChunkCharacters,
): Promise<DeveloperImpact> {
  const chunks = splitDiffIntoChunks(commit.fullDiff, maxChunkCharacters);
  console.log(`Breaking large commit into ${chunks.length} chunks...`);

  const chunkResults: DeveloperImpact[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunkedCommit: CommitInfo = {
      ...commit,
      fullDiff: chunks[i],
      chunk: {
        index: i + 1,
        total: chunks.length,
      },
    };

    const result = await evaluateCommit(llm, chunkedCommit, projectGoal);
    chunkResults.push(result);
  }

  const scores = chunkResults.map((r) => ({
    impact: r.impactScore,
    alignment: r.alignmentScore,
  }));

  // Calculate weighted average based on chunk sizes
  const totalWeight = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const weightedImpact = chunks.reduce(
    (sum, chunk, i) =>
      sum + (chunk.length / totalWeight) * chunkResults[i].impactScore,
    0,
  );
  const weightedAlignment = chunks.reduce(
    (sum, chunk, i) =>
      sum + (chunk.length / totalWeight) * chunkResults[i].alignmentScore,
    0,
  );

  return {
    hash: commit.hash,
    author: commit.author,
    date: commit.date,
    timestamp: commit.timestamp,
    impactScore: weightedImpact,
    alignmentScore: weightedAlignment,
    fromChunks: {
      count: chunks.length,
      scores,
    },
  };
}
