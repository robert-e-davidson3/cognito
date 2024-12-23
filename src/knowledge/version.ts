export type DocumentRef =
  | (FullRef & HeadRef)
  | (FullRef & VersionRef)
  | (ExcerptRef & HeadRef)
  | (ExcerptRef & VersionRef);

export interface FullRef extends CommonRef {
  selector: never | undefined;
}

export interface ExcerptRef extends CommonRef {
  // Optional selector for a portion of the document.
  // Useful when the # and such for the URL are misused by the server.
  selector: string; // if URL is sufficient then this can be ""
}

// Points to a document but not a specific version.
export interface HeadRef extends CommonRef {
  hash: never | undefined;
}

// For referencing a specific version of the document.
export interface VersionRef extends CommonRef, Version {}

export interface Version {
  hash: string;
  // Helps to narrow down the search.
  timestampUnixMs?: number;
}

export interface CommonRef {
  // URL of the document.
  // Doesn't need to be local.
  // Can include # and such.
  url: string;
  // Authentication info or anything else useful for fetching the document.
  access?: string;
}

export function isDocumentRef(x: unknown): x is DocumentRef {
  return (
    x !== null && typeof x === "object" && typeof (x as any).url === "string"
  );
}

export function isFullRef(ref: DocumentRef): ref is FullRef {
  return (ref as FullRef).selector === undefined;
}

export function isExcerptRef(ref: DocumentRef): ref is ExcerptRef {
  return typeof (ref as ExcerptRef).selector === "string";
}

export function isHeadRef(ref: DocumentRef): ref is HeadRef {
  return (ref as HeadRef).hash === undefined;
}

export function isVersionRef(ref: DocumentRef): ref is VersionRef {
  return typeof (ref as Version).hash === "string";
}

export function isVersion(x: unknown): x is Version {
  return (
    x !== null &&
    typeof x === "object" &&
    typeof (x as Version).hash === "string"
  );
}
