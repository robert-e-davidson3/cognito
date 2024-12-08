import * as fs from "fs";
import * as path from "path";

import ignore, { Ignore } from "ignore";

function getGitignore(directory: string) {
  const ig: Ignore = ignore.default();

  // Add default git ignores
  ig.add([
    ".git",
    ".git/**",
    ".DS_Store",
    "node_modules",
    "node_modules/**",
    "package-lock.json",
  ]);

  const gitignorePath = path.join(directory, ".gitignore");
  if (fs.existsSync(gitignorePath)) {
    const rules = fs.readFileSync(gitignorePath, "utf8");
    ig.add(rules);
  }

  return ig;
}

function combineFiles(directory: string): string {
  const ig = getGitignore(directory);
  const combined: string[] = [];

  function processDirectory(currentPath: string) {
    const items = fs.readdirSync(currentPath);

    for (const item of items) {
      const fullPath = path.join(currentPath, item);
      const relativePath = path.relative(directory, fullPath);

      if (ig.ignores(relativePath)) {
        continue;
      }

      const stats = fs.statSync(fullPath);

      if (stats.isDirectory()) {
        processDirectory(fullPath);
      } else {
        try {
          const content = fs.readFileSync(fullPath, "utf8");
          combined.push(
            `\n<file path='${relativePath}'>\n${content}\n</file>\n`,
          );
        } catch (e) {
          combined.push(
            `\n<file path='${relativePath}' error='Failed to read file: ${e}'/>\n`,
          );
        }
      }
    }
  }

  processDirectory(directory);
  return "<project>\n" + combined.join("") + "</project>";
}

// Usage
const projectDir = process.argv[2] || ".";
const result = combineFiles(projectDir);
fs.writeFileSync("project_files.txt", result, "utf8");
