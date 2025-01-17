import Database from "better-sqlite3";
import { DocumentMetadata, Summary, Embedding } from "./metadata.js";
import {
  ContextRef,
  DocumentRef,
  Versioned,
  ExcerptRef,
  urlOfRef,
  selectorOfRef,
  isExcerptRef,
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
      .prepare<[], { url: string; access?: string }>(
        "SELECT url, access FROM Document",
      )
      .all()
      .map((row) =>
        row.access ? { url: row.url, access: row.access } : { url: row.url },
      );
  }

  add(url: string, access?: string) {
    this.db
      .prepare<
        [string, string | null],
        void
      >(`INSERT INTO Document (url, access) VALUES (?, ?)`)
      .run(url, access || null);
  }
}

export class VersionHandler {
  constructor(private db: Database.Database) {}

  get(url: string, timestamp: number): (DocumentRef & Versioned) | null {
    return this.db.transaction(() => {
      const result = this.db
        .prepare<[string, number], { hash: string; timestamp: number }>(
          `SELECT v.hash, v.timestamp 
           FROM Document d
           JOIN DocumentVersion v ON v.document_id = d.id
           WHERE d.url = ? AND v.timestamp = ?`,
        )
        .get(url, timestamp);

      if (!result) return null;
      return { url, hash: result.hash, timestamp: result.timestamp };
    })();
  }

  getAllByHash(url: string, hash: string): (DocumentRef & Versioned)[] {
    return this.db.transaction(() => {
      const results = this.db
        .prepare<[string, string], { timestamp: number }>(
          `SELECT v.timestamp
           FROM Document d
           JOIN DocumentVersion v ON v.document_id = d.id
           WHERE d.url = ? AND v.hash = ?`,
        )
        .all(url, hash);

      return results.map(({ timestamp }) => ({ url, hash, timestamp }));
    })();
  }

