import Database from "better-sqlite3";
import { DocumentMetadata, Summary, Embedding } from "./metadata.js";
import {
  ContextRef,
  DocumentRef,
  Versioned,
  ExcerptRef,
  isDocumentRef,
  urlOfRef,
  selectorOfRef,
  isVersioned,
} from "./ref.js";
import { readFile } from "node:fs/promises";

export class DatabaseHandler {
  private db: Database.Database;
  private documentHandler: DocumentHandler;
  private versionHandler: VersionHandler;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.documentHandler = new DocumentHandler(this.db);
    this.versionHandler = new VersionHandler(this.db);
  }

  get document(): DocumentHandler {
    return this.documentHandler;
  }

  get version(): VersionHandler {
    return this.versionHandler;
  }

  get excerpt(): ExcerptHandler {
    return new ExcerptHandler(this.db);
  }

  get embedding(): EmbeddingHandler {
    return new EmbeddingHandler(this.db);
  }

  get summary(): SummaryHandler {
    return new SummaryHandler(this.db);
  }

  getDocument(ref: ContextRef): DocumentMetadata | null {
    return this.db.transaction(() => {
      const url = urlOfRef(ref);
      const doc = this.document.get(url);
      if (!doc) return null;

      const summaries = this.summary.all(ref);
      const embeddings = this.embedding.all(ref);

      return {
        ref: doc,
        summaries,
        embeddings,
      };
    })();
  }

  async initializeSchema(schemaPath: string): Promise<void> {
    const schema = await readFile(schemaPath, "utf8");
    this.db.exec(schema);
  }

  close(): void {
    this.db.close();
  }
}

export class DocumentHandler {
  constructor(private db: Database.Database) {}

  get(url: string): DocumentRef | null {
    const doc = this.db
      .prepare<
        [string],
        { access?: string }
      >(`SELECT access FROM Document WHERE url = ?`)
      .get(url);
    if (!doc) return null;
    return doc.access ? { url, access: doc.access } : { url };
  }

  all(): DocumentRef[] {
    return this.db
      .prepare<[], { url: string }>("SELECT url FROM Document")
      .all()
      .map((row) => ({ url: row.url }));
  }

  add(url: string) {
    this.db
      .prepare<[string], void>(`INSERT INTO Document (url) VALUES (?)`)
      .run(url);
  }
}

export class VersionHandler {
  constructor(private db: Database.Database) {}

  get(url: string, timestamp: number): (DocumentRef & Versioned) | null {
    return this.db.transaction(() => {
      const doc = this.db
        .prepare<
          [string],
          { id: number }
        >("SELECT id FROM Document WHERE url = ?")
        .get(url);
      if (!doc) return null;
      const ver = this.db
        .prepare<
          [number, number],
          { hash: string }
        >(`SELECT hash FROM DocumentVersion WHERE document_id = ? AND timestamp = ?`)
        .get(doc.id, timestamp);
      if (!ver) return null;
      return { url, hash: ver.hash, timestamp };
    })();
  }

  // Hashes are not unique but may be used to find a particular past version.
  getAllByHash(url: string, hash: string): (DocumentRef & Versioned)[] | null {
    return this.db.transaction(() => {
      const doc = this.db
        .prepare<
          [string],
          { id: number }
        >("SELECT id FROM Document WHERE url = ?")
        .get(url);
      if (!doc) return null;
      return this.db
        .prepare<[number, string], { timestamp: number }>(
          `SELECT timestamp FROM DocumentVersion WHERE document_id = ? AND hash = ?`,
        )
        .all(doc.id, hash)
        .map(({ timestamp }) => ({ url, hash, timestamp }));
    })();
  }

  all(url: string): (DocumentRef & Versioned)[] | null {
    return this.db.transaction(() => {
      const doc = this.db
        .prepare<
          [string],
          { id: number }
        >("SELECT id FROM Document WHERE url = ?")
        .get(url);
      if (!doc) return null;
      return this.db
        .prepare<[number], { hash: string; timestamp: number }>(
          `SELECT hash, timestamp FROM DocumentVersion WHERE document_id = ? ORDER BY timestamp DESC`,
        )
        .all(doc.id)
        .map(({ hash, timestamp }) => ({ url, hash, timestamp }));
    })();
  }
}

export class ExcerptHandler {
  constructor(private db: Database.Database) {}

  get(url: string, selector: string): ExcerptRef | null {
    const result = this.db
      .prepare<[string, string], { selector: string }>(
        `SELECT e.selector
         FROM Excerpt e
         JOIN Document d ON e.document_id = d.id
         WHERE d.url = ? AND e.selector = ?`,
      )
      .get(url, selector);

    if (!result) return null;
    return { doc: { url }, selector: result.selector };
  }

  all(url: string): ExcerptRef[] {
    return this.db
      .prepare<[string], { selector: string }>(
        `SELECT selector FROM Excerpt WHERE document_url = ?`,
      )
      .all(url)
      .map((row) => ({ doc: { url }, selector: row.selector }));
  }
}

export class EmbeddingHandler {
  constructor(private db: Database.Database) {}

