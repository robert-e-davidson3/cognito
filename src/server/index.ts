import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { FileWatcher } from "../knowledge/watcher.js";
import { MetadataStore } from "../metadata.js";
import { createRoutes } from "./routes.js";

// Get __dirname equivalent in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const port = 3000;

// Initialize watchers and stores
const fileWatcher = new FileWatcher();
const metadataStore = new MetadataStore(join(process.cwd(), ".metadata"));

// Parse JSON bodies
app.use(express.json());

// Serve static files from dist/public
app.use(express.static(join(__dirname, "public")));

// API routes
app.use("/api", createRoutes(fileWatcher, metadataStore, __dirname));

// Cleanup on exit
process.on("SIGINT", () => {
  fileWatcher.cleanup();
  process.exit();
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
