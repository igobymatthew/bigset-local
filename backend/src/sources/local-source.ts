import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { SourceDocument, SourceProvider, SourceSearchResult } from "./types.js";

const DEFAULT_CORPUS_DIR = "./local-corpus";
const DEFAULT_SEARCH_LIMIT = 10;
const DEFAULT_CHUNK_SIZE = 3_000;
const DEFAULT_CHUNK_OVERLAP = 300;
const SUPPORTED_EXTENSIONS = new Set([".txt", ".md", ".markdown", ".json", ".csv", ".html", ".htm"]);

export interface LocalSourceOptions {
  corpusDir?: string;
  searchLimit?: number;
  chunkSize?: number;
  chunkOverlap?: number;
}

interface CorpusFile {
  absPath: string;
  relPath: string;
  fileName: string;
  extension: string;
  modifiedTime: string;
}

interface TextChunk extends CorpusFile {
  id: string;
  uri: string;
  text: string;
  chunkIndex: number;
  charStart: number;
  charEnd: number;
}

export function getLocalCorpusRoot(corpusDir = process.env.LOCAL_CORPUS_DIR ?? DEFAULT_CORPUS_DIR): string {
  return path.resolve(process.cwd(), corpusDir);
}

export function safeResolveCorpusPath(root: string, requestedPath: string): string {
  const resolved = path.resolve(root, requestedPath);
  const relative = path.relative(root, resolved);
  if (relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))) return resolved;
  throw new Error(`Refusing to read outside LOCAL_CORPUS_DIR: ${requestedPath}`);
}

export function chunkText(text: string, chunkSize = DEFAULT_CHUNK_SIZE, chunkOverlap = DEFAULT_CHUNK_OVERLAP): Array<{ text: string; start: number; end: number }> {
  const normalizedSize = Math.max(500, chunkSize);
  const normalizedOverlap = Math.max(0, Math.min(chunkOverlap, normalizedSize - 1));
  const chunks: Array<{ text: string; start: number; end: number }> = [];
  let start = 0;
  while (start < text.length) {
    const hardEnd = Math.min(text.length, start + normalizedSize);
    let end = hardEnd;
    if (hardEnd < text.length) {
      const boundary = text.lastIndexOf("\n", hardEnd);
      if (boundary > start + normalizedSize * 0.5) end = boundary + 1;
    }
    const chunk = text.slice(start, end).trim();
    if (chunk) chunks.push({ text: chunk, start, end });
    if (end >= text.length) break;
    start = Math.max(0, end - normalizedOverlap);
  }
  return chunks;
}

export function convertFileToSearchableText(raw: string, extension: string): string {
  if (extension === ".json") {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  }
  if (extension === ".csv") return raw.replace(/,/g, " | ");
  if (extension === ".html" || extension === ".htm") {
    return raw
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }
  return raw;
}

function numberFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function stableFileHash(relPath: string): string {
  return createHash("sha256").update(relPath).digest("hex").slice(0, 16);
}

function chunkId(relPath: string, chunkIndex: number): string {
  return `local:${stableFileHash(relPath)}:${chunkIndex}`;
}

function fileUri(relPath: string): string {
  return `local://${encodeURI(relPath.split(path.sep).join("/"))}`;
}

function relPathFromUri(uri: string): string {
  if (!uri.startsWith("local://")) throw new Error(`Unsupported local URI: ${uri}`);
  return decodeURI(uri.slice("local://".length));
}

async function walkCorpus(root: string, current = root): Promise<CorpusFile[]> {
  const entries = await readdir(current, { withFileTypes: true });
  const files: CorpusFile[] = [];
  for (const entry of entries) {
    const absPath = safeResolveCorpusPath(root, path.relative(root, path.join(current, entry.name)));
    if (entry.isDirectory()) {
      files.push(...await walkCorpus(root, absPath));
      continue;
    }
    if (!entry.isFile()) continue;
    const extension = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(extension)) continue;
    const info = await stat(absPath);
    const relPath = path.relative(root, absPath).split(path.sep).join("/");
    files.push({
      absPath,
      relPath,
      fileName: entry.name,
      extension,
      modifiedTime: info.mtime.toISOString(),
    });
  }
  return files.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

