import type { MaxChunkCharacters } from "./types.js";

/**
 * Splits a git diff into chunks of roughly equal size, preserving file boundaries.
 * Each chunk will contain complete file changes rather than partial changes.
 */
export function splitDiffIntoChunks(
  diff: string,
  maxChunkCharacters: MaxChunkCharacters,
): string[] {
  // Split on diff markers to preserve complete file changes
  const fileChanges = diff.split(/(?=diff --git )/);
  const chunks: string[] = [];
  let currentChunk = "";

  for (const change of fileChanges) {
    // If adding this change would exceed max size and we already have content,
    // start a new chunk
    if (
      currentChunk.length + change.length > maxChunkCharacters &&
      currentChunk.length > 0
    ) {
      chunks.push(currentChunk);
      currentChunk = change;
    } else {
      currentChunk += change;
    }
  }

  // Don't forget the last chunk
  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}