  all(url: string): (DocumentRef & Versioned)[] {
    return this.db.transaction(() => {
      return this.db
        .prepare<[string], { hash: string; timestamp: number }>(
          `SELECT v.hash, v.timestamp
           FROM Document d
           JOIN DocumentVersion v ON v.document_id = d.id
           WHERE d.url = ?
           ORDER BY v.timestamp DESC`,
        )
        .all(url)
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
         FROM Document d
         JOIN DocumentVersion v ON v.document_id = d.id
         JOIN Excerpt e ON e.version_id = v.id
         WHERE d.url = ? AND e.selector = ?`,
      )
      .get(url, selector);

    if (!result) return null;
    return { doc: { url }, selector: result.selector };
  }

  all(url: string): ExcerptRef[] {
    return this.db
      .prepare<[string], { selector: string }>(
        `SELECT DISTINCT e.selector
         FROM Document d
         JOIN DocumentVersion v ON v.document_id = d.id
         JOIN Excerpt e ON e.version_id = v.id
         WHERE d.url = ?`,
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

    let query = `
      SELECT 
        e.vector,
        e.model,
        e.created_at,
        pd.url as prompt_url,
        pv.hash as prompt_hash,
        pv.timestamp as prompt_timestamp
      FROM Document d
      JOIN DocumentVersion dv ON dv.document_id = d.id
      JOIN Excerpt ex ON ex.version_id = dv.id
      JOIN Embedding e ON e.excerpt_id = ex.id
      JOIN DocumentVersion pv ON pv.id = e.prompt
      JOIN Document pd ON pd.id = pv.document_id
      WHERE d.url = ? AND ex.selector = ?`;

    if (isVersioned(ref)) {
      query += ` AND dv.timestamp = ?`;
    }
    query += ` ORDER BY dv.timestamp DESC, e.created_at DESC`;

    const params: (string | number)[] = [url, selector];
    if (isVersioned(ref)) {
      params.push(ref.timestamp);
    }

    const rows = this.db
      .prepare<typeof params, QueryResult>(query)
      .all(...params);

    return rows.map((row) => ({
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

  add(ref: ContextRef, embedding: Embedding) {
    const url = urlOfRef(ref);
    const selector = selectorOfRef(ref);

    this.db.transaction(() => {
      const result = this.db
        .prepare<
          [string, number, string, string],
          { excerpt_id: number; prompt_id: number }
        >(
          `SELECT e.id as excerpt_id, pv.id as prompt_id
           FROM Document d
           JOIN DocumentVersion dv ON dv.document_id = d.id
           JOIN Excerpt e ON e.version_id = dv.id
           JOIN Document pd ON pd.url = ?
           JOIN DocumentVersion pv ON pv.document_id = pd.id AND pv.timestamp = ?
           WHERE d.url = ? AND e.selector = ?`,
        )
        .get(embedding.prompt.url, embedding.prompt.timestamp, url, selector);

      if (!result) {
        throw new Error(
          `Document, excerpt, or prompt version not found for embedding`,
        );
      }

      this.db
        .prepare<[number, Buffer, string, number], void>(
          `INSERT INTO Embedding (excerpt_id, vector, model, prompt)
           VALUES (?, ?, ?, ?)`,
        )
        .run(
          result.excerpt_id,
          Buffer.from(new Float64Array(embedding.vector).buffer),
          embedding.model,
          result.prompt_id,
        );
    })();
  }

  delete(ref: ContextRef, embedding: Embedding) {
    const url = urlOfRef(ref);
    const selector = selectorOfRef(ref);

    this.db.transaction(() => {
      let query = `
        DELETE e
        FROM Embedding e
        JOIN Excerpt ex ON e.excerpt_id = ex.id
        JOIN DocumentVersion dv ON ex.version_id = dv.id
        JOIN Document d ON dv.document_id = d.id
        JOIN DocumentVersion pv ON e.prompt = pv.id
        WHERE d.url = ? 
        AND ex.selector = ?
        AND e.model = ?
        AND pv.timestamp = ?`;

      const params: (string | number)[] = [
        url,
        selector,
        embedding.model,
        embedding.prompt.timestamp,
      ];

      if (isVersioned(ref)) {
        query += ` AND dv.timestamp = ?`;
        params.push(ref.timestamp);
      }

      this.db.prepare(query).run(...params);
    })();
  }

  deleteAll(ref: ContextRef) {
    const url = urlOfRef(ref);

    this.db.transaction(() => {
      let query = `
        DELETE e
        FROM Embedding e
        JOIN Excerpt ex ON e.excerpt_id = ex.id
        JOIN DocumentVersion dv ON ex.version_id = dv.id
        JOIN Document d ON dv.document_id = d.id
        WHERE d.url = ?`;

      const params: (string | number)[] = [url];

      if (isExcerptRef(ref)) {
        // ExcerptRef: Delete embeddings for specific excerpt across versions (or specific version)
        query += ` AND ex.selector = ?`;
        params.push(ref.selector);
        if (isVersioned(ref.doc)) {
          query += ` AND dv.timestamp = ?`;
          params.push(ref.doc.timestamp);
        }
      } else if (isVersioned(ref)) {
        // Versioned DocumentRef: Delete embeddings for all excerpts of specific version
        query += ` AND dv.timestamp = ?`;
        params.push(ref.timestamp);
      }
      // else: Unversioned DocumentRef - delete all embeddings for all versions (no additional WHERE clauses)

      this.db.prepare(query).run(...params);
    })();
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

    let query = `
      SELECT 
        s.summary,
        s.model,
        s.created_at,
        pd.url as prompt_url,
        pv.hash as prompt_hash,
        pv.timestamp as prompt_timestamp
      FROM Document d
      JOIN DocumentVersion dv ON dv.document_id = d.id
      JOIN Excerpt e ON e.version_id = dv.id
      JOIN Summary s ON s.excerpt_id = e.id
      JOIN DocumentVersion pv ON pv.id = s.prompt
      JOIN Document pd ON pd.id = pv.document_id
      WHERE d.url = ? AND e.selector = ?`;

    if (isVersioned(ref)) {
      query += ` AND dv.timestamp = ?`;
    }
    query += ` ORDER BY dv.timestamp DESC, s.created_at DESC`;

    const params: (string | number)[] = [url, selector];
    if (isVersioned(ref)) {
      params.push(ref.timestamp);
    }

    const rows = this.db
      .prepare<typeof params, QueryResult>(query)
      .all(...params);

    return rows.map((row) => ({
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
      const result = this.db
        .prepare<
          [string, number, string, string],
          { excerpt_id: number; prompt_id: number }
        >(
          `SELECT e.id as excerpt_id, pv.id as prompt_id
           FROM Document d
           JOIN DocumentVersion dv ON dv.document_id = d.id
           JOIN Excerpt e ON e.version_id = dv.id
           JOIN Document pd ON pd.url = ?
           JOIN DocumentVersion pv ON pv.document_id = pd.id AND pv.timestamp = ?
           WHERE d.url = ? AND e.selector = ?`,
        )
        .get(summary.prompt.url, summary.prompt.timestamp, url, selector);

      if (!result) {
        throw new Error(
          `Document, excerpt, or prompt version not found for summary`,
        );
      }

      this.db
        .prepare<[number, string, string, number], void>(
          `INSERT INTO Summary (excerpt_id, summary, model, prompt)
           VALUES (?, ?, ?, ?)`,
        )
        .run(
          result.excerpt_id,
          summary.summary,
          summary.model,
          result.prompt_id,
        );
    })();
  }

  delete(ref: ContextRef, summary: Summary) {
    const url = urlOfRef(ref);
    const selector = selectorOfRef(ref);

    this.db.transaction(() => {
      let query = `
        DELETE s
        FROM Summary s
        JOIN Excerpt ex ON s.excerpt_id = ex.id
        JOIN DocumentVersion dv ON ex.version_id = dv.id
        JOIN Document d ON dv.document_id = d.id
        JOIN DocumentVersion pv ON s.prompt = pv.id
        WHERE d.url = ? 
        AND ex.selector = ?
        AND s.model = ?
        AND pv.timestamp = ?`;

      const params: (string | number)[] = [
        url,
        selector,
        summary.model,
        summary.prompt.timestamp,
      ];

      if (isVersioned(ref)) {
        query += ` AND dv.timestamp = ?`;
        params.push(ref.timestamp);
      }

      this.db.prepare(query).run(...params);
    })();
  }

  // Behavior depends on the type of ref:
  // - Unversioned DocumentRef: Delete all summaries for all versions
  // - Versioned DocumentRef: Delete all summaries for version
  // - ExcerptREf with versioned doc: Delete all summaries for specific excerpt for that version
  // - ExcerptRef with unversioned doc: Delete all summaries for specific excerpt across all versions
  deleteAll(ref: ContextRef) {
    const url = urlOfRef(ref);

    this.db.transaction(() => {
      let query = `
        DELETE s
        FROM Summary s
        JOIN Excerpt ex ON s.excerpt_id = ex.id
        JOIN DocumentVersion dv ON ex.version_id = dv.id
        JOIN Document d ON dv.document_id = d.id
        WHERE d.url = ?`;

      const params: (string | number)[] = [url];

      if (isExcerptRef(ref)) {
        query += ` AND ex.selector = ?`;
        params.push(ref.selector);
      }
      if (isVersioned(ref)) {
        query += ` AND dv.timestamp = ?`;
        params.push(ref.timestamp);
      }

      this.db.prepare(query).run(...params);
    })();
  }
}
