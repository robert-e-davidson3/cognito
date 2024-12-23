import { join } from "path";
import { readFile } from "fs/promises";
import { config as loadEnv } from "dotenv";
import { flattenFileNode, type FileNode } from "../knowledge/watcher.js";
import { KnowledgeBase, KnowledgeBaseConfig } from "../knowledge/index.js";
import { QueryStore } from "../query-store.js";
import type { LLMClient } from "../llm-client.js";
import { ClaudeClient } from "../llm-client.js";
import { selectRelevantFiles } from "../file-selector.js";

interface DevAssistantConfig {
  gitRepoPath: string;
  looseFilesPath: string;
  knowledgeDir: string;
  queryHistoryPath: string;
}

class DevelopmentAssistant {
  private kb: KnowledgeBase;
  private queryStore: QueryStore;
  private llm: LLMClient;

  constructor(
    private config: DevAssistantConfig,
    kb: KnowledgeBase,
    queryStore: QueryStore,
    llm: LLMClient,
  ) {
    this.kb = kb;
    this.queryStore = queryStore;
    this.llm = llm;
  }

  static async create(
    config: DevAssistantConfig,
    llm: LLMClient,
  ): Promise<DevelopmentAssistant> {
    // Read .gitignore from repo
    let gitignoreRules: string[] = [
      ".git",
      "node_modules",
      "dist",
      ".env",
      "package-lock.json",
      "yarn.lock",
      "*.log",
      "temp",
      "tmp",
      "coverage",
    ];

    try {
      const gitignore = await readFile(
        join(config.gitRepoPath, ".gitignore"),
        "utf8",
      );
      gitignoreRules = gitignoreRules.concat(
        gitignore.split("\n").filter((line) => line && !line.startsWith("#")),
      );
    } catch (err) {
      console.warn("No .gitignore found, using default ignore rules");
    }

    // Initialize KnowledgeBase
    const kbConfig: KnowledgeBaseConfig = {
      watch_directories: [
        {
          path: config.gitRepoPath,
          recursive: true,
          ignored: gitignoreRules,
        },
        {
          path: config.looseFilesPath,
          recursive: true,
          ignored: [".git"],
        },
      ],
      default_llm: "claude-3-haiku-20240307",
      default_embedding_model: "all-MiniLM-L6-v2",
    };

    let kb: KnowledgeBase;
    try {
      kb = await KnowledgeBase.load(config.knowledgeDir);
    } catch {
      kb = await KnowledgeBase.create(kbConfig, config.knowledgeDir);
    }

    // Initialize query store
    const queryStore = new QueryStore(config.queryHistoryPath);

    return new DevelopmentAssistant(config, kb, queryStore, llm);
  }

  private async buildPrompt(
    question: string,
    contextFiles: string[],
    promptPath: string,
    includeAllFiles: boolean,
  ): Promise<string> {
    let prompt = "";

    // Add user-specified prompt
    try {
      const promptContent = await readFile(promptPath, "utf8");
      prompt += `${promptContent}\n\n`;
    } catch (err) {
      throw new Error(`Failed to read prompt file: ${err}`);
    }

    // Add code context
    prompt += "Relevant Code Files:\n";
    if (includeAllFiles) {
      // Include all files
      const allFiles = this.getAllFilePaths(await this.kb.watcher.getTrees());
      for (const file of allFiles) {
        const content = await readFile(file.path, "utf8");
        prompt += `${file.path}:\n\n${content}\n`;
      }
    } else {
      // Include only selected files
      for (const file of contextFiles) {
        const content = await readFile(file, "utf8");
        prompt += `${file}:\n\n${content}\n`;
      }
    }
    prompt += "\n\n";

    // Add the actual question
    prompt += `Question: ${question}`;

    return prompt;
  }

  private getAllFilePaths(nodes: FileNode[]): { path: string; name: string }[] {
    return flatten(nodes.map(flattenFileNode))
      .filter((n) => n.type === "file")
      .map((n) => ({ path: n.path, name: n.name }));
  }

