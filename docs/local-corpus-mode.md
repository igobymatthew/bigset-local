# Local corpus mode

Local corpus mode lets BigSet populate datasets from files on the server's filesystem while preserving the existing schema inference, dataset creation, row insertion, export, Convex storage, and Mastra workflow structure.

It is a source-provider swap only: TinyFish web search/fetch remains available in `web` mode, while `local` mode routes agent search and fetch tool calls to a local document corpus.

## Enable local mode

Copy `.env.example` to `.env`, then set:

```env
DATA_SOURCE_MODE=local
LOCAL_CORPUS_DIR=./local-corpus
LOCAL_SEARCH_LIMIT=10
LOCAL_CHUNK_SIZE=3000
LOCAL_CHUNK_OVERLAP=300
```

Place files in:

```text
./local-corpus
```

Run the supported dev workflow:

```bash
make dev
```

The Docker dev compose file mounts the folder into backend and Mastra containers as read-only:

```yaml
./local-corpus:/app/local-corpus:ro
```

## Example prompt

```text
Build a dataset of invoices with vendor, invoice date, total, due date, payment terms, and source file.
```

BigSet will infer a schema as usual, then the populate workflow will search local chunks, fetch matching chunks or local file URIs, extract rows, insert them into the existing dataset table, and store source provenance in the row `sources`, `row_summary`, and `how_found` fields.

## Supported file types

MVP local corpus mode supports readable text-based formats:

- `.txt`
- `.md`
- `.markdown`
- `.json`
- `.csv`
- `.html`
- `.htm`

PDF and OCR are intentionally not included in this first pass.

## How search works

- The backend recursively scans `LOCAL_CORPUS_DIR`.
- Files are converted to searchable text.
- Text is chunked into roughly `LOCAL_CHUNK_SIZE` characters with `LOCAL_CHUNK_OVERLAP` characters of overlap.
- Chunks get stable IDs based on file path plus chunk index.
- Search uses simple keyword overlap scoring and returns top matches.
- Fetch accepts either a chunk ID or a `local://...` URI returned by search.

## Provenance

Local search and fetch include metadata for debugging:

- source file path relative to the corpus root
- file name
- extension
- modified time
- chunk index
- character offsets
- stable chunk ID
- `local://` source URI

Agents are instructed to include this provenance in row sources and how-found notes.

## Safety

The local provider only reads from the configured corpus root and refuses path traversal outside `LOCAL_CORPUS_DIR`. The LLM cannot choose arbitrary filesystem paths; it can only fetch stable IDs or `local://` URIs returned by the local source provider.

## Switch back to web mode

Set:

```env
DATA_SOURCE_MODE=web
```

TinyFish-backed web search/fetch behavior remains available and is the default.

## Limitations and next steps

Current limitations:

- Lexical keyword search only; no vector database yet.
- No OCR.
- No PDF parsing in the MVP.
- Source mode is global via environment variables; there is no frontend source selector yet.
- Very large corpora are rescanned per query/fetch in this first pass.

Potential next steps:

- Add a cached corpus index with file mtime invalidation.
- Add optional PDF parsing if a lightweight dependency is acceptable.
- Add a UI selector for source mode and corpus status.
- Add richer provenance display in the frontend.
