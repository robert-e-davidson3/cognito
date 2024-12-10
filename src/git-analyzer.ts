import { execSync } from "child_process";
import { parse } from "yaml";
import { writeFile, readFile, mkdir, readdir } from "fs/promises";
import { join } from "path";
import type { LLMClient } from "./llm-client.js";

interface CommitInfo {
  hash: string;
  author: string;
  date: string;
  message: string;
  diff: string;
  fullDiff: string; // Complete diff with all changes
}

interface DeveloperImpact {
  hash: string;
  author: string;
  date: string;
  impactScore: number;
  alignmentScore: number;
  comments: string[];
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

  // First get commit hashes only
  const hashCommand = `git -C ${repoPath} log --pretty=format:"%H" ${timeArgs}`;
  const hashes = execSync(hashCommand, { maxBuffer: 1024 * 1024 * 10 })
    .toString()
    .split("\n");

  // Then process each commit individually
  const commits: CommitInfo[] = [];
  for (const hash of hashes) {
    // Get commit details
    const detailsCommand = `git -C ${repoPath} log -1 --pretty=format:"%H|%an|%ad|%B" ${hash}`;
    // Get full diff with all changes
    const diffCommand = `git -C ${repoPath} show ${hash}`;
    // Get stats summary
    const statsCommand = `git -C ${repoPath} show ${hash} --stat`;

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
      // Continue with next commit
    }
  }

  return commits;
}

function parseYamlResponse(yamlString: string): any {
  try {
    const cleaned = yamlString.replace(/^```ya?ml\n/, "").replace(/\n```$/, "");
    return parse(cleaned);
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
  const prompt = `
Analyze this git commit in the context of the following project goal:
${projectGoal}

Commit Details:
Author: ${commit.author}
Date: ${commit.date}
Message: ${commit.message}

Changes Overview:
${commit.diff}

Detailed Changes:
${commit.fullDiff}

Based on this commit, provide a concise evaluation in YAML format with exactly this structure.
Do not add any formatting, markers, quotes, or other content.
The response must be pure YAML with no prefixes or suffixes.
No other fields or format variations are acceptable. 
Do not include any markdown formatting or explanation.

When evaluating, impact is how much progress was made towards the goal.
A commit that does nothing or actually harms progress towards the goal has 0 impact.
A commit that fixes a typo or package version or other small change, has 1-2 impact.
However, a small change that fixed a critical bug is still high impact (8+).
Large changes adding many features are high impact as well.

When evaluating, alignment is how much the change sticks to accomplishing the goal.
Most changes are likely to be highly aligned (9-10) but there are exceptions.
For instance, over-engineering is poorly aligned: complexity should be as low as
one can get away with and no lower.
Trying out a new framework is poorly aligned unless the new framework is a large
improvement.

As a reminder, the "observations:" field is ABSOLUTELY NECESSARY.
You CANNOT skip it and immediately go into listing observations because the
"alignment_score" field cannot be a list!

Structure:

impact_score: [number 0-10]
alignment_score: [number 0-10]
observations:
  - [key observation 1]
  - [key observation 2]

`;

  const response = await llm.cheapQuery(prompt);
  console.log("\nRaw YAML response:", response.content);
  const evaluation = parseYamlResponse(response.content);
  console.log("Parsed evaluation:", evaluation);

  return {
    hash: commit.hash,
    author: commit.author,
    date: commit.date,
    impactScore: evaluation.impact_score,
    alignmentScore: evaluation.alignment_score,
    comments: evaluation.observations || [],
  };
}

export async function generateCommitEvaluations(
  repoPath: string,
  projectGoal: string,
  llm: LLMClient,
  evalDir: string,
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

  // Ensure evaluation directory exists
  await mkdir(evalDir, { recursive: true });

  for (const commit of commits) {
    const evalPath = join(evalDir, `${commit.hash}.json`);

    // Skip if evaluation already exists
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

    const impact = await evaluateCommit(llm, commit, projectGoal);
    console.log(
      `Impact score: ${impact.impactScore}, Alignment: ${impact.alignmentScore}`,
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
  // Read all evaluation files
  const files = await readdir(evalDir);
  const impacts: DeveloperImpact[] = [];

  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const content = await readFile(join(evalDir, file), "utf8");
    impacts.push(JSON.parse(content));
  }

  const impactsByDev = new Map<string, DeveloperImpact[]>();
  impacts.forEach((impact) => {
    const devImpacts = impactsByDev.get(impact.author) || [];
    devImpacts.push(impact);
    impactsByDev.set(impact.author, devImpacts);
  });

  const summaryPrompt = `
Analyze the following developer contributions in the context of this project goal:
${projectGoal}

${teamContext ? `Team Context:\n${teamContext}\n` : ""}

Developer Impacts:
${Array.from(impactsByDev.entries())
  .map(
    ([dev, impacts]) => `
${dev}:
- Total Commits: ${impacts.length}
- Average Impact Score: ${average(impacts.map((i) => i.impactScore))}
- Average Goal Alignment: ${average(impacts.map((i) => i.alignmentScore))}
- Time Period: ${impacts[0].date} to ${impacts[impacts.length - 1].date}
- Key Observations:
${impacts
  .flatMap((i) => i.comments)
  .map((c) => `  - ${c}`)
  .join("\n")}
`,
  )
  .join("\n")}

Please provide a thorough analysis of each developer's contributions, focusing on:
1. Overall effectiveness and impact
2. Areas of strength
3. Areas for improvement
4. Recommendations for management
`;

  const response = await llm.qualityQuery(summaryPrompt);
  return response.content;
}

function average(numbers: number[]): number {
  return numbers.reduce((a, b) => a + b, 0) / numbers.length;
}
