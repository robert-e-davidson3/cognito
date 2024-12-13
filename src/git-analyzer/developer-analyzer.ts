import type { DeveloperImpact, DeveloperAnalysis } from "./types.js";
import type { LLMClient } from "../llm-client.js";
import {
  withRetry,
  evaluateRateLimit,
  evaluate500Error,
} from "../rate-limiter.js";

function formatTimeRange(impacts: DeveloperImpact[]): string {
  const validTimestamps = impacts
    .map((i) => i.timestamp)
    .filter((t) => !isNaN(t) && isFinite(t));

  if (validTimestamps.length === 0) {
    return "Date range unavailable";
  }

  const startDate = new Date(Math.min(...validTimestamps));
  const endDate = new Date(Math.max(...validTimestamps));

  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return "Date range unavailable";
  }

  return `${startDate.toISOString().split("T")[0]} to ${endDate.toISOString().split("T")[0]}`;
}

function normalizeAuthorName(name: string): string {
  // Remove punctuation, extra spaces, and convert to lowercase
  return name
    .toLowerCase()
    .replace(/[^\w\s]/g, " ") // Replace punctuation with spaces
    .split(/\s+/) // Split on whitespace
    .filter(Boolean) // Remove empty strings
    .join(" ");
}

function areAuthorsSamePerson(author1: string, author2: string): boolean {
  const name1 = normalizeAuthorName(author1);
  const name2 = normalizeAuthorName(author2);

  // If names are exactly the same after normalization
  if (name1 === name2) return true;

  // Get all parts of each name
  const parts1 = name1.split(" ");
  const parts2 = name2.split(" ");

  // If both names share a common base part (ex: 'diana' in 'diana' and 'diana smith')
  const commonParts = parts1.filter((p) => parts2.includes(p));
  if (commonParts.length > 0) {
    // Names must share at least one significant part (not just common words)
    return commonParts.some((part) => part.length > 2);
  }

  return false;
}

function combineAuthorNames(names: string[]): string {
  // Find the longest name as it likely contains the most information
  return names.reduce((longest, current) =>
    current.length > longest.length ? current : longest,
  );
}

function combineIdentities(impacts: DeveloperImpact[]): DeveloperImpact[] {
  const authorGroups = new Map<string, string[]>();
  const seenAuthors = new Set<string>();

  // First pass: group related authors
  impacts.forEach((impact) => {
    const currentAuthor = impact.author;
    let foundGroup = false;

    // Check if this author belongs to any existing group
    for (const [primaryAuthor, group] of authorGroups.entries()) {
      if (group.some((author) => areAuthorsSamePerson(currentAuthor, author))) {
        group.push(currentAuthor);
        seenAuthors.add(currentAuthor);
        foundGroup = true;
        break;
      }
    }

    // If no matching group found, start a new one
    if (!foundGroup && !seenAuthors.has(currentAuthor)) {
      authorGroups.set(currentAuthor, [currentAuthor]);
      seenAuthors.add(currentAuthor);
    }
  });

  // Create mapping from all author variations to their canonical name
  const authorMap = new Map<string, string>();
  for (const [primaryAuthor, group] of authorGroups.entries()) {
    const canonicalName = combineAuthorNames(group);
    group.forEach((author) => authorMap.set(author, canonicalName));
  }

  // Update impacts with canonical names
  return impacts.map((impact) => ({
    ...impact,
    author: authorMap.get(impact.author) || impact.author,
  }));
}

export function analyzeContributions(
  impacts: DeveloperImpact[],
): Map<string, DeveloperAnalysis> {
  // First combine related identities
  const combinedImpacts = combineIdentities(impacts);

  const analysisByDev = new Map<string, DeveloperAnalysis>();

  combinedImpacts.forEach((impact) => {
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

    const devImpacts = combinedImpacts.filter(
      (i) => i.author === impact.author,
    );
    existing.timeRange = formatTimeRange(devImpacts);

    analysisByDev.set(impact.author, existing);
  });

  return analysisByDev;
}

export async function generateTeamSummary(
  analysisByDev: Map<string, DeveloperAnalysis>,
  projectGoal: string,
  llm: LLMClient,
  teamContext?: string,
): Promise<string> {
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

Please provide a thorough analysis of each developer's contributions, focusing on:
1. Overall effectiveness and impact
2. Areas of strength
3. Areas for improvement
4. Recommendations for management
`;

  const response = await withRetry(
    () => llm.qualityQuery(summaryPrompt),
    (err: unknown) => evaluateRateLimit(err) || evaluate500Error(err),
  );
  return response.content;
}
