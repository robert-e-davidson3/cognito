// Base interface for all summary types
export interface BaseSummaryContent {
  summary: string;
  meta?: string;
}

// Deserialize from JSON
export function parseJsonResponse<T>(response: string, context: string): T {
  try {
    return JSON.parse(response);
  } catch (err) {
    console.error(
      `Failed to parse JSON response for ${context}. Response was:\n${response}`,
    );
    throw new Error(`Failed to parse JSON from LLM for ${context}: ${err}`);
  }
}

// Serialize to pretty JSON.
export function jsonify<T>(obj: T): string {
  return JSON.stringify(obj, null, 2);
}
