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
  isDocumentRef,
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

  setDocument(ref: ContextRef) {
    this.db.transaction(() => {
      const docRef = isDocumentRef(ref) ? ref : ref.doc;
      // add Document
      if (!this.document.get(urlOfRef(docRef))) this.document.add(docRef);
      // add DocumentVersion
      if (isVersioned(docRef) && !this.version.has(docRef))
        this.version.add(docRef);
      // add Excerpt
      if (isExcerptRef(ref)) this.excerpt.add(ref);
      else {
        const emptyExcerpt: ExcerptRef = {
          doc: ref,
          selector: "",
        };
        if (!this.excerpt.get(emptyExcerpt)) this.excerpt.add(emptyExcerpt);
      }
    })();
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

  add(ref: DocumentRef) {
    this.db
      .prepare<
        [string, string | null],
        void
      >(`INSERT INTO Document (url, access) VALUES (?, ?)`)
      .run(ref.url, ref.access || null);
  }
}

export class VersionHandler {
  constructor(private db: Database.Database) {}

  has(ref: DocumentRef & Versioned): boolean {
    return (
      this.db
        .prepare<[string, number], { id: number }>(
          `SELECT v.id
         FROM Document d
         JOIN DocumentVersion v ON v.document_id = d.id
         WHERE d.url = ? AND v.timestamp = ?`,
        )
        .get(ref.url, ref.timestamp) !== undefined
    );
  }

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

