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

function isLongLineFile(content: string): boolean {
  const lines = content.split("\n");
  if (lines.length === 0) return false;

  // Calculate average line length
  const totalChars = content.length;
  const avgLineLength = totalChars / lines.length;

  // Consider it a long-line file if average line length exceeds 500 characters
  return avgLineLength > 500;
}

function extractFileChanges(diff: string): { path: string; content: string }[] {
  const files: { path: string; content: string }[] = [];
  const fileChunks = diff.split("diff --git ").slice(1); // Skip first empty chunk

  for (const chunk of fileChunks) {
    const lines = chunk.split("\n");
    if (lines.length < 2) continue;

    // Extract file path - assumes standard git diff format
    const pathMatch = lines[0].match(/a\/(.+) b\//);
    if (!pathMatch) continue;

    const path = pathMatch[1];
    // Join all lines after the diff header
    const content = lines.slice(4).join("\n"); // Skip diff header lines

    files.push({ path, content });
  }

  return files;
}

function sanitizeDiff(fullDiff: string): string {
  const files = extractFileChanges(fullDiff);
  let sanitizedDiff = "";

  for (const file of files) {
    if (isLongLineFile(file.content)) {
      // Replace content with a note, but keep the diff header
      sanitizedDiff += `diff --git a/${file.path} b/${file.path}\n`;
      sanitizedDiff += "--- a/${file.path}\n";
      sanitizedDiff += "+++ b/${file.path}\n";
      sanitizedDiff +=
        "@@ File excluded from analysis - contains extremely long lines @@\n";
    } else {
      // Keep original diff for this file
      sanitizedDiff += `diff --git a/${file.path} b/${file.path}\n${file.content}\n`;
    }
  }

  return sanitizedDiff;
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

      // Sanitize the diff to handle long-line files
      const sanitizedDiff = sanitizeDiff(fullDiff);

      // Convert git date to timestamp
      const timestamp = new Date(dateStr).getTime();

      commits.push({
        hash: commitHash,
        author,
        date: dateStr,
        timestamp,
        message,
        diff,
        fullDiff: sanitizedDiff,
      });
    } catch (err) {
      console.error(`Error processing commit ${hash}:`, err);
    }
  }

  return commits;
}
