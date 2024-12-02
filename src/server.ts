import express from "express";
import path from "path";

const app = express();
const port = 3000;

// Serve static files from 'public' directory
app.use(express.static("public"));

// API routes placeholder
app.use(
  "/api",
  express.Router().get("/health", (req, res) => {
    res.json({ status: "ok" });
  }),
);

// Serve main HTML
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
