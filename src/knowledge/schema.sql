-- KnowledgeBase Schema
-- Core components:
-- 1. Document: Reference to source content (URL/file)
-- 2. DocumentVersion: Historical versions of documents
-- 3. Excerpt: Meaningful segments of content
-- 4. Embedding: Vector representation of excerpts
--    To make embeddings useful, they must first be altered to match the intent of the search.
--    Usually this means altering them into a question answered by the excerpt.
-- 5. Summary: Text descriptions of excerpts

-- Documents referenced by URL (including local files)
CREATE TABLE IF NOT EXISTS Document (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL,
    access TEXT, -- Access instructions, if needed
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

-- Document versions track content changes
CREATE TABLE IF NOT EXISTS DocumentVersion (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER NOT NULL,
    hash TEXT NOT NULL,  -- Empty string indicates deletion
    timestamp INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    FOREIGN KEY (document_id) REFERENCES Document(id) ON DELETE CASCADE,
    UNIQUE(document_id, timestamp)
);
CREATE INDEX IF NOT EXISTS idx_document_version_document_id ON DocumentVersion(document_id);
CREATE INDEX IF NOT EXISTS idx_document_version_document_id_timestamp ON DocumentVersion(document_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_document_version_hash ON DocumentVersion(hash);

-- Excerpts are meaningful segments of documents
CREATE TABLE IF NOT EXISTS Excerpt (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version_id INTEGER NOT NULL,
    selector TEXT NOT NULL, -- Empty selector refers to entire document
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    FOREIGN KEY (version_id) REFERENCES DocumentVersion(id) ON DELETE CASCADE,
    UNIQUE(document_id, selector)
);
CREATE INDEX IF NOT EXISTS idx_excerpt_document_id ON Excerpt(document_id);
CREATE INDEX IF NOT EXISTS idx_excerpt_document_id_selector ON Excerpt(document_id, selector);

-- Embeddings store vector representations of excerpts
CREATE TABLE IF NOT EXISTS Embedding (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    excerpt_id INTEGER NOT NULL,
    vector BLOB NOT NULL,
    model TEXT NOT NULL,
    prompt INTEGER NOT NULL, -- References prompt used for embedding
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    FOREIGN KEY (excerpt_id) REFERENCES Excerpt(id) ON DELETE CASCADE,
    FOREIGN KEY (prompt) REFERENCES Excerpt(id), -- Do not delete on cascade
);
CREATE INDEX IF NOT EXISTS idx_embedding_excerpt_id ON Embedding(excerpt_id);

-- Summaries provide text descriptions of excerpts
CREATE TABLE IF NOT EXISTS Summary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    excerpt_id INTEGER NOT NULL,
    summary TEXT NOT NULL,
    model TEXT NOT NULL,
    prompt INTEGER NOT NULL, -- References prompt used for summary
    created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    FOREIGN KEY (excerpt_id) REFERENCES Excerpt(id) ON DELETE CASCADE,
    FOREIGN KEY (prompt) REFERENCES Excerpt(id) -- Do not delete on cascade
);
CREATE INDEX IF NOT EXISTS idx_summary_excerpt_id ON Summary(excerpt_id);
