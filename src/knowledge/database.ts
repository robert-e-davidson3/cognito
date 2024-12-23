import Database from "better-sqlite3";
import {
  DocumentMetadata,
  DocumentRef,
  documentRefString,
  Summary,
  Embedding,
} from "./types.js";
import { readFile } from "node:fs/promises";

export class DatabaseHandler {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
  }

  async initializeSchema(schemaPath: string): Promise<void> {
    const schema = await readFile(schemaPath, "utf8");
    this.db.exec(schema);
  }

  getDocument(ref: DocumentRef): DocumentMetadata | null {
    interface QueryResult {
      id: number;
      url: string;
      selector: string | null;
      hash: string | null;
      timestamp: number;
      summary_text: string | null;
      summary_model: string | null;
      prompt_url: string | null;
      prompt_selector: string | null;
      prompt_hash: string | null;
      embedding_vector: string | null;
      embedding_model: string | null;
    }

    const result = this.db
      .prepare<[string, string, string], QueryResult>(
        `
      SELECT 
        d.id, d.url, d.selector, d.hash, d.timestamp,
        s.summary as summary_text, s.model as summary_model,
        p.url as prompt_url, p.selector as prompt_selector, p.hash as prompt_hash,
        e.vector as embedding_vector, e.model as embedding_model
      FROM DocumentRef d
      LEFT JOIN Summary s ON d.summary_id = s.id
      LEFT JOIN Embedding e ON d.embedding_id = e.id
      LEFT JOIN DocumentRef p ON s.prompt = p.id
      WHERE d.url = ? AND COALESCE(d.selector, '') = COALESCE(?, '') AND COALESCE(d.hash, '') = COALESCE(?, '')
    `,
      )
      .get(ref.url, ref.selector || "", ref.hash || "");

    if (!result) return null;

    const metadata: DocumentMetadata = { ref };

    if (result.summary_text) {
      metadata.summary = {
        summary: result.summary_text,
        model: result.summary_model!,
        prompt: {
          url: result.prompt_url!,
          selector: result.prompt_selector || undefined,
          hash: result.prompt_hash || undefined,
        },
      };
    }

    if (result.embedding_vector) {
      metadata.embedding = {
        vector: JSON.parse(result.embedding_vector),
        model: result.embedding_model!,
      };
    }

    return metadata;
  }

  setDocument(ref: DocumentRef): DocumentRef {
    const result = this.db
      .prepare<[string, string | null, string | null, number], { id: number }>(
        `
      INSERT INTO DocumentRef (url, selector, hash, timestamp)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (url, COALESCE(selector, ''), COALESCE(hash, ''))
      DO UPDATE SET hash = excluded.hash, timestamp = excluded.timestamp, summary_id = NULL, embedding_id = NULL
      RETURNING id
    `,
      )
      .get(ref.url, ref.selector || "", ref.hash || "", Date.now());

    if (!result) {
      throw new Error("Failed to insert or update DocumentRef record");
    }

    return ref;
  }

  async addSummary(ref: DocumentRef, summary: Summary): Promise<void> {
    if (!ref.hash) {
      throw new Error("Cannot add summary to DocumentRef without hash");
    }

    this.db.transaction(() => {
      const prompt = this.db
        .prepare<[string, string, string], { id: number }>(
          `
        SELECT id FROM DocumentRef
        WHERE url = ? AND COALESCE(selector, '') = COALESCE(?, '') AND COALESCE(hash, '') = COALESCE(?, '')
      `,
        )
        .get(
          summary.prompt.url,
          summary.prompt.selector || "",
          summary.prompt.hash || "",
        );

      if (!prompt) {
        throw new Error(
          `prompt not found: ${documentRefString(summary.prompt)}`,
        );
      }

      const summaryResult = this.db
        .prepare<[string, string, number], { id: number }>(
          `
        INSERT INTO Summary (summary, model, prompt_id) VALUES (?, ?, ?) RETURNING id
      `,
        )
        .get(summary.summary, summary.model, prompt.id);

      if (!summaryResult) {
        throw new Error("Failed to insert Summary record");
      }

      const updated = this.db
        .prepare<[number, string, string, string], { changes: number }>(
          `
        UPDATE DocumentRef SET summary_id = ?
        WHERE url = ? AND COALESCE(selector, '') = COALESCE(?, '') AND COALESCE(hash, '') = ?
      `,
        )
        .run(summaryResult.id, ref.url, ref.selector || "", ref.hash || "");

      if (updated.changes === 0) {
        this.db
          .prepare<[number, string, string, string, number], void>(
            `
          INSERT INTO DocumentRef (summary_id, url, selector, hash, timestamp) VALUES (?, ?, ?, ?, ?)
        `,
          )
          .run(
            summaryResult.id,
            ref.url,
            ref.selector || "",
            ref.hash || "",
            Date.now(),
          );
      }
    })();
  }

  async addEmbedding(ref: DocumentRef, embedding: Embedding): Promise<void> {
    this.db.transaction(() => {
      const docRef = this.db
        .prepare<[string, string, string], { id: number }>(
          `
        SELECT id FROM DocumentRef
        WHERE url = ? AND COALESCE(selector, '') = COALESCE(?, '') AND COALESCE(hash, '') = COALESCE(?, '')
      `,
        )
        .get(ref.url, ref.selector || "", ref.hash || "");

      if (!docRef) {
        throw new Error(`Document not found: ${documentRefString(ref)}`);
      }

      const embeddingResult = this.db
        .prepare<[string, string], { id: number }>(
          `
        INSERT INTO Embedding (vector, model) VALUES (?, ?) RETURNING id
      `,
        )
        .get(JSON.stringify(embedding.vector), embedding.model);

      if (!embeddingResult) {
        throw new Error("Failed to insert Embedding record");
      }

      this.db
        .prepare<[number, number], void>(
          `
        UPDATE DocumentRef SET embedding_id = ? WHERE id = ?
      `,
        )
        .run(embeddingResult.id, docRef.id);
    })();
  }

  close(): void {
    this.db.close();
  }
}
