import type { MaxChunkCharacters } from "./types.js";

/**
 * Splits a git diff into chunks of roughly equal size, preserving git diff format.
 * Handles cases where individual files, hunks, or even single lines exceed the maximum size.
 */
export function splitDiffIntoChunks(
  diff: string,
  maxChunkCharacters: MaxChunkCharacters,
): string[] {
  // Split on diff markers to preserve complete file changes
  const fileChanges = diff.split(/(?=diff --git )/);
  const chunks: string[] = [];
  let currentChunk = "";

  // Helper function to split a long line while preserving the prefix (+ or -)
  function splitLongLine(line: string, maxLength: number): string[] {
    const prefix = line[0] === "+" || line[0] === "-" ? line[0] : " ";
    const content = prefix === " " ? line : line.slice(1);
    const parts: string[] = [];

    for (let i = 0; i < content.length; i += maxLength) {
      const part = content.slice(i, i + maxLength);
      parts.push(i === 0 ? prefix + part : prefix + part);
    }

    return parts;
  }

  for (const change of fileChanges) {
    // Skip empty changes
    if (!change.trim()) continue;

    // If this single change is larger than max size, we need to split it
    if (change.length > maxChunkCharacters) {
      // Push any accumulated content as its own chunk
      if (currentChunk.length > 0) {
        chunks.push(currentChunk);
        currentChunk = "";
      }

      // Get the file header (everything before the first @@ marker)
      const headerMatch = change.match(/(diff --git.*?(?=@@))/s);
      const fileHeader = headerMatch ? headerMatch[1] : "";
      const hunks = change.slice(fileHeader.length).split(/(?=@@ )/);

      // Process each hunk
      for (const hunk of hunks) {
        if (!hunk.trim()) continue;

        // Split the hunk into lines
        const lines = hunk.split("\n");
        let currentHunkChunk = fileHeader;
        let currentHunkHeader = lines[0].startsWith("@@ ")
          ? lines[0]
          : "@@ Split hunk @@";

        for (
          let i = lines[0].startsWith("@@ ") ? 1 : 0;
          i < lines.length;
          i++
        ) {
          const line = lines[i];

          // If this single line is too long, split it
          if (
            line.length >
            maxChunkCharacters -
              fileHeader.length -
              currentHunkHeader.length -
              2
          ) {
            // If we have accumulated content, push it first
            if (currentHunkChunk !== fileHeader) {
              chunks.push(currentHunkChunk + "\n" + currentHunkHeader);
            }

            // Split the long line into smaller pieces
            const lineParts = splitLongLine(
              line,
              maxChunkCharacters -
                fileHeader.length -
                currentHunkHeader.length -
                2,
            );

            // Create new chunks for each part of the line
            lineParts.forEach((part, index) => {
              const chunk =
                fileHeader +
                "\n" +
                "@@ Split line part " +
                (index + 1) +
                " @@\n" +
                part;
              chunks.push(chunk);
            });

            currentHunkChunk = fileHeader;
            currentHunkHeader = "@@ Continuing after split line @@";
          }
          // If adding this line would exceed the limit, start a new chunk
          else if (
            currentHunkChunk.length +
              currentHunkHeader.length +
              line.length +
              2 >
            maxChunkCharacters
          ) {
            chunks.push(currentHunkChunk + "\n" + currentHunkHeader);
            currentHunkChunk = fileHeader;
            currentHunkHeader = "@@ Continued hunk @@\n" + line;
          }
          // Otherwise, add the line to the current chunk
          else {
            if (currentHunkChunk === fileHeader) {
              currentHunkChunk += "\n" + currentHunkHeader + "\n" + line;
            } else {
              currentHunkChunk += "\n" + line;
            }
          }
        }

        // Push the last hunk chunk if it has content
        if (currentHunkChunk !== fileHeader) {
          chunks.push(currentHunkChunk);
        }
      }
    }
    // Normal case - if adding this change would exceed max size and we have content,
    // start a new chunk
    else if (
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
