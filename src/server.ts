import express from "express";
import path from "path";

const app = express();
const port = 3000;

// Serve static files from dist/public
app.use(express.static(path.join(__dirname, "public")));

// API routes placeholder
app.use(
  "/api",
  express.Router().get("/health", (_, res) => {
    res.json({ status: "ok" });
  }),
);

// Serve main HTML
app.get("/", (_, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
