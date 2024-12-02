export interface Person {
  name: string;
  email?: string;
  address?: string; // physical address
}

export interface EmailSummary {
  participants: Person[];
  interesting_facts: string[];
  key_points: string[];
  summary: string;
  meta?: string; // meta commentary about email
}
