import { execSync } from "child_process";
import type { CommitInfo, TimeRange } from "./types.js";

export function formatGitDateRange(range: TimeRange): {
  since: string;
  until: string;
} {
  return {
    since: range.start.toISOString(),
    until: range.end.toISOString(),
  };
}

export async function getGitLog(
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