  add(ref: DocumentRef & Versioned) {
    this.db
      .prepare<[string, number, string], void>(
        `INSERT INTO DocumentVersion (document_id, hash, timestamp)
         SELECT id, ?, ?
         FROM Document
         WHERE url = ?`,
      )
      .run(ref.hash, ref.timestamp, ref.url);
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

  add(ref: ExcerptRef) {
    this.db.transaction(() => {
      const url = ref.doc.url;
      const timestamp = isVersioned(ref.doc)
        ? ref.doc.timestamp
        : this.db
            .prepare<[string], { timestamp: number }>(
              `SELECT timestamp 
           FROM Document d
           JOIN DocumentVersion v ON v.document_id = d.id
           WHERE d.url = ?
           ORDER BY v.timestamp DESC
           LIMIT 1`,
            )
            .get(url)?.timestamp;

      if (!timestamp) {
        throw new Error(`No version found for document: ${url}`);
      }

      this.db
        .prepare<[string, string, number], void>(
          `INSERT INTO Excerpt (version_id, selector)
           SELECT v.id, ?
           FROM Document d
           JOIN DocumentVersion v ON v.document_id = d.id
           WHERE d.url = ? AND v.timestamp = ?`,
        )
        .run(ref.selector, url, timestamp);
    })();
  }

  get(ref: ExcerptRef): ExcerptRef | null {
    const result = this.db
      .prepare<[string, string], { selector: string; access?: string }>(
        `SELECT e.selector, d.access
         FROM Document d
         JOIN DocumentVersion v ON v.document_id = d.id
         JOIN Excerpt e ON e.version_id = v.id
         WHERE d.url = ? AND e.selector = ?`,
      )
      .get(ref.doc.url, ref.selector);

    if (!result) return null;
    const fullRef: ExcerptRef = {
      doc: { url: ref.doc.url },
      selector: result.selector,
    };
    if (result.access) fullRef.doc.access = result.access;
    return fullRef;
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

// Abstract base handler for both Summary and Embedding
abstract class BaseAnalysisHandler<
  T extends { model: string; prompt: DocumentRef & Versioned },
> {
  constructor(
    protected db: Database.Database,
    private table: string,
    private dataField: string,
  ) {}

  all(ref: ContextRef): T[] {
    const url = urlOfRef(ref);
    const selector = selectorOfRef(ref);

    let query = `
      SELECT 
        a.${this.dataField},
        a.model,
        a.created_at,
        pd.url as prompt_url,
        pv.hash as prompt_hash,
        pv.timestamp as prompt_timestamp
      FROM Document d
      JOIN DocumentVersion dv ON dv.document_id = d.id
      JOIN Excerpt ex ON ex.version_id = dv.id
      JOIN ${this.table} a ON a.excerpt_id = ex.id
      JOIN DocumentVersion pv ON pv.id = a.prompt
      JOIN Document pd ON pd.id = pv.document_id
      WHERE d.url = ? AND ex.selector = ?`;

    if (isVersioned(ref)) {
      query += ` AND dv.timestamp = ?`;
    }
    query += ` ORDER BY dv.timestamp DESC, a.created_at DESC`;

    const params: (string | number)[] = [url, selector];
    if (isVersioned(ref)) {
      params.push(ref.timestamp);
    }

    const rows = this.db.prepare<typeof params, any>(query).all(...params);
    return this.mapRows(rows);
  }

  add(ref: ContextRef, data: T) {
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
        .get(data.prompt.url, data.prompt.timestamp, url, selector);

      if (!result) {
        throw new Error(`Document, excerpt, or prompt version not found`);
      }

      this.insertData(result.excerpt_id, data, result.prompt_id);
    })();
  }

  delete(ref: ContextRef, data: T) {
    const url = urlOfRef(ref);
    const selector = selectorOfRef(ref);

    this.db.transaction(() => {
      let query = `
        DELETE a
        FROM ${this.table} a
        JOIN Excerpt ex ON a.excerpt_id = ex.id
        JOIN DocumentVersion dv ON ex.version_id = dv.id
        JOIN Document d ON dv.document_id = d.id
        JOIN DocumentVersion pv ON a.prompt = pv.id
        WHERE d.url = ? 
        AND ex.selector = ?
        AND a.model = ?
        AND pv.timestamp = ?`;

      const params: (string | number)[] = [
        url,
        selector,
        data.model,
        data.prompt.timestamp,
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
        DELETE a
        FROM ${this.table} a
        JOIN Excerpt ex ON a.excerpt_id = ex.id
        JOIN DocumentVersion dv ON ex.version_id = dv.id
        JOIN Document d ON dv.document_id = d.id
        WHERE d.url = ?`;

      const params: (string | number)[] = [url];

      if (isExcerptRef(ref)) {
        query += ` AND ex.selector = ?`;
        params.push(ref.selector);
        if (isVersioned(ref.doc)) {
          query += ` AND dv.timestamp = ?`;
          params.push(ref.doc.timestamp);
        }
      } else if (isVersioned(ref)) {
        query += ` AND dv.timestamp = ?`;
        params.push(ref.timestamp);
      }

      this.db.prepare(query).run(...params);
    })();
  }

  protected abstract mapRows(rows: any[]): T[];
  protected abstract insertData(
    excerptId: number,
    data: T,
    promptId: number,
  ): void;
}

export class EmbeddingHandler extends BaseAnalysisHandler<Embedding> {
  constructor(db: Database.Database) {
    super(db, "Embedding", "vector");
  }

  protected mapRows(rows: any[]): Embedding[] {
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

  protected insertData(
    excerptId: number,
    data: Embedding,
    promptId: number,
  ): void {
    this.db
      .prepare<[number, Buffer, string, number], void>(
        `INSERT INTO Embedding (excerpt_id, vector, model, prompt)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        excerptId,
        Buffer.from(new Float64Array(data.vector).buffer),
        data.model,
        promptId,
      );
  }
}

export class SummaryHandler extends BaseAnalysisHandler<Summary> {
  constructor(db: Database.Database) {
    super(db, "Summary", "summary");
  }

  protected mapRows(rows: any[]): Summary[] {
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

  protected insertData(
    excerptId: number,
    data: Summary,
    promptId: number,
  ): void {
    this.db
      .prepare<[number, string, string, number], void>(
        `INSERT INTO Summary (excerpt_id, summary, model, prompt)
         VALUES (?, ?, ?, ?)`,
      )
      .run(excerptId, data.summary, data.model, promptId);
  }
}
