import Database from "better-sqlite3";
import { DocumentRef, isExcerptRef, isVersionRef } from "./version.js";
import { Summary, Embedding } from "./types.js";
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
      prompt_text: string | null;
      prompt_source_url: string | null;
      prompt_source_hash: string | null;
      embedding_vector: string | null;
      embedding_model: string | null;
    }

    const stmt = this.db.prepare<[string, string, string], QueryResult>(`
            SELECT 
                d.id,
                d.url,
                d.selector,
                d.hash,
                d.timestamp,
                s.summary as summary_text,
                s.model as summary_model,
                p.prompt as prompt_text,
                p.source_url as prompt_source_url,
                p.source_hash as prompt_source_hash,
                e.vector as embedding_vector,
                e.model as embedding_model
            FROM DocumentRef d
            LEFT JOIN Summary s ON d.summary_id = s.id
            LEFT JOIN Prompt p ON s.prompt_id = p.id
            LEFT JOIN Embedding e ON d.embedding_id = e.id
            WHERE d.url = ? 
            AND COALESCE(d.selector, '') = COALESCE(?, '')
            AND COALESCE(d.hash, '') = COALESCE(?, '')
        `);

    const result = stmt.get(
      ref.url,
      isExcerptRef(ref) ? ref.selector : "",
      isVersionRef(ref) ? ref.hash : "",
    );

    if (!result) return null;

    const metadata: DocumentMetadata = {
      id: result.id,
      url: result.url,
      selector: result.selector || undefined,
      hash: result.hash || undefined,
      timestamp: result.timestamp,
    };

    if (result.summary_text) {
      metadata.summary = {
        summary: result.summary_text,
        model: result.summary_model!,
        prompt: {
          prompt: result.prompt_text!,
          source_url: result.prompt_source_url!,
          source_hash: result.prompt_source_hash!,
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

  setDocument(ref: DocumentRef, hash: string | null): number {
    const stmt = this.db.prepare<
      [string, string | null, string | null, number],
      { id: number }
    >(`
            INSERT INTO DocumentRef (url, selector, hash, timestamp)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (url, COALESCE(selector, ''), COALESCE(hash, ''))
            DO UPDATE SET 
                hash = excluded.hash,
                timestamp = excluded.timestamp,
                summary_id = NULL,
                embedding_id = NULL
            RETURNING id
        `);

    const result = stmt.get(
      ref.url,
      isExcerptRef(ref) ? ref.selector : null,
      hash,
      Date.now(),
    );
    if (!result) {
      throw new Error("Failed to insert or update DocumentRef record");
    }

    return result.id;
  }

  async addSummary(docId: number, summary: Summary): Promise<void> {
    const promptStmt = this.db.prepare<
      [string, string, string],
      { id: number }
    >(`
            INSERT INTO Prompt (prompt, source_url, source_hash)
            VALUES (?, ?, ?)
            RETURNING id
        `);

    const summaryStmt = this.db.prepare<
      [string, string, number],
      { id: number }
    >(`
            INSERT INTO Summary (summary, model, prompt_id)
            VALUES (?, ?, ?)
            RETURNING id
        `);

    const updateDocStmt = this.db.prepare<[number, number], void>(`
            UPDATE DocumentRef 
            SET summary_id = ? 
            WHERE id = ?
        `);

    this.db.transaction(() => {
      const promptResult = promptStmt.get(
        summary.prompt.prompt,
        summary.prompt.source_url,
        summary.prompt.source_hash,
      );
      if (!promptResult) {
        throw new Error("Failed to insert Prompt record");
      }

      const summaryResult = summaryStmt.get(
        summary.summary,
        summary.model,
        promptResult.id,
      );
      if (!summaryResult) {
        throw new Error("Failed to insert Summary record");
      }

      updateDocStmt.run(summaryResult.id, docId);
    })();
  }

  async addEmbedding(docId: number, embedding: Embedding): Promise<void> {
    const stmt = this.db.prepare<[string, string], { id: number }>(`
            INSERT INTO Embedding (vector, model)
            VALUES (?, ?)
            RETURNING id
        `);

    const updateStmt = this.db.prepare<[number, number], void>(`
            UPDATE DocumentRef 
            SET embedding_id = ? 
            WHERE id = ?
        `);

    this.db.transaction(() => {
      const result = stmt.get(
        JSON.stringify(embedding.vector),
        embedding.model,
      );
      if (!result) {
        throw new Error("Failed to insert Embedding record");
      }

      updateStmt.run(result.id, docId);
    })();
  }

  close(): void {
    this.db.close();
  }
}

export interface DocumentMetadata {
  id: number;
  url: string;
  selector?: string;
  hash?: string;
  timestamp: number;
  summary?: Summary;
  embedding?: Embedding;
}