  async query(
    question: string,
    promptPath: string,
    includeAllFiles: boolean,
    existingQueryId?: string,
  ): Promise<string> {
    // If continuing from existing query, load its context
    let baseContext = null;
    if (existingQueryId) {
      const queries = await this.queryStore.getQueries();
      baseContext = queries.find((q) => q.id === existingQueryId);
      if (!baseContext) {
        throw new Error(`Query ${existingQueryId} not found`);
      }
    }

    // Get all available files
    const allFiles = this.getAllFilePaths(await this.kb.watcher.getTrees());

    // Use cheap LLM to select relevant files
    let selection;
    if (includeAllFiles) {
      selection = {
        reasoning: "Including all files",
        files: allFiles.map((f) => f.path),
      };
    } else {
      selection = await selectRelevantFiles(this.llm, allFiles, question);
    }
    console.log("\nFile Selection Reasoning:", selection.reasoning);
    console.log("Selected Files:", selection.files);

    // Build and send prompt
    const prompt = await this.buildPrompt(
      question,
      selection.files,
      promptPath,
      includeAllFiles,
    );
    const response = await this.llm.qualityQuery(prompt);

    // Record query for future reference
    const queryContext = {
      id: `query_${Date.now()}`,
      question,
      includedRefs: selection.files.map((path) => ({
        path,
        hashSha256Hex: "",
      })),
      totalInputChars: prompt.length,
      responseChars: response.content.length,
      timestampUnixMs: Date.now(),
      response: response.content,
      model: this.llm.qualityModel,
      tokenUsage: response.tokenUsage,
      previousQueryId: existingQueryId,
    };
    await this.queryStore.addQuery(queryContext);

    return response.content;
  }

  async cleanup(): Promise<void> {
    this.kb.cleanup();
  }
}

export function flatten<T>(a: T[][]): T[] {
  return a.reduce((prev, curr) => {
    curr.forEach((c) => prev.push(c));
    return prev;
  }, []);
}
// Run script if called directly
async function main() {
  // Load environment variables
  const envResult = loadEnv();

  if (envResult.error) {
    console.warn("Could not load .env file:", envResult.error);
  }

  const myBase = "/home/robert/ai";
  const looseFilesPath = join(myBase, "docs");

  // Parse command line arguments
  const args = process.argv.slice(2);
  let gitRepoPath = process.cwd();
  let question = "What does this codebase do?";
  let promptPath = join(looseFilesPath, "cognito-default-prompt.txt");
  let previousQueryId: string | null = null;
  let includeAllFiles = false;

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "--repo":
        gitRepoPath = args[++i];
        break;
      case "--question":
        question = args[++i];
        break;
      case "--prompt":
        promptPath = args[++i];
        break;
      case "--previous":
        previousQueryId = args[++i];
        break;
      case "--all-files":
        includeAllFiles = true;
        break;
      default:
        console.error(`Invalid argument: ${args[i]}`);
        printUsage();
        return;
    }
  }

  const config: DevAssistantConfig = {
    gitRepoPath,
    looseFilesPath,
    knowledgeDir: join(myBase, "knowledge"),
    queryHistoryPath: join(myBase, "query_history.json"),
  };

  // Initialize LLM client
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY environment variable is required");
  }
  const llm = new ClaudeClient({
    apiKey: process.env.ANTHROPIC_API_KEY,
    cheapModel: "claude-3-haiku-20240307",
    qualityModel: "claude-3-sonnet-20240229",
  });

  const assistant = await DevelopmentAssistant.create(config, llm);

  try {
    // Execute query
    const response = await assistant.query(
      question,
      promptPath,
      includeAllFiles,
      previousQueryId || undefined,
    );
    console.log("\nResponse:", response);
  } finally {
    await assistant.cleanup();
  }
}

function printUsage() {
  console.log("Usage: development-assistant [options]");
  console.log("Options:");
  console.log(
    "  --repo <path>             Path to the Git repository (default: current directory)",
  );
  console.log(
    "  --question <text>         The question to ask (default: 'What does this codebase do?')",
  );
  console.log(
    "  --prompt <path>           Path to the prompt file (default: ./docs/cognito-default-prompt.txt)",
  );
  console.log(
    "  --previous <query-id>     ID of a previous query to continue from (optional)",
  );
  console.log(
    "  --all-files               Include all files in the prompt (default: false)",
  );
}

// Execute main function if file is run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("Error:", error);
    process.exit(1);
  });
}

export { DevelopmentAssistant, type DevAssistantConfig };