  all(ref: ContextRef): Embedding[] {
    const url = urlOfRef(ref);
    const selector = selectorOfRef(ref);

    type QueryResult = {
      vector: Buffer;
      model: string;
      prompt_url: string;
      prompt_hash: string;
      prompt_timestamp: number;
      created_at: number;
    };

    let where = `WHERE d.url = ? AND ex.selector = ?`;
    if (isVersioned(ref)) where += ` AND dv.timestamp = ?`;

    const query = `SELECT 
           e.vector,
           e.model,
           e.created_at,
           pd.url as prompt_url,
           pv.hash as prompt_hash,
           pv.timestamp as prompt_timestamp
         FROM Embedding e
         JOIN Excerpt ex ON ex.id = e.excerpt_id
         JOIN Document d ON d.id = ex.document_id
         JOIN DocumentVersion dv ON dv.document_id = d.id
         JOIN DocumentVersion pv ON pv.id = e.prompt
         JOIN Document pd ON pd.id = pv.document_id
         ${where}
         ORDER BY dv.timestamp DESC, e.created_at DESC`;

    const params = isVersioned(ref)
      ? [url, selector, ref.timestamp]
      : [url, selector];

    return this.db
      .prepare<[string, string], QueryResult>(query)
      .all(...params)
      .map((row) => ({
        vector: Array.from(new Float64Array(row.vector.buffer)),
        model: row.model,
        created_at: row.created_at,
        prompt: {
          url: row.prompt_url,
          hash: row.prompt_hash,
          timestamp: row.prompt_timestamp,
        },
      }));
  }
}

export class SummaryHandler {
  constructor(private db: Database.Database) {}

  all(ref: ContextRef): Summary[] {
    const url = urlOfRef(ref);
    const selector = selectorOfRef(ref);

    type QueryResult = {
      summary: string;
      model: string;
      prompt_url: string;
      prompt_hash: string;
      prompt_timestamp: number;
      created_at: number;
    };

    let where = `WHERE d.url = ? AND ex.selector = ?`;
    if (isVersioned(ref)) where.concat(` AND dv.timestamp = ?`);

    const query = `SELECT 
           s.summary,
           s.model,
           s.created_at,
           pd.url as prompt_url,
           pv.hash as prompt_hash,
           pv.timestamp as prompt_timestamp
         FROM Summary s
         JOIN Excerpt ex ON ex.id = s.excerpt_id
         JOIN Document d ON d.id = ex.document_id
         JOIN DocumentVersion dv ON dv.document_id = d.id
         JOIN DocumentVersion pv ON pv.id = s.prompt
         JOIN Document pd ON pd.id = pv.document_id
         ${where}
         ORDER BY dv.timestamp DESC, s.created_at DESC`;

    return this.db
      .prepare<[string, string?], QueryResult>(query)
      .all(url, selector)
      .map((row) => ({
        summary: row.summary,
        model: row.model,
        created_at: row.created_at,
        prompt: {
          url: row.prompt_url,
          hash: row.prompt_hash,
          timestamp: row.prompt_timestamp,
        },
      }));
  }

  add(ref: ContextRef, summary: Summary) {
    const url = urlOfRef(ref);
    const selector = selectorOfRef(ref);

    this.db.transaction(() => {
      // Get or create document
      let doc = this.db
        .prepare<
          [string],
          { id: number }
        >(`SELECT id FROM Document WHERE url = ?`)
        .get(url);

      if (!doc) {
        this.db
          .prepare<[string], void>(`INSERT INTO Document (url) VALUES (?)`)
          .run(url);
        doc = this.db
          .prepare<
            [string],
            { id: number }
          >(`SELECT id FROM Document WHERE url = ?`)
          .get(url);
      }

      // Get or create excerpt
      let excerpt = this.db
        .prepare<
          [number, string],
          { id: number }
        >(`SELECT id FROM Excerpt WHERE document_id = ? AND selector = ?`)
        .get(doc!.id, selector);

      if (!excerpt) {
        this.db
          .prepare<
            [number, string],
            void
          >(`INSERT INTO Excerpt (document_id, selector) VALUES (?, ?)`)
          .run(doc!.id, selector);
        excerpt = this.db
          .prepare<
            [number, string],
            { id: number }
          >(`SELECT id FROM Excerpt WHERE document_id = ? AND selector = ?`)
          .get(doc!.id, selector);
      }

      // Get prompt document version
      const promptDoc = this.db
        .prepare<
          [string],
          { id: number }
        >(`SELECT id FROM Document WHERE url = ?`)
        .get(summary.prompt.url);

      if (!promptDoc) {
        throw new Error(`Prompt document not found: ${summary.prompt.url}`);
      }

      const promptVer = this.db
        .prepare<[number, number], { id: number }>(
          `SELECT id FROM DocumentVersion 
           WHERE document_id = ? AND timestamp = ?`,
        )
        .get(promptDoc.id, summary.prompt.timestamp);

      if (!promptVer) {
        throw new Error(
          `Prompt version not found: ${summary.prompt.url}@${summary.prompt.timestamp}`,
        );
      }

      // Insert summary
      this.db
        .prepare<[number, string, string, number], void>(
          `INSERT INTO Summary (excerpt_id, summary, model, prompt)
           VALUES (?, ?, ?, ?)`,
        )
        .run(excerpt!.id, summary.summary, summary.model, promptVer.id);
    })();
  }

  delete(url: string, selector: string = "") {}
}
