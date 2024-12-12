import { mkdir, writeFile, readFile, readdir } from "fs/promises";
import { join } from "path";
import type { LLMClient } from "../llm-client.js";
import type {
  MaxChunkCharacters,
  TimeRange,
  DeveloperImpact,
} from "./types.js";
import { getGitLog } from "./git-log.js";
import { evaluateCommit, evaluateChunkedCommit } from "./commit-evaluator.js";
import {
  analyzeContributions,
  generateTeamSummary,
} from "./developer-analyzer.js";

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
  return generateTeamSummary(analysisByDev, projectGoal, llm, teamContext);
}

// Re-export types that consumers might need
export type {
  CommitInfo,
  DeveloperImpact,
  DeveloperAnalysis,
  TimeRange,
  MaxChunkCharacters,
} from "./types.js";