async function readChunks(options: Required<LocalSourceOptions>): Promise<TextChunk[]> {
  let rootInfo;
  try {
    rootInfo = await stat(options.corpusDir);
  } catch {
    throw new Error(`LOCAL_CORPUS_DIR does not exist: ${options.corpusDir}. Create the folder or set LOCAL_CORPUS_DIR to a readable corpus path.`);
  }
  if (!rootInfo.isDirectory()) throw new Error(`LOCAL_CORPUS_DIR is not a directory: ${options.corpusDir}`);

  const files = await walkCorpus(options.corpusDir);
  const chunks: TextChunk[] = [];
  for (const file of files) {
    const raw = await readFile(file.absPath, "utf8");
    const searchable = convertFileToSearchableText(raw, file.extension).replace(/\s+/g, " ").trim();
    const textChunks = chunkText(searchable, options.chunkSize, options.chunkOverlap);
    textChunks.forEach((chunk, chunkIndex) => {
      chunks.push({
        ...file,
        id: chunkId(file.relPath, chunkIndex),
        uri: fileUri(file.relPath),
        text: chunk.text,
        chunkIndex,
        charStart: chunk.start,
        charEnd: chunk.end,
      });
    });
  }
  return chunks;
}

function terms(text: string): string[] {
  return [...new Set(text.toLowerCase().match(/[a-z0-9][a-z0-9_-]{1,}/g) ?? [])];
}

function scoreChunk(queryTerms: string[], chunk: TextChunk): number {
  const haystack = chunk.text.toLowerCase();
  let score = 0;
  for (const term of queryTerms) {
    if (haystack.includes(term)) score += term.length > 3 ? 2 : 1;
  }
  return score;
}

function metadataFor(chunk: TextChunk): Record<string, unknown> {
  return {
    sourceFile: chunk.relPath,
    fileName: chunk.fileName,
    extension: chunk.extension,
    modifiedTime: chunk.modifiedTime,
    chunkIndex: chunk.chunkIndex,
    charStart: chunk.charStart,
    charEnd: chunk.charEnd,
    chunkId: chunk.id,
  };
}

function toResult(chunk: TextChunk, score?: number): SourceSearchResult {
  return {
    id: chunk.id,
    title: `${chunk.fileName} #${chunk.chunkIndex + 1}`,
    uri: chunk.uri,
    sourceType: "file",
    score,
    snippet: chunk.text.slice(0, 600),
    metadata: metadataFor(chunk),
  };
}

function toDocument(chunk: TextChunk, text = chunk.text): SourceDocument {
  return {
    id: chunk.id,
    title: `${chunk.fileName} #${chunk.chunkIndex + 1}`,
    uri: chunk.uri,
    sourceType: "file",
    text,
    metadata: metadataFor(chunk),
  };
}

function resolveOptions(options?: LocalSourceOptions): Required<LocalSourceOptions> {
  const corpusDir = getLocalCorpusRoot(options?.corpusDir);
  return {
    corpusDir,
    searchLimit: options?.searchLimit ?? numberFromEnv("LOCAL_SEARCH_LIMIT", DEFAULT_SEARCH_LIMIT),
    chunkSize: options?.chunkSize ?? numberFromEnv("LOCAL_CHUNK_SIZE", DEFAULT_CHUNK_SIZE),
    chunkOverlap: options?.chunkOverlap ?? numberFromEnv("LOCAL_CHUNK_OVERLAP", DEFAULT_CHUNK_OVERLAP),
  };
}

export function createLocalSourceProvider(providerOptions?: LocalSourceOptions): SourceProvider {
  const resolvedOptions = resolveOptions(providerOptions);
  return {
    mode: "local",
    async search(query, options): Promise<SourceSearchResult[]> {
      if (!query?.trim()) throw new Error("query is required and cannot be empty.");
      const queryTerms = terms(query);
      if (queryTerms.length === 0) return [];
      const chunks = await readChunks(resolvedOptions);
      const scored = chunks
        .map((chunk) => ({ chunk, score: scoreChunk(queryTerms, chunk) }))
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score || a.chunk.relPath.localeCompare(b.chunk.relPath) || a.chunk.chunkIndex - b.chunk.chunkIndex);
      return scored.slice(0, options?.limit ?? resolvedOptions.searchLimit).map(({ chunk, score }) => toResult(chunk, score));
    },
    async fetch(idOrUri): Promise<SourceDocument> {
      if (!idOrUri?.trim()) throw new Error("idOrUri is required and cannot be empty.");
      const chunks = await readChunks(resolvedOptions);
      if (idOrUri.startsWith("local://")) {
        const relPath = relPathFromUri(idOrUri);
        safeResolveCorpusPath(resolvedOptions.corpusDir, relPath);
        const matching = chunks.filter((chunk) => chunk.relPath === relPath);
        if (matching.length === 0) throw new Error(`No supported local document found for URI: ${idOrUri}`);
        return toDocument(matching[0]!, matching.map((chunk) => chunk.text).join("\n\n"));
      }
      const chunk = chunks.find((candidate) => candidate.id === idOrUri);
      if (!chunk) throw new Error(`No local corpus chunk found for id: ${idOrUri}`);
      return toDocument(chunk);
    },
  };
}

export const localSourceProvider = createLocalSourceProvider();
