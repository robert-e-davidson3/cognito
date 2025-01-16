import Database from "better-sqlite3";
import { DocumentMetadata } from "./metadata.js";
import { ContextRef, DocumentRef, contextRefString } from "./ref.js";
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

  getDocument(ref: ContextRef): DocumentMetadata | null {
    const doc = this.db
      .prepare<
        [string, string],
        { id: number; created_at: number }
      >(`SELECT id, created_at FROM Document WHERE url = ? AND selector = ?`)
      .get(ref.url, ref.selector || "");

    if (!doc) return null;

    // If a specific version is requested (hash provided)
    if (ref.hash) {
      const version = this.db
        .prepare<
          [number, string],
          { timestamp: number }
        >(`SELECT timestamp FROM DocumentVersion WHERE document_id = ? AND hash = ?`)
        .get(doc.id, ref.hash);

      if (!version) return null;

      // Get latest summary and embedding for this hash
      const summary = this.getLatestSummary(ref.hash);
      const embedding = this.getLatestEmbedding(ref.hash);

      return {
        ref: {
          url: ref.url,
          selector: ref.selector || "",
          hash: ref.hash,
          timestampUnixMs: version.timestamp,
        },
        summary,
        embedding,
      };
    }

    // Otherwise, get latest version
    const version = this.db
      .prepare<[number], { hash: string; timestamp: number }>(
        `SELECT hash, timestamp FROM DocumentVersion 
         WHERE document_id = ? 
         ORDER BY timestamp DESC LIMIT 1`,
      )
      .get(doc.id);

    if (!version) {
      // Document exists but has no versions - should not happen
      throw new Error(`Document ${documentRefString(ref)} has no versions`);
    }

    // Get latest summary and embedding for this hash
    const summary = this.getLatestSummary(version.hash);
    const embedding = this.getLatestEmbedding(version.hash);

    return {
      ref: {
        url: ref.url,
        selector: ref.selector || "",
        hash: version.hash,
        timestampUnixMs: version.timestamp,
      },
      summary,
      embedding,
    };
  }

  private getLatestSummary(hash: string): Summary | undefined {
    type QueryResult = {
      summary: string;
      model: string;
      document_id: number;
      prompt_hash: string;
      prompt_url: string;
      prompt_selector: string;
      prompt_timestamp: number;
    };

    const result = this.db
      .prepare<[string], QueryResult>(
        `SELECT 
           s.summary,
           s.model,
           d.id as document_id,
           dv.hash as prompt_hash,
           d.url as prompt_url,
           d.selector as prompt_selector,
           dv.timestamp as prompt_timestamp
         FROM Summary s
         JOIN DocumentVersion dv ON s.prompt_version_id = dv.id
         JOIN Document d ON dv.document_id = d.id
         WHERE s.hash = ? 
         ORDER BY s.created_at DESC 
         LIMIT 1`,
      )
      .get(hash);

    if (!result) return undefined;

    return {
      summary: result.summary,
      model: result.model,
      prompt: {
        url: result.prompt_url,
        selector: result.prompt_selector || undefined,
        hash: result.prompt_hash,
        timestampUnixMs: result.prompt_timestamp,
      },
    };
  }

  private getLatestEmbedding(hash: string): Embedding | undefined {
    const result = this.db
      .prepare<[string], { vector: Buffer; model: string }>(
        `SELECT vector, model 
         FROM Embedding 
         WHERE hash = ? 
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(hash);

    if (!result) return undefined;

    return {
      vector: JSON.parse(result.vector.toString()),
      model: result.model,
    };
  }

  setDocument(ref: DocumentRef): DocumentRef {
    const tx = this.db.transaction(() => {
      // Get or create document record
      let doc = this.db
        .prepare<
          [string, string],
          { id: number }
        >(`SELECT id FROM Document WHERE url = ? AND selector = ?`)
        .get(ref.url, ref.selector || "");

      if (!doc) {
        const result = this.db
          .prepare<
            [string, string],
            { id: number }
          >(`INSERT INTO Document (url, selector) VALUES (?, ?) RETURNING id`)
          .get(ref.url, ref.selector || "");
        if (!result) throw new Error("Failed to insert Document record");
        doc = result;
      }

      let version = this.db
        .prepare<
          [number, string, string],
          { timestamp: number }
        >(`SELECT timestamp FROM DocumentVersion WHERE document_id = ? AND selector = ? AND hash = ?`)
        .get(doc.id, ref.selector || "", ref.hash || "");
      if (!version) {
        version = this.db
          .prepare<[number, string], { timestamp: number }>(
            `INSERT INTO DocumentVersion (document_id, hash) 
           VALUES (?, ?) 
           RETURNING timestamp`,
          )
          .get(doc.id, ref.hash || "");
      }
      if (!version) throw new Error("Failed to insert DocumentVersion record");

      return {
        url: ref.url,
        selector: ref.selector || "",
        hash: ref.hash || "",
        timestampUnixMs: version.timestamp,
      };
    });

    return tx();
  }

  private getDocumentVersion(ref: DocumentRef): number {
    if (!ref.hash) {
      throw new Error("Document reference must include hash");
    }

    const version = this.db
      .prepare<[string, string, string], { version_id: number }>(
        `SELECT dv.id as version_id
         FROM DocumentVersion dv
         JOIN Document d ON dv.document_id = d.id
         WHERE d.url = ? 
         AND d.selector = ?
         AND dv.hash = ?`,
      )
      .get(ref.url, ref.selector || "", ref.hash);

    if (!version) {
      throw new Error(
        `Version not found for document ${documentRefString(ref)}`,
      );
    }

    return version.version_id;
  }

  addSummary(ref: DocumentRef, summary: Summary): void {
    if (!ref.hash) {
      throw new Error("Cannot add summary without document hash");
    }

    // Ensure we have the prompt version in our database
    const promptVersionId = this.getDocumentVersion(summary.prompt);

    this.db
      .prepare<[string, string, string, number], void>(
        `INSERT INTO Summary (hash, summary, model, prompt_version_id)
         VALUES (?, ?, ?, ?)`,
      )
      .run(ref.hash, summary.summary, summary.model, promptVersionId);
  }

  addEmbedding(ref: DocumentRef, embedding: Embedding): void {
    if (!ref.hash) {
      throw new Error("Cannot add embedding without document hash");
    }

    this.db
      .prepare<[string, string, string], void>(
        `INSERT INTO Embedding (hash, vector, model)
         VALUES (?, ?, ?)`,
      )
      .run(ref.hash, JSON.stringify(embedding.vector), embedding.model);
  }

  getHistory(ref: DocumentRef): DocumentRef[] {
    const doc = this.db
      .prepare<
        [string, string],
        { id: number }
      >(`SELECT id FROM Document WHERE url = ? AND selector = ?`)
      .get(ref.url, ref.selector || "");

    if (!doc) return [];

    const versions = this.db
      .prepare<[number], { hash: string; timestamp: number }>(
        `SELECT hash, timestamp 
         FROM DocumentVersion 
         WHERE document_id = ? 
         ORDER BY timestamp DESC`,
      )
      .all(doc.id);

    return versions.map((v) => ({
      url: ref.url,
      selector: ref.selector || "",
      hash: v.hash,
      timestampUnixMs: v.timestamp,
    }));
  }

  close(): void {
    this.db.close();
  }
}
