-- Documents table tracks the existence of documents
CREATE TABLE IF NOT EXISTS Document (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL,
    selector TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    UNIQUE(url, selector)
);

-- Document versions (including deletions)
CREATE TABLE IF NOT EXISTS DocumentVersion (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER NOT NULL,
    hash TEXT NOT NULL DEFAULT '',  -- Empty string means document was deleted
    timestamp INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    FOREIGN KEY (document_id) REFERENCES Document(id),
    UNIQUE(document_id, timestamp)
);

-- Summaries are tied to specific content hashes
CREATE TABLE IF NOT EXISTS Summary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hash TEXT NOT NULL,
    summary TEXT NOT NULL,
    model TEXT NOT NULL,
    prompt_version_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    FOREIGN KEY (prompt_version_id) REFERENCES DocumentVersion(id)
);

-- Embeddings are tied to specific content hashes
CREATE TABLE IF NOT EXISTS Embedding (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hash TEXT NOT NULL,
    vector BLOB NOT NULL,
    model TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

-- Indices for efficient lookups
CREATE INDEX IF NOT EXISTS idx_document_url_selector ON Document(url, selector);
CREATE INDEX IF NOT EXISTS idx_document_version_document_id_timestamp ON DocumentVersion(document_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_document_version_hash ON DocumentVersion(hash);
CREATE INDEX IF NOT EXISTS idx_summary_hash_created_at ON Summary(hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_embedding_hash_created_at ON Embedding(hash, created_at DESC);
