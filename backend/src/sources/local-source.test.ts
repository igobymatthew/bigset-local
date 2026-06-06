import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chunkText, convertFileToSearchableText, createLocalSourceProvider, safeResolveCorpusPath } from "./local-source.js";

test("safeResolveCorpusPath prevents path traversal", () => {
  const root = path.join(tmpdir(), "bigset-corpus-root");
  assert.equal(safeResolveCorpusPath(root, "nested/file.txt"), path.join(root, "nested/file.txt"));
  assert.throws(() => safeResolveCorpusPath(root, "../outside.txt"), /outside LOCAL_CORPUS_DIR/);
});

test("chunkText creates overlapping chunks with character offsets", () => {
  const chunks = chunkText("a".repeat(1200), 500, 100);
  assert.ok(chunks.length > 1);
  assert.equal(chunks[0]!.start, 0);
  assert.equal(chunks[1]!.start, chunks[0]!.end - 100);
});

test("markdown search returns the expected chunk", async () => {
  const corpusDir = await mkdtemp(path.join(tmpdir(), "bigset-local-md-"));
  await writeFile(path.join(corpusDir, "invoice.md"), "# Invoice\nVendor: Acme Tools\nPayment terms: Net 30\n", "utf8");
  const provider = createLocalSourceProvider({ corpusDir, chunkSize: 1000, chunkOverlap: 0 });

  const results = await provider.search("Acme payment terms");
  assert.equal(results.length, 1);
  assert.equal(results[0]!.sourceType, "file");
  assert.match(results[0]!.snippet ?? "", /Acme Tools/);
  assert.equal(results[0]!.metadata?.sourceFile, "invoice.md");
});

test("JSON and CSV are converted to searchable text", () => {
  assert.match(convertFileToSearchableText('{"vendor":"Acme"}', ".json"), /"vendor": "Acme"/);
  assert.match(convertFileToSearchableText("vendor,total\nAcme,42", ".csv"), /vendor \| total/);
});

test("local fetch returns stable provenance for chunks and local URIs", async () => {
  const corpusDir = await mkdtemp(path.join(tmpdir(), "bigset-local-fetch-"));
  await mkdir(path.join(corpusDir, "nested"));
  await writeFile(path.join(corpusDir, "nested", "invoice.txt"), "Vendor: Globex\nTotal: 1200\nDue date: 2026-07-01\n", "utf8");
  const provider = createLocalSourceProvider({ corpusDir, chunkSize: 1000, chunkOverlap: 0 });

  const [result] = await provider.search("Globex total");
  assert.ok(result);
  const byId = await provider.fetch(result.id);
  const byUri = await provider.fetch(result.uri);

  assert.equal(byId.id, result.id);
  assert.equal(byId.metadata?.sourceFile, "nested/invoice.txt");
  assert.equal(byId.metadata?.chunkId, result.id);
  assert.match(String(byId.metadata?.modifiedTime), /^\d{4}-\d{2}-\d{2}T/);
  assert.match(byUri.text, /Due date/);
});
