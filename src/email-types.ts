export interface Person {
  name: string;
  email: string; // "unknown" if not available
  address: string; // "unknown" if not available; physical address
}

export interface EmailSummary {
  participants: Person[];
  interesting_facts: string[];
  key_points: string[];
  summary: string;
  meta: string; // meta commentary about email
}
