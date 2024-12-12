import type { DeveloperImpact, DeveloperAnalysis } from "./types.js";
import type { LLMClient } from "../llm-client.js";
import { withRateLimit } from "../rate-limiter.js";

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

export function analyzeContributions(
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
