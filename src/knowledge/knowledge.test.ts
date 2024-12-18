import { expect } from "chai";
import { mkdir, writeFile, readFile, rm } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { KnowledgeBase } from "../knowledge/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

describe("KnowledgeBase Integration Tests", () => {
  const testDir = join(__dirname, "temp", "kb-test");
  const watchDir = join(testDir, "watched");
  const schemaPath = join(testDir, "schema.sql");

  let kb: KnowledgeBase;

  before(async () => {
    // Clean up from previous runs
    if (existsSync(testDir)) {
      await rm(testDir, { recursive: true });
    }

    // Create test directories
    await mkdir(testDir, { recursive: true });
    await mkdir(watchDir, { recursive: true });

    // Copy schema file
    const schema = await readFile(
      join(__dirname, "../../src/knowledge/schema.sql"),
      "utf8",
    );
    await writeFile(schemaPath, schema);

    // Create initial config
    const config = {
      watch_directories: [
        {
          path: watchDir,
          recursive: true,
          ignored: [".git", "node_modules"],
        },
      ],
      default_llm: "claude-3-haiku-20240307",
      default_embedding_model: "all-MiniLM-L6-v2",
      metadata_directory: join(testDir, "metadata"),
      cache_directory: join(testDir, "cache"),
    };

    // Initialize KnowledgeBase
    kb = await KnowledgeBase.create(config, testDir);
  });

  after(async () => {
    kb.cleanup();
    if (existsSync(testDir)) {
      await rm(testDir, { recursive: true });
    }
  });

  describe("File Watching", () => {
    it("should detect new files", (done) => {
      const testFile = join(watchDir, "test.txt");
      const testContent = "Hello, World!";

      kb.watcher.on("file", (event) => {
        try {
          expect(event.path).to.equal(testFile);
          expect(event.hash).to.be.a("string");
          done();
        } catch (error) {
          done(error);
        }
      });

      writeFile(testFile, testContent).catch(done);
    });

    it("should detect file changes", (done) => {
      const testFile = join(watchDir, "change.txt");
      let changeCount = 0;

      kb.watcher.on("file", async (event) => {
        try {
          if (event.path === testFile) {
            changeCount++;
            if (changeCount === 2) {
              const content = await readFile(testFile, "utf8");
              expect(content).to.equal("Updated content");
              done();
            }
          }
        } catch (error) {
          done(error);
        }
      });

      writeFile(testFile, "Initial content")
        .then(() =>
          setTimeout(() => {
            writeFile(testFile, "Updated content").catch(done);
          }, 100),
        )
        .catch(done);
    });

    it("should detect file deletions", (done) => {
      const testFile = join(watchDir, "delete.txt");

      kb.watcher.on("file", async (event) => {
        try {
          if (event.path === testFile && event.hash === null) {
            expect(existsSync(testFile)).to.be.false;
            done();
          }
        } catch (error) {
          done(error);
        }
      });

      writeFile(testFile, "Delete me")
        .then(() =>
          setTimeout(() => {
            rm(testFile).catch(done);
          }, 100),
        )
        .catch(done);
    });
  });

  describe("Metadata Management", () => {
    it("should track document metadata", async () => {
      const testFile = join(watchDir, "metadata.txt");
      const content = "Test content for metadata";
      await writeFile(testFile, content);

      // Wait for file to be processed
      await new Promise((resolve) => setTimeout(resolve, 100));

      const metadata = await kb.metadata.get({ url: `file://${testFile}` });
      expect(metadata).to.not.be.null;
      if (metadata) {
        expect(metadata.history).to.have.lengthOf(1);
        const entry = metadata.history[0] as unknown;
        // Need to check shape since it could be a deletion entry
        expect(entry).to.have.property("hash").that.is.a("string");
        expect(entry).to.have.property("timestamp").that.is.a("number");
      }
    });

    it("should handle document updates", async () => {
      const testFile = join(watchDir, "updates.txt");
      await writeFile(testFile, "Initial version");
      await new Promise((resolve) => setTimeout(resolve, 100));

      await writeFile(testFile, "Updated version");
      await new Promise((resolve) => setTimeout(resolve, 100));

      const metadata = await kb.metadata.get({ url: `file://${testFile}` });
      expect(metadata).to.not.be.null;
      if (metadata) {
        expect(metadata.history).to.have.lengthOf(2);
        const [latest, previous] = metadata.history as unknown[];
        expect(latest).to.have.property("hash").that.is.a("string");
        expect(previous).to.have.property("hash").that.is.a("string");
        expect(latest.hash).to.not.equal(previous.hash);
      }
    });

    it("should add summaries to metadata", async () => {
      const testFile = join(watchDir, "summary.txt");
      await writeFile(testFile, "Content to summarize");
      await new Promise((resolve) => setTimeout(resolve, 100));

      const summary = {
        type: "text" as const,
        summary: "A test summary",
        key_points: ["Point 1", "Point 2"],
        interesting_facts: ["Fact 1"],
      };

      const ref = { url: `file://${testFile}` };
      const metadata = await kb.metadata.get(ref);
      expect(metadata).to.not.be.null;
      if (metadata && metadata.history.length > 0) {
        const entry = metadata.history[0] as unknown;
        if (!("hash" in entry)) {
          throw new Error("Latest entry is a deletion entry");
        }
        await kb.metadata.addSummary(ref, summary, entry.hash);

        const updatedMetadata = await kb.metadata.get(ref);
        expect(updatedMetadata).to.not.be.null;
        if (updatedMetadata && updatedMetadata.history.length > 0) {
          const entry = updatedMetadata.history[0];
          expect(entry.summary).to.deep.equal(summary);
        }
      }
    });

    it("should add embeddings to metadata", async () => {
      const testFile = join(watchDir, "embedding.txt");
      await writeFile(testFile, "Content to embed");
      await new Promise((resolve) => setTimeout(resolve, 100));

      const embedding = {
        vector: [0.1, 0.2, 0.3],
        model: "test-model",
      };

      const ref = { url: `file://${testFile}` };
      const metadata = await kb.metadata.get(ref);
      expect(metadata).to.not.be.null;
      if (metadata && metadata.history.length > 0) {
        const entry = metadata.history[0] as unknown;
        if (!("hash" in entry)) {
          throw new Error("Latest entry is a deletion entry");
        }
        await kb.metadata.addEmbedding(ref, embedding, entry.hash);

        const updatedMetadata = await kb.metadata.get(ref);
        expect(updatedMetadata).to.not.be.null;
        if (updatedMetadata && updatedMetadata.history.length > 0) {
          const entry = updatedMetadata.history[0];
          expect(entry.embedding).to.deep.equal(embedding);
        }
      }
    });
  });

  describe("Configuration Management", () => {
    it("should serialize and deserialize configuration", async () => {
      const configPath = join(testDir, "config.yaml");
      await kb.serialize(configPath);

      const loadedKB = await KnowledgeBase.load(testDir);
      expect(loadedKB).to.be.instanceOf(KnowledgeBase);
      loadedKB.cleanup();
    });

    it("should add and remove watch directories", async () => {
      const newWatchDir = join(testDir, "new-watch-dir");
      await mkdir(newWatchDir);

      await kb.watcher.add({
        path: newWatchDir,
        recursive: true,
        ignored: [],
      });

      expect(kb.watcher.watched).to.include(newWatchDir);

      kb.watcher.remove(newWatchDir);
      expect(kb.watcher.watched).to.not.include(newWatchDir);
    });
  });
});
