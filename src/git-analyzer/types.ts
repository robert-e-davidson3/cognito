export interface CommitInfo {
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

export interface DeveloperImpact {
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

export interface TimeRange {
  start: Date;
  end: Date;
}

export type MaxChunkCharacters = number;

export interface DeveloperAnalysis {
  author: string;
  totalCommits: number;
  totalImpact: number;
  averageAlignment: number;
  timeRange: string;
  hasChunkedCommits: boolean;
}
