import { expect } from "chai";
import { mkdir, writeFile, rm } from "fs/promises";
import { join } from "path";
import { FileWatcher, type FileNode } from "./watcher.js";

describe("FileWatcher", function () {
  const testDir = join(process.cwd(), "temp", "watcher-test");
  let watcher: FileWatcher;

  // Increase timeout for all tests
  this.timeout(5000);

  beforeEach(async () => {
    // Create fresh test directory
    await rm(testDir, { recursive: true, force: true });
    await mkdir(testDir, { recursive: true });
    watcher = new FileWatcher();
  });

  afterEach(() => {
    watcher.cleanup();
  });

  it("should detect initial files", async () => {
    // Create test files
    const file1Path = join(testDir, "file1.txt");
    const file2Path = join(testDir, "file2.txt");
    await writeFile(file1Path, "content1");
    await writeFile(file2Path, "content2");

    // Add path to watcher and wait a bit for initial scan
    await watcher.addPath({
      path: testDir,
      patterns: [],
      recursive: true,
    });

    await new Promise((resolve) => setTimeout(resolve, 100));

    // Get file tree
    const tree = await watcher.getTree();

    // Validate tree structure
    expect(tree).to.have.lengthOf(1);
    const rootNode = tree[0];
    expect(rootNode.type).to.equal("directory");
    expect(rootNode.children).to.have.lengthOf(2);

    // Validate file nodes
    const fileNames = rootNode.children!.map((node) => node.name).sort();
    expect(fileNames).to.deep.equal(["file1.txt", "file2.txt"]);
  });

  it("should respect ignore patterns", async () => {
    // Create test files
    await writeFile(join(testDir, "keep.txt"), "keep");
    await writeFile(join(testDir, "ignore.tmp"), "ignore");
    await mkdir(join(testDir, "node_modules"), { recursive: true });
    await writeFile(join(testDir, "node_modules", "lib.js"), "lib");

    // Add path with ignore patterns and wait for initial scan
    await watcher.addPath({
      path: testDir,
      patterns: ["*.tmp", "node_modules"], // Simplified pattern
      recursive: true,
    });

    await new Promise((resolve) => setTimeout(resolve, 100));

    // Get file tree
    const tree = await watcher.getTree();

    // Should only see keep.txt
    const rootNode = tree[0];
    const files = rootNode.children!.filter((node) => node.type === "file");
    expect(files).to.have.lengthOf(1);
    expect(files[0].name).to.equal("keep.txt");
  });

  it("should detect file changes", async () => {
    // Add watch path first and wait for it to be ready
    await watcher.addPath({
      path: testDir,
      patterns: [],
      recursive: true,
    });
    await new Promise((resolve) => setTimeout(resolve, 100));

    let changes = 0;
    const detectTimeout = 1000; // 1 second timeout

    // Create a promise that either resolves when we get changes or rejects on timeout
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(
            new Error(
              "No file changes detected within " + detectTimeout + "ms",
            ),
          );
        }, detectTimeout);

        watcher.onChanges(() => {
          changes++;
          if (changes >= 2) {
            clearTimeout(timer);
            resolve();
          }
        });
      }),
      // Create files after setting up detection
      (async () => {
        await writeFile(join(testDir, "new1.txt"), "content1");
        await writeFile(join(testDir, "new2.txt"), "content2");
      })(),
    ]);

    // Verify we got both changes
    expect(changes).to.be.at.least(2, "Should detect both file additions");

    // Verify files are in the tree
    const tree = await watcher.getTree();
    expect(tree).to.have.lengthOf(1, "Should have root directory");
    const rootNode = tree[0];
    expect(rootNode.children).to.have.lengthOf(2, "Should have both new files");
    const fileNames = rootNode.children!.map((node) => node.name).sort();
    expect(fileNames).to.deep.equal(["new1.txt", "new2.txt"]);
  });

  it("should handle recursive directory watching", async () => {
    // Create nested structure
    await mkdir(join(testDir, "subdir"), { recursive: true });
    await writeFile(join(testDir, "root.txt"), "root");
    await writeFile(join(testDir, "subdir", "sub.txt"), "sub");

    // Add watch with recursive flag
    await watcher.addPath({
      path: testDir,
      patterns: [],
      recursive: true,
    });

    await new Promise((resolve) => setTimeout(resolve, 100));

    const tree = await watcher.getTree();

    // Validate full tree structure
    expect(tree).to.have.lengthOf(1);
    const rootNode = tree[0];
    expect(rootNode.type).to.equal("directory");
    expect(rootNode.children).to.have.lengthOf(2); // root.txt and subdir

    // Find subdir node
    const subdirNode = rootNode.children!.find(
      (node) => node.name === "subdir",
    ) as FileNode;
    expect(subdirNode.type).to.equal("directory");
    expect(subdirNode.children).to.have.lengthOf(1); // sub.txt
    expect(subdirNode.children![0].name).to.equal("sub.txt");
  });

  it("should handle non-recursive directory watching", async () => {
    // Create nested structure
    await mkdir(join(testDir, "subdir"), { recursive: true });
    await writeFile(join(testDir, "root.txt"), "root");
    await writeFile(join(testDir, "subdir", "sub.txt"), "sub");

    // Add watch without recursive flag and wait for scan
    await watcher.addPath({
      path: testDir,
      patterns: [],
      recursive: false,
    });

    await new Promise((resolve) => setTimeout(resolve, 100));

    const tree = await watcher.getTree();

    // Should only see root level
    expect(tree).to.have.lengthOf(1);
    const rootNode = tree[0];
    expect(rootNode.children).to.have.lengthOf(2); // root.txt and subdir
    const rootFile = rootNode.children!.find((n) => n.type === "file");
    expect(rootFile).to.exist;
    expect(rootFile!.name).to.equal("root.txt");
  });

  it("should handle removing watch paths", async () => {
    // Create test file
    await writeFile(join(testDir, "test.txt"), "test");

    // Add watch
    await watcher.addPath({
      path: testDir,
      patterns: [],
      recursive: true,
    });

    await new Promise((resolve) => setTimeout(resolve, 100));

    // Verify initial state
    let tree = await watcher.getTree();
    expect(tree).to.have.lengthOf(1);
    expect(tree[0].children).to.have.lengthOf(1);

    // Remove watch
    watcher.removePath(testDir);

    // Tree should be empty
    tree = await watcher.getTree();
    expect(tree).to.have.lengthOf(0);
  });

  it("should maintain correct state with multiple paths", async () => {
    // Create two test directories
    const testDir2 = join(process.cwd(), "temp", "watcher-test-2");
    await rm(testDir2, { recursive: true, force: true });
    await mkdir(testDir2, { recursive: true });

    await writeFile(join(testDir, "file1.txt"), "1");
    await writeFile(join(testDir2, "file2.txt"), "2");

    // Add both paths and wait for initial scan
    await watcher.addPath({
      path: testDir,
      patterns: [],
      recursive: false,
    });

    await watcher.addPath({
      path: testDir2,
      patterns: [],
      recursive: false,
    });

    await new Promise((resolve) => setTimeout(resolve, 100));

    // Verify both paths are watched
    const watchedPaths = watcher.getWatchedPaths();
    expect(watchedPaths).to.have.lengthOf(2);

    // Verify tree shows both structures
    const tree = await watcher.getTree();
    expect(tree).to.have.lengthOf(2);

    // Each root should have one file
    for (const root of tree) {
      expect(root.children).to.have.lengthOf(
        1,
        `Expected one file in ${root.path}`,
      );
      const file = root.children![0];
      expect(file.type).to.equal("file");
      expect(file.name).to.match(/^file[12]\.txt$/);
    }
  });
});
