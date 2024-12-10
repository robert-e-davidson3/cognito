// src/git-analyzer.ts
import { execSync } from "child_process";
import { parse } from "yaml";
import { ClaudeClient } from "./claude-client.js";

function parseYamlResponse(yamlString: string): any {
  try {
    // Remove markdown code block formatting if present
    const cleaned = yamlString.replace(/^```ya?ml\n/, "").replace(/\n```$/, "");
    return parse(cleaned);
  } catch (err) {
    console.error("Failed to parse YAML:", yamlString);
    throw err;
  }
}

interface CommitInfo {
  hash: string;
  author: string;
  date: string;
  message: string;
  diff: string;
}

interface DeveloperImpact {
  author: string;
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
    const detailsCommand = `git -C ${repoPath} log -1 --pretty=format:"%H|%an|%ad|%s" ${hash}`;
    const diffCommand = `git -C ${repoPath} show ${hash} --stat`;

    try {
      const details = execSync(detailsCommand, {
        maxBuffer: 1024 * 1024 * 10,
      }).toString();
      const [commitHash, author, date, message] = details.split("|");
      const diff = execSync(diffCommand, {
        maxBuffer: 1024 * 1024 * 10,
      }).toString();

      commits.push({ hash: commitHash, author, date, message, diff });
    } catch (err) {
      console.error(`Error processing commit ${hash}:`, err);
      // Continue with next commit
    }
  }

  return commits;
}

async function evaluateCommit(
  claude: ClaudeClient,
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

Changes:
${commit.diff}

Based on this commit, provide a concise evaluation in YAML format with exactly this structure:

impact_score: [number 0-10]
alignment_score: [number 0-10]
observations:
  - [key observation 1]
  - [key observation 2]

No other fields or format variations are acceptable. 
Do not include any markdown formatting or explanation.
`;

  const response = await claude.cheapQuery(prompt);
  console.log("\nRaw YAML response:", response.content);
  const evaluation = parseYamlResponse(response.content);
  console.log("Parsed evaluation:", evaluation);

  return {
    author: commit.author,
    impactScore: evaluation.impact_score,
    alignmentScore: evaluation.alignment_score,
    comments: evaluation.observations || [],
  };
}

async function aggregateImpact(
  claude: ClaudeClient,
  impacts: DeveloperImpact[],
  projectGoal: string,
  teamContext?: string,
): Promise<string> {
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

  const response = await claude.qualityQuery(summaryPrompt);
  return response.content;
}

function average(numbers: number[]): number {
  return numbers.reduce((a, b) => a + b, 0) / numbers.length;
}

export async function analyzeProductivity(
  repoPath: string,
  projectGoal: string,
  claude: ClaudeClient,
  options?: {
    since?: string;
    until?: string;
    teamContext?: string;
  },
): Promise<string> {
  console.log("Getting git log...");
  const commits = await getGitLog(repoPath, {
    since: options?.since,
    until: options?.until,
  });
  console.log(`Found ${commits.length} commits to analyze`);

  const impacts: DeveloperImpact[] = [];
  for (const commit of commits) {
    console.log(
      `\nAnalyzing commit ${commit.hash.slice(0, 7)} by ${commit.author}...`,
    );
    console.log(`Message: ${commit.message}`);
    const impact = await evaluateCommit(claude, commit, projectGoal);
    console.log(
      `Impact score: ${impact.impactScore}, Alignment: ${impact.alignmentScore}`,
    );
    impacts.push(impact);
  }

  console.log("\nAggregating impacts...");
  return aggregateImpact(claude, impacts, projectGoal, options?.teamContext);
}
