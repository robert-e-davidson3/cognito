import * as fs from "fs";
import * as path from "path";
import ignore, { Ignore } from "ignore";
import yargs from "yargs";
import { hideBin } from "yargs/helpers";

function getGitignore(directory: string): Ignore {
  const ig: Ignore = ignore.default();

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

function listFiles(directory: string, ig: Ignore): string[] {
  const files: string[] = [];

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
        files.push(relativePath);
      }
    }
  }

  processDirectory(directory);
  return files;
}

function combineFiles(directory: string, files: string[]): string {
  const combined: string[] = [];

  for (const relativePath of files) {
    const fullPath = path.join(directory, relativePath);

    try {
      const content = fs.readFileSync(fullPath, "utf8");
      combined.push(`\n<file path='${relativePath}'>\n${content}\n</file>\n`);
    } catch (e) {
      combined.push(
        `\n<file path='${relativePath}' error='Failed to read file: ${e}'/>\n`,
      );
    }
  }

  return "<project>\n" + combined.join("") + "</project>";
}

function getGitTrackedFiles(directory: string): string[] {
  const ig = getGitignore(directory);
  return listFiles(directory, ig);
}

const argv = yargs(hideBin(process.argv))
  .options({
    directory: {
      alias: "d",
      type: "string",
      description: "Project directory",
      default: ".",
    },
    files: {
      alias: "f",
      type: "array",
      description: "Specific files to combine",
    },
    output: {
      alias: "o",
      type: "string",
      description: "Output file name",
      default: "project_files.txt",
    },
  })
  .help()
  .parseSync();

const directory = argv.directory;
const files = argv.files
  ? argv.files.map((f) => f.toString())
  : getGitTrackedFiles(directory);
const result = combineFiles(directory, files);
fs.writeFileSync(argv.output, result, "utf8");
