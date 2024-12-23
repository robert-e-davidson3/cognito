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
  const watchDir = join(testDir, "watched/");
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
    const schema = await readFile(join(__dirname, "./schema.sql"), "utf8");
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
    return await KnowledgeBase.create(config, testDir);
  }

  beforeEach(async () => {
    kb = await setupTestDir();
  });

  afterEach(async () => {
    if (kb) {
      kb.cleanup();
    }
    if (existsSync(testDir)) {
      await rm(testDir, { recursive: true });
    }
  });

  describe("File Watching", function () {
    this.timeout(5000);

    it("should detect new files and calculate their hash", async () => {
      const testFile = join(watchDir, "test.txt");
      const testContent = "Hello, World!";

      // Create a promise for the file event
      const fileEventPromise = new Promise((resolve) => {
        kb.watcher.on("file", (event) => {
          if (event.path === testFile) {
            resolve(event);
          }
        });
      });

      await writeFile(testFile, testContent);

      // Wait for event with timeout
      const event: any = await Promise.race([
        fileEventPromise,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("File event timeout")), 500),
        ),
      ]);

      expect(event).to.have.property("path", testFile);
      expect(event).to.have.property("hash").that.is.a("string");
      expect(event.hash).to.have.lengthOf(64); // SHA-256 hash length
    });

    it("should detect file changes with updated hash", async () => {
      const testFile = join(watchDir, "change.txt");
      const hashes: string[] = [];

      const fileChangePromise = new Promise((resolve) => {
        kb.watcher.on("file", (event) => {
          if (event.path === testFile && event.hash) {
            hashes.push(event.hash);
            if (hashes.length === 2) {
              resolve(hashes);
            }
          }
        });
      });

      await writeFile(testFile, "Initial content");
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await writeFile(testFile, "Updated content");

      await Promise.race([
        fileChangePromise,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("File change timeout")), 500),
        ),
      ]);

      expect(hashes).to.have.lengthOf(2);
      expect(hashes[0]).to.not.equal(hashes[1]);
      const content = await readFile(testFile, "utf8");
      expect(content).to.equal("Updated content");
    });

    it("should detect file deletions with null hash", async () => {
      const testFile = join(watchDir, "delete.txt");
      let creationHash: string | null = null;

      const fileDeletionPromise = new Promise((resolve) => {
        kb.watcher.on("file", (event) => {
          if (event.path === testFile) {
            if (event.hash) {
              creationHash = event.hash;
            } else {
              resolve({ creationHash, event });
            }
          }
        });
      });

      await writeFile(testFile, "Delete me");
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await rm(testFile);

      const result = await Promise.race([
        fileDeletionPromise,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("File deletion timeout")), 500),
        ),
      ]);

      expect(creationHash).to.be.a("string");
      expect(result).to.have.nested.property("event.hash", null);
      expect(existsSync(testFile)).to.be.false;
    });
  });

  describe("Metadata Management", function () {
    this.timeout(5000);

    it("should track document metadata with correct structure", async () => {
      const testFile = join(watchDir, "metadata.txt");
      const content = "Test content for metadata";
      await writeFile(testFile, content);
      await waitForWatcher();

      const fileUrl = new URL(`file://${testFile}`).href;
      await kb.metadata.set({ url: fileUrl }, "test-hash");

      const metadata = await kb.metadata.get({ url: fileUrl });
      expect(metadata).to.not.be.null;
      expect(metadata?.ref.url).to.equal(fileUrl);
      expect(metadata?.history).to.have.lengthOf.at.least(1);
    });

    it("should handle document updates with version history", async () => {
      const testFile = join(watchDir, "updates.txt");
      const fileUrl = new URL(`file://${testFile}`).href;

      // Create initial version
      await writeFile(testFile, "Initial version");
      await waitForWatcher();

      // Create updated version
      await writeFile(testFile, "Updated version");
      await waitForWatcher();

      const metadata = await kb.metadata.get({ url: fileUrl });
      expect(metadata, "metadata=null").to.not.be.null;
      expect(metadata?.history, "metadata.history.len=2").to.have.lengthOf(2);

      const [latest, previous] = metadata!.history;
      expect(latest, "latest.hash").to.have.property(
        "hash",
        "b4838d24e118b1944482f4e8e35767fee2184427d3907f16e5ea82cf2ba118b1",
      );
      expect(previous, "previous.hash").to.have.property(
        "hash",
        "74216ae82364a29a1dba1f65180ed88da32fa5b1f480cb3824498a0e4b4b08c8",
      );
    });

    it("should handle document deletions correctly", async () => {
      const testFile = join(watchDir, "deletion.txt");
      const fileUrl = new URL(`file://${testFile}`).href;

      // Create file and metadata
      await writeFile(testFile, "Content to delete");
      await waitForWatcher();

      // Delete file and update metadata
      await rm(testFile);
      await waitForWatcher();

      const metadata = await kb.metadata.get({ url: fileUrl });
      expect(metadata).to.not.be.null;
      expect(metadata?.history).to.have.lengthOf(2);

      const [latest, previous] = metadata!.history;
      expect(latest).to.have.property("hash", null);
      expect(previous).to.have.property(
        "hash",
        "b361b052f74109c5ddd4beda717632653624ce59c0c0f593399e536ff02a71c9",
      );
    });
  });

  describe("Configuration Management", () => {
    it("should serialize and deserialize configuration correctly", async () => {
      const configPath = join(testDir, "config.json");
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

      const watched = loadedKB.watcher.watched().map((w) => w.path);
      expect(watched).to.be.an("array").that.includes(newWatchDir);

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

      const watched = kb.watcher.watched().map((w) => w.path);
      expect(watched).to.be.an("array").that.includes(newWatchDir);

      // Create file in new watch directory
      const testFile = join(newWatchDir, "test.txt");
      const fileEventPromise = new Promise((resolve) => {
        kb.watcher.on("file", (event) => {
          if (event.path === testFile) {
            resolve(true);
          }
        });
      });

      await writeFile(testFile, "Test content");

      const eventReceived = await Promise.race([
        fileEventPromise,
        new Promise((resolve) => setTimeout(() => resolve(false), 500)),
      ]);

      expect(eventReceived).to.be.true;

      // Remove watch directory
      kb.watcher.remove(newWatchDir);
      const watchedAfterRemoval = kb.watcher.watched().map((w) => w.path);
      expect(watchedAfterRemoval)
        .to.be.an("array")
        .that.does.not.include(newWatchDir);
    });
  });
});

async function waitForWatcher(): Promise<void> {
  return new Promise((resolve) => setTimeout(() => resolve(), 500));
}
