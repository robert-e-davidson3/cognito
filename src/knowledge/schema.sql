CREATE TABLE IF NOT EXISTS DocumentMetadata (
    url TEXT NOT NULL,
    selector TEXT,
    PRIMARY KEY (URL, selector)
);

CREATE TABLE IF NOT EXISTS Summary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    summary TEXT NOT NULL
    model TEXT NOT NULL,
    prompt INTEGER NOT NULL,
);

CREATE TABLE IF NOT EXISTS Prompt (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- Actual prompt - kept in case source changes
    prompt TEXT NOT NULL
    -- Document that contain(s/ed) prompt
    source_url TEXT NOT NULL
    source_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Embedding (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vector BLOB NOT NULL
    model TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS HistoryEntry (
    document_url TEXT NOT NULL,
    document_selector TEXT,
    timestamp INTEGER NOT NULL,
    hash TEXT,
    summary_id INTEGER,
    embedding_id INTEGER,
    PRIMARY KEY (document_url, document_selector, timestamp),
    FOREIGN KEY (document_url, document_selector) 
        REFERENCES DocumentMetadata(URL, selector),
    FOREIGN KEY (summary_id) 
        REFERENCES Summary(id),
    FOREIGN KEY (embedding_id) 
        REFERENCES Embedding(id)
);
