import { execSync } from "child_process";
import { parse } from "yaml";
import { writeFile, readFile, mkdir, readdir } from "fs/promises";
import { join } from "path";
import type { LLMClient } from "./llm-client.js";
import { withRateLimit } from "./rate-limiter.js";

type MaxChunkCharacters = number;

interface CommitInfo {
  hash: string;
  author: string;
  date: string;
  timestamp: number; // Unix timestamp in milliseconds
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
  timestamp: number; // Unix timestamp in milliseconds
  impactScore: number;
  alignmentScore: number;
  fromChunks?: {
    count: number;
    scores: Array<{ impact: number; alignment: number }>;
  };
}

interface TimeRange {
  start: Date;
  end: Date;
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

function formatGitDateRange(range: TimeRange): {
  since: string;
  until: string;
} {
  return {
    since: range.start.toISOString(),
    until: range.end.toISOString(),
  };
}

async function getGitLog(
  repoPath: string,
  timeRange?: TimeRange,
): Promise<CommitInfo[]> {
  const timeArgs = timeRange
    ? [
        `--since="${formatGitDateRange(timeRange).since}"`,
        `--until="${formatGitDateRange(timeRange).until}"`,
      ].join(" ")
    : "";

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
      const [commitHash, author, dateStr, message] = details.split("|");
      const fullDiff = execSync(diffCommand, {
        maxBuffer: 1024 * 1024 * 10,
      }).toString();
      const diff = execSync(statsCommand, {
        maxBuffer: 1024 * 1024 * 10,
      }).toString();

      // Convert git date to timestamp
      const timestamp = new Date(dateStr).getTime();

      commits.push({
        hash: commitHash,
        author,
        date: dateStr,
        timestamp,
        message,
        diff,
        fullDiff,
      });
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

  return {
    hash: commit.hash,
    author: commit.author,
    date: commit.date,
    timestamp: commit.timestamp,
    impactScore: impact_score,
    alignmentScore: alignment_score,
  };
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
    timestamp: commit.timestamp,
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
  timeRange?: TimeRange,
): Promise<void> {
  console.log("Getting git log...");
  const commits = await getGitLog(repoPath, timeRange);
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

function formatTimeRange(impacts: DeveloperImpact[]): string {
  // Filter out invalid timestamps
  const validTimestamps = impacts
    .map((i) => i.timestamp)
    .filter((t) => !isNaN(t) && isFinite(t));

  if (validTimestamps.length === 0) {
    return "Date range unavailable";
  }

  const startDate = new Date(Math.min(...validTimestamps));
  const endDate = new Date(Math.max(...validTimestamps));

  // Validate dates before converting to ISO
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return "Date range unavailable";
  }

  return `${startDate.toISOString().split("T")[0]} to ${endDate.toISOString().split("T")[0]}`;
}

interface DeveloperAnalysis {
  author: string;
  totalCommits: number;
  totalImpact: number;
  averageAlignment: number;
  timeRange: string;
  hasChunkedCommits: boolean;
}

function analyzeContributions(
  impacts: DeveloperImpact[],
): Map<string, DeveloperAnalysis> {
  const analysisByDev = new Map<string, DeveloperAnalysis>();

  impacts.forEach((impact) => {
    const existing = analysisByDev.get(impact.author) || {
      author: impact.author,
      totalCommits: 0,
      totalImpact: 0,
      averageAlignment: 0,
      timeRange: "",
      hasChunkedCommits: false,
    };

    existing.totalCommits++;
    existing.totalImpact += impact.impactScore;
    existing.averageAlignment =
      (existing.averageAlignment * (existing.totalCommits - 1) +
        impact.alignmentScore) /
      existing.totalCommits;
    existing.hasChunkedCommits =
      existing.hasChunkedCommits || !!impact.fromChunks;

    const devImpacts = impacts.filter((i) => i.author === impact.author);
    existing.timeRange = formatTimeRange(devImpacts);

    analysisByDev.set(impact.author, existing);
  });

  return analysisByDev;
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

  const analysisByDev = analyzeContributions(impacts);
  const totalProjectImpact = Array.from(analysisByDev.values()).reduce(
    (sum, dev) => sum + dev.totalImpact,
    0,
  );

  const summaryPrompt = `
Analyze the following developer contributions in the context of this project goal:
${projectGoal}

${teamContext ? `Team Context:\n${teamContext}\n` : ""}

Total Project Impact: ${totalProjectImpact.toFixed(2)}

Developer Contributions:
${Array.from(analysisByDev.values())
  .map(
    (dev) => `
${dev.author}:
- Total Commits: ${dev.totalCommits}
- Total Impact Score: ${dev.totalImpact.toFixed(2)}
- Average Goal Alignment: ${dev.averageAlignment.toFixed(2)}
- Time Period: ${dev.timeRange}
${dev.hasChunkedCommits ? `- Note: Some commits were evaluated in chunks due to size` : ""}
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
