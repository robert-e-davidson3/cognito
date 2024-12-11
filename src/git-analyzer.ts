import { execSync } from "child_process";
import { parse } from "yaml";
import { writeFile, readFile, mkdir, readdir } from "fs/promises";
import { join } from "path";
import type { LLMClient } from "./llm-client.js";
import { withRateLimit } from "./rate-limiter.js";

// Number of characters to allow in each chunk when splitting diffs
type MaxChunkCharacters = number;

interface CommitInfo {
  hash: string;
  author: string;
  date: string;
  message: string;
  diff: string;
  fullDiff: string;
  chunk?: {
    index: number;
    total: number;
  };
}

interface DeveloperImpact {
  hash: string;
  author: string;
  date: string;
  impactScore: number;
  alignmentScore: number;
  fromChunks?: {
    count: number;
    scores: Array<{ impact: number; alignment: number }>;
  };
}

// Function to split diff into chunks of roughly equal size
function splitDiffIntoChunks(
  diff: string,
  maxChunkCharacters: MaxChunkCharacters,
): string[] {
  const fileChanges = diff.split(/(?=diff --git )/);
  const chunks: string[] = [];
  let currentChunk = "";

  for (const change of fileChanges) {
    if (
      currentChunk.length + change.length > maxChunkCharacters &&
      currentChunk.length > 0
    ) {
      chunks.push(currentChunk);
      currentChunk = change;
    } else {
      currentChunk += change;
    }
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

async function getGitLog(
  repoPath: string,
  options: { since?: string; until?: string },
): Promise<CommitInfo[]> {
  const { since, until } = options;
  const timeArgs = [
    since ? `--since="${since}"` : "",
    until ? `--until="${until}"` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const pathSpec = '-- . ":!package-lock.json" ":!yarn.lock"';
  const hashCommand = `git -C ${repoPath} log --pretty=format:"%H" ${timeArgs}`;
  const hashes = execSync(hashCommand, { maxBuffer: 1024 * 1024 * 10 })
    .toString()
    .split("\n");

  const commits: CommitInfo[] = [];
  for (const hash of hashes) {
    const detailsCommand = `git -C ${repoPath} log -1 --pretty=format:"%H|%an|%ad|%B" ${hash}`;
    const diffCommand = `git -C ${repoPath} show ${hash} ${pathSpec}`;
    const statsCommand = `git -C ${repoPath} show ${hash} --stat ${pathSpec}`;

    try {
      const details = execSync(detailsCommand, {
        maxBuffer: 1024 * 1024 * 10,
      }).toString();
      const [commitHash, author, date, message] = details.split("|");
      const fullDiff = execSync(diffCommand, {
        maxBuffer: 1024 * 1024 * 10,
      }).toString();
      const diff = execSync(statsCommand, {
        maxBuffer: 1024 * 1024 * 10,
      }).toString();

      commits.push({ hash: commitHash, author, date, message, diff, fullDiff });
    } catch (err) {
      console.error(`Error processing commit ${hash}:`, err);
    }
  }

  return commits;
}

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

async function evaluateCommit(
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

  const response = await withRateLimit(() => llm.cheapQuery(prompt));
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

  const result: DeveloperImpact = {
    hash: commit.hash,
    author: commit.author,
    date: commit.date,
    impactScore: impact_score,
    alignmentScore: alignment_score,
  };

  if (commit.chunk) {
    result.fromChunks = {
      count: commit.chunk.total,
      scores: [{ impact: impact_score, alignment: alignment_score }],
    };
  }

  return result;
}

async function evaluateChunkedCommit(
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
    impactScore: weightedImpact,
    alignmentScore: weightedAlignment,
    fromChunks: {
      count: chunks.length,
      scores,
    },
  };
}

export async function generateCommitEvaluations(
  repoPath: string,
  projectGoal: string,
  llm: LLMClient,
  evalDir: string,
  maxChunkCharacters: MaxChunkCharacters,
  options?: {
    since?: string;
    until?: string;
  },
): Promise<void> {
  console.log("Getting git log...");
  const commits = await getGitLog(repoPath, {
    since: options?.since,
    until: options?.until,
  });
  console.log(`Found ${commits.length} commits to analyze`);

  await mkdir(evalDir, { recursive: true });

  for (const commit of commits) {
    const evalPath = join(evalDir, `${commit.hash}.json`);

    try {
      await readFile(evalPath);
      console.log(
        `\nSkipping existing evaluation for ${commit.hash.slice(0, 7)}`,
      );
      continue;
    } catch (err) {
      // File doesn't exist, continue with evaluation
    }

    console.log(
      `\nAnalyzing commit ${commit.hash.slice(0, 7)} by ${commit.author}...`,
    );
    console.log(`Message: ${commit.message.split("\n")[0]}`);

    let impact: DeveloperImpact;
    if (commit.fullDiff.length > maxChunkCharacters) {
      impact = await evaluateChunkedCommit(
        llm,
        commit,
        projectGoal,
        maxChunkCharacters,
      );
      console.log(`Evaluated in ${impact.fromChunks!.count} chunks`);
    } else {
      impact = await evaluateCommit(llm, commit, projectGoal);
    }

    console.log(
      `Impact score: ${impact.impactScore.toFixed(2)}, Alignment: ${impact.alignmentScore.toFixed(2)}`,
    );

    await writeFile(evalPath, JSON.stringify(impact, null, 2));
  }
}

export async function aggregateEvaluations(
  evalDir: string,
  projectGoal: string,
  llm: LLMClient,
  teamContext?: string,
): Promise<string> {
  const files = await readdir(evalDir);
  const impacts: DeveloperImpact[] = [];

  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const content = await readFile(join(evalDir, file), "utf8");
    impacts.push(JSON.parse(content));
  }

  const impactsByDev = new Map<string, DeveloperImpact[]>();
  let totalImpact: number = 0;
  impacts.forEach((impact) => {
    const devImpacts = impactsByDev.get(impact.author) || [];
    devImpacts.push(impact);
    impactsByDev.set(impact.author, devImpacts);
    totalImpact += impact.impactScore;
  });

  const summaryPrompt = `
Analyze the following developer contributions in the context of this project goal:
${projectGoal}

${teamContext ? `Team Context:\n${teamContext}\n` : ""}

Total impact: ${totalImpact.toFixed(2)}

Developer Impacts:
${Array.from(impactsByDev.entries())
  .map(
    ([dev, impacts]) => `
${dev}:
- Total Commits: ${impacts.length}
- Total Impact Score: ${sum(impacts.map((i) => i.impactScore)).toFixed(2)}
- Average Goal Alignment: ${average(impacts.map((i) => i.alignmentScore)).toFixed(2)}
- Time Period: ${impacts[0].date} to ${impacts[impacts.length - 1].date}
${impacts.some((i) => i.fromChunks) ? `- Note: Some commits were evaluated in chunks due to size` : ""}
`,
  )
  .join("\n")}

If two people seem to be the same person, combine them into one entry.
Assume that when only a first name is known, it is the same person as the full name.
ex: John Smith and John are the same person.

Please provide a thorough analysis of each developer's contributions, focusing on:
1. Overall effectiveness and impact
2. Areas of strength
3. Areas for improvement
4. Recommendations for management
`;

  const response = await withRateLimit(() => llm.qualityQuery(summaryPrompt));
  return response.content;
}

function average(numbers: number[]): number {
  return numbers.reduce((a, b) => a + b, 0) / numbers.length;
}

function sum(numbers: number[]): number {
  return numbers.reduce((a, b) => a + b, 0);
}
