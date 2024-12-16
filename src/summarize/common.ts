import { parse } from "yaml";

export function parseYAMLResponse<T>(response: string, context: string): T {
  try {
    return parse(response);
  } catch (err) {
    console.error(
      `Failed to parse YAML response for ${context}. Response was:\n${response}`,
    );
    throw new Error(`Failed to parse YAML from LLM for ${context}: ${err}`);
  }
}
