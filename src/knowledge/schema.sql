CREATE TABLE IF NOT EXISTS DocumentRef (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL,
    selector TEXT,
    hash TEXT,
    timestamp INTEGER NOT NULL,
    summary_id INTEGER UNIQUE,
    embedding_id INTEGER UNIQUE,
    UNIQUE(url, COALESCE(selector, ''), COALESCE(hash, '')),
    FOREIGN KEY (summary_id) REFERENCES Summary(id),
    FOREIGN KEY (embedding_id) REFERENCES Embedding(id)
);

CREATE INDEX IF NOT EXISTS idx_document_ref_url 
ON DocumentRef(url);

CREATE INDEX IF NOT EXISTS idx_document_ref_url_selector 
ON DocumentRef(url, selector);

CREATE INDEX IF NOT EXISTS idx_document_ref_url_hash 
ON DocumentRef(url, hash);

CREATE INDEX IF NOT EXISTS idx_document_ref_url_selector_hash 
ON DocumentRef(url, selector, hash);

CREATE TABLE IF NOT EXISTS Prompt (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    prompt TEXT NOT NULL,
    source_url TEXT NOT NULL,
    source_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Summary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    summary TEXT NOT NULL,
    model TEXT NOT NULL,
    prompt_id INTEGER NOT NULL,
    FOREIGN KEY (prompt_id) REFERENCES Prompt(id)
);

CREATE TABLE IF NOT EXISTS Embedding (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vector BLOB NOT NULL,
    model TEXT NOT NULL
);
