import express from "express";
import path from "path";
import { FileWatcher } from "./watcher";
import { MetadataStore } from "./metadata";
import { createRoutes } from "./routes";

const app = express();
const port = 3000;

// Initialize watchers and stores
const fileWatcher = new FileWatcher();
const metadataStore = new MetadataStore(path.join(process.cwd(), ".metadata"));

// Parse JSON bodies
app.use(express.json());

// Serve static files from dist/public
app.use(express.static(path.join(__dirname, "public")));

// API routes
app.use("/api", createRoutes(fileWatcher, metadataStore));

// Serve main HTML
app.get("/", (_, res: express.Response) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Cleanup on exit
process.on("SIGINT", () => {
  fileWatcher.cleanup();
  process.exit();
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
