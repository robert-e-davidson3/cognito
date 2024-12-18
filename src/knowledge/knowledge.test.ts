import { expect } from "chai";
import { mkdir, writeFile, readFile, rm } from "fs/promises";
import { existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { KnowledgeBase } from "../knowledge/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

describe("KnowledgeBase", () => {
  const testDir = join(__dirname, "temp", "kb-test");
  const watchDir = join(testDir, "watched");
  const schemaPath = join(testDir, "schema.sql");
  let kb: KnowledgeBase;

  async function setupTestDir() {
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
    };

    // Initialize KnowledgeBase
    kb = await KnowledgeBase.create(config, testDir);
  }

  beforeEach(async () => {
    await setupTestDir();
  });

  afterEach(async () => {
    kb.cleanup();
    if (existsSync(testDir)) {
      await rm(testDir, { recursive: true });
    }
  });

  describe("File Watching", () => {
    it("should detect new files and calculate their hash", (done) => {
      const testFile = join(watchDir, "test.txt");
      const testContent = "Hello, World!";

      let fileEventReceived = false;

      kb.watcher.on("file", (event) => {
        try {
          expect(event.path).to.equal(testFile);
          expect(event.hash).to.be.a("string");
          expect(event.hash).to.have.lengthOf(64); // SHA-256 hash length
          fileEventReceived = true;
          done();
        } catch (error) {
          done(error);
        }
      });

      // Write file and verify event was received
      writeFile(testFile, testContent)
        .then(() => {
          // Add timeout to ensure test fails if event not received
          setTimeout(() => {
            if (!fileEventReceived) {
              done(new Error("No file event received"));
            }
          }, 1000);
        })
        .catch(done);
    });

    it("should detect file changes with updated hash", (done) => {
      const testFile = join(watchDir, "change.txt");
      const hashes: string[] = [];

      kb.watcher.on("file", async (event) => {
        try {
          if (event.path === testFile && event.hash) {
            hashes.push(event.hash);

            // After receiving second hash
            if (hashes.length === 2) {
              expect(hashes[0]).to.not.equal(hashes[1]);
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
          // Wait for first hash to be processed
          setTimeout(() => {
            writeFile(testFile, "Updated content").catch(done);
          }, 100),
        )
        .catch(done);
    });

    it("should detect file deletions with null hash", (done) => {
      const testFile = join(watchDir, "delete.txt");
      let creationHashReceived = false;

      kb.watcher.on("file", async (event) => {
        try {
          if (event.path === testFile) {
            if (event.hash) {
              creationHashReceived = true;
            } else {
              // Deletion event
              expect(creationHashReceived).to.be.true;
              expect(event.hash).to.be.null;
              expect(existsSync(testFile)).to.be.false;
              done();
            }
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
    it("should track document metadata with correct structure", async () => {
      const testFile = join(watchDir, "metadata.txt");
      const content = "Test content for metadata";
      await writeFile(testFile, content);

      // Wait for file to be processed
      await new Promise((resolve) => setTimeout(resolve, 100));

      const metadata = await kb.metadata.get({ url: `file://${testFile}` });
      expect(metadata).to.not.be.null;
      if (metadata) {
        expect(metadata.ref.url).to.equal(`file://${testFile}`);
        expect(metadata.history).to.have.lengthOf(1);

        const entry = metadata.history[0];
        expect(entry).to.have.property("timestamp").that.is.a("number");
        expect(entry.timestamp).to.be.closeTo(Date.now(), 1000);

        if ("hash" in entry) {
          // Check for HistoryEntryPresent
          expect(entry.hash).to.be.a("string");
          expect(entry.hash).to.have.lengthOf(64);
        }
      }
    });

    it("should handle document updates with version history", async () => {
      const testFile = join(watchDir, "updates.txt");
      await writeFile(testFile, "Initial version");
      await new Promise((resolve) => setTimeout(resolve, 100));

      await writeFile(testFile, "Updated version");
      await new Promise((resolve) => setTimeout(resolve, 100));

      const metadata = await kb.metadata.get({ url: `file://${testFile}` });
      expect(metadata).to.not.be.null;
      if (metadata) {
        expect(metadata.history).to.have.lengthOf(2);

        const [latest, previous] = metadata.history;

        // Verify both entries are present type (not deleted)
        if ("hash" in latest && "hash" in previous) {
          expect(latest.hash).to.not.equal(previous.hash);
          expect(latest.timestamp).to.be.greaterThan(previous.timestamp);
        } else {
          throw new Error(
            "Expected HistoryEntryPresent but got HistoryEntryDeleted",
          );
        }
      }
    });

    it("should handle document deletions correctly", async () => {
      const testFile = join(watchDir, "deletion.txt");
      await writeFile(testFile, "Content to delete");
      await new Promise((resolve) => setTimeout(resolve, 100));

      await rm(testFile);
      await new Promise((resolve) => setTimeout(resolve, 100));

      const metadata = await kb.metadata.get({ url: `file://${testFile}` });
      expect(metadata).to.not.be.null;
      if (metadata) {
        expect(metadata.history).to.have.lengthOf(2);

        const [latest, previous] = metadata.history;

        // Latest should be deletion
        expect("deleted" in latest).to.be.true;
        if ("deleted" in latest) {
          expect(latest.deleted).to.be.true;
        }

        // Previous should be creation
        expect("hash" in previous).to.be.true;
        if ("hash" in previous) {
          expect(previous.hash).to.be.a("string");
        }
      }
    });
  });

  describe("Configuration Management", () => {
    it("should serialize and deserialize configuration correctly", async () => {
      const configPath = join(testDir, "config.yaml");
      await kb.serialize(configPath);

      const loadedKB = await KnowledgeBase.load(testDir);
      expect(loadedKB).to.be.instanceOf(KnowledgeBase);

      // Test adding a new watch directory
      const newWatchDir = join(testDir, "new-watch");
      await mkdir(newWatchDir);

      await loadedKB.watcher.add({
        path: newWatchDir,
        recursive: true,
        ignored: [],
      });

      expect(loadedKB.watcher.watched).to.include(newWatchDir);

      loadedKB.cleanup();
    });

    it("should handle watch directory management", async () => {
      const newWatchDir = join(testDir, "new-watch-dir");
      await mkdir(newWatchDir);

      // Add watch directory
      await kb.watcher.add({
        path: newWatchDir,
        recursive: true,
        ignored: [],
      });
      expect(kb.watcher.watched).to.include(newWatchDir);

      // Create file in new watch directory
      const testFile = join(newWatchDir, "test.txt");
      let fileEventReceived = false;

      kb.watcher.on("file", (event) => {
        if (event.path === testFile) {
          fileEventReceived = true;
        }
      });

      await writeFile(testFile, "Test content");
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(fileEventReceived).to.be.true;

      // Remove watch directory
      kb.watcher.remove(newWatchDir);
      expect(kb.watcher.watched).to.not.include(newWatchDir);

      // Verify no more events from removed directory
      fileEventReceived = false;
      await writeFile(testFile, "Updated content");
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(fileEventReceived).to.be.false;
    });
  });
});
