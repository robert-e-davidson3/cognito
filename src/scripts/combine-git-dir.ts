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

function bytesToKB(bytes: number): string {
  return (bytes / 1024).toFixed(2);
}

function listFilesInPath(currentPath: string): string[] {
  const files: string[] = [];
  const items = fs.readdirSync(currentPath);

  for (const item of items) {
    const fullPath = path.join(currentPath, item);
    const stats = fs.statSync(fullPath);

    if (stats.isDirectory()) {
      files.push(...listFilesInPath(fullPath));
    } else {
      files.push(fullPath);
    }
  }

  return files;
}

function listGitFiles(directory: string): string[] {
  const ig = getGitignore(directory);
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

function combineFiles(baseDir: string, files: string[]): string {
  const combined: string[] = [];

  for (const filePath of files) {
    try {
      const fullPath = path.isAbsolute(filePath)
        ? filePath
        : path.join(baseDir, filePath);
      const relativePath = path.relative(baseDir, fullPath);
      const content = fs.readFileSync(fullPath, "utf8");
      const stats = fs.statSync(fullPath);
      combined.push(
        `\n<file path='${relativePath}' size='${bytesToKB(stats.size)} KB'>\n${content}\n</file>\n`,
      );
    } catch (e) {
      combined.push(
        `\n<file path='${filePath}' size='0.00 KB' error='Failed to read file: ${e}'/>\n`,
      );
    }
  }

  return "<project>\n" + combined.join("") + "</project>";
}

const argv = yargs(hideBin(process.argv))
  .options({
    directory: {
      alias: "d",
      type: "string",
      description: "Project directory",
      default: ".",
    },
    paths: {
      alias: "p",
      type: "array",
      description: "Specific files or directories to combine",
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
let files: string[];

if (argv.paths) {
  files = argv.paths.flatMap((p) => {
    const fullPath = path.resolve(directory, p.toString());
    if (fs.statSync(fullPath).isDirectory()) {
      return listFilesInPath(fullPath);
    }
    return fullPath;
  });
} else {
  files = listGitFiles(directory);
}

const result = combineFiles(directory, files);
fs.writeFileSync(argv.output, result, "utf8");
