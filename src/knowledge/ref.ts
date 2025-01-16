/*
A context reference points to a document or an excerpt of a document.
They're used by e.g. chat messages to track what was sent to the LLM.
They're also used by tools for reading and changing documents - either in full
or in part.

Documents may be versioned, in which case the hash and timestamp are used to
identify the version.
*/

import { readFile, stat } from "fs/promises";
import crypto from "crypto";

export type ContextRef = DocumentRef | (DocumentRef & Versioned) | ExcerptRef;

export interface DocumentRef {
  // Document URL. Might include # and such.
  url: string;
  // Authentication info or anything else useful for fetching the document.
  access?: string;
}

export interface ExcerptRef {
  doc: DocumentRef | (DocumentRef & Versioned);
  // Optional selector for a portion of the document.
  // Useful when the # and such for the URL are misused by the server.
  selector: string;
}

export interface Versioned {
  // Hash of the document
  hash: string;
  // When the hash was created; useful for document history since content can repeat.
  timestamp: number;
}

export function isDocumentRef(ref: ContextRef): ref is DocumentRef {
  return (ref as DocumentRef).url !== undefined;
}

export function isExcerptRef(ref: ContextRef): ref is ExcerptRef {
  return (ref as ExcerptRef).selector !== undefined;
}

export function isVersioned(ref: ContextRef): ref is DocumentRef & Versioned {
  return (ref as Versioned).hash !== undefined;
}

export function urlOfRef(ref: ContextRef): string {
  if (isDocumentRef(ref)) return ref.url;
  else return ref.doc.url;
}

export function selectorOfRef(ref: ContextRef): string {
  if (isDocumentRef(ref)) return "";
  else return ref.selector;
}

export function contextRefString(ref: ContextRef): string {
  if (isDocumentRef(ref)) return documentRefString(ref);
  else return excerptRefString(ref);
}

export function documentRefString(ref: DocumentRef): string {
  let s = `DocumentRef(${ref.url}`;
  if (isVersioned(ref)) s += `,version=(${ref.hash}@${ref.timestamp})`;
  if (ref.access) s += `,${ref.access}`;
  s += ")";
  return s;
}

export function excerptRefString(ref: ExcerptRef): string {
  return `ExcerptRef(${documentRefString(ref.doc)},${ref.selector})`;
}

export async function getFileVersion(path: string): Promise<Versioned> {
  const file = await readFile(path, "utf8");
  const timestamp = await stat(path).then((s) => s.mtimeMs);
  const hash = crypto.createHash("sha256").update(file).digest("hex");
  return { hash, timestamp };
}

export type Access = NoAuthNeeded | BasicAuthAccess | OAuthAccess;

export interface NoAuthNeeded {
  kind: "none";
}

export interface OAuthAccess {
  kind: "oauth";
  accessToken: string;
  tokenType: string;
  expiresIn?: number;
  refreshToken?: string;
}

export interface BasicAuthAccess {
  kind: "basic_auth";
  username: string;
  password: string;
}
