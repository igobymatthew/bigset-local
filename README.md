# BigSet Local

Build structured datasets from a local document corpus using BigSet's original orchestration, Convex data model, Mastra workflows, schema inference, and export flow.

---

## Fork Notice

This repository is an independent fork of `tinyfish-io/bigset`.

It is not affiliated with, endorsed by, maintained by, or supported by TinyFish or the original BigSet project going forward. The fork keeps the original AGPL-3.0 license and preserves much of the original application architecture, but its primary direction is **local corpus ingestion** rather than TinyFish-powered web data collection.

TinyFish web mode still exists in the codebase for backward compatibility, but the intended default for this fork is:

```env
DATA_SOURCE_MODE=local
```

## What Is BigSet Local?

You type a sentence:

> *"Build a dataset of invoices with vendor, invoice date, total, due date, payment terms, and source file."*

BigSet Local infers the schema automatically, searches files in your configured local corpus, fetches matching source chunks, extracts rows, deduplicates, and hands you a structured dataset. Download as CSV or XLSX.

The first-pass local provider supports readable text files such as Markdown, text, JSON, CSV, and HTML. It does not add a vector database, OCR, or PDF parsing yet.

You do not pick a scraper, write selectors, or point the model at arbitrary filesystem paths. You configure a safe corpus directory on the server, describe the dataset you want, and the existing BigSet workflow runs against local files.

See [docs/local-corpus-mode.md](docs/local-corpus-mode.md) for deeper details.


## ✨ Why This Fork?

The original BigSet focused on building datasets from the public web. This fork keeps that useful orchestration, but swaps the research source to local files.

That makes it better suited for private or offline corpora such as:

- invoices
- internal notes
- markdown knowledge bases
- exported JSON/CSV files
- HTML documents
- research folders

The goal is local document ingestion, not local scraping.

### How It Works

1. **You describe the dataset** in plain English, as vague or specific as you like
2. **AI infers the schema**: column names, types, primary keys, and source hints
3. **A local source provider** scans and chunks files from `LOCAL_CORPUS_DIR`
4. **Mastra agents** search/fetch local chunks and extract verified rows with provenance
5. **You get a structured table**: browse it in the UI, export CSV or XLSX

## Things to Know Before You Start

- **It's experimental.** Expect rough edges; schema inference isn't always perfect, and some topics work better than others.
- **Dataset generation takes a few minutes.** The agents are searching, fetching, and extracting from local files. It's not instant.
- **Local mode is lexical search only.** No vector database yet.
- **Supported files are text-like.** `.txt`, `.md`, `.markdown`, `.json`, `.csv`, `.html`, and `.htm` are supported for MVP.
- **The model cannot choose arbitrary paths.** Local fetches are limited to IDs/URIs returned by the configured source provider.
- **Datasets are downloadable, not queryable.** You can browse in the UI and export CSV/XLSX. SQL query support is on the roadmap.

---

## 🚀 Quick Start

**Prerequisites:** [Docker](https://docs.docker.com/get-docker/) and [Make](https://www.gnu.org/software/make/)

You'll need API keys from two services for local corpus mode:

| Service | What it's for | Get your key |
|---------|--------------|-------------|
| **OpenRouter** | LLM calls (schema inference + agents) | [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys) |
| **Clerk** | User authentication | [dashboard.clerk.com](https://dashboard.clerk.com) |

TinyFish is only needed if you intentionally switch back to `DATA_SOURCE_MODE=web`.

### Step 1: Clone the repo

```bash
git clone https://github.com/igobymatthew/bigset-local.git
cd bigset-local
cp .env.example .env
```

### Step 2: Enable local corpus mode

Edit `.env` and set:

```env
DATA_SOURCE_MODE=local
LOCAL_CORPUS_DIR=./local-corpus
LOCAL_SEARCH_LIMIT=10
LOCAL_CHUNK_SIZE=3000
LOCAL_CHUNK_OVERLAP=300
```

Create the local corpus folder and place supported files inside it:

```bash
mkdir -p local-corpus
```

In Docker dev mode, `./local-corpus` is mounted read-only into the backend and Mastra containers.

### Step 3: Set up OpenRouter (LLM)

OpenRouter routes LLM calls for schema inference and agents. It's pay-as-you-go.

1. Go to [openrouter.ai](https://openrouter.ai) and create an account
2. Go to [Settings → Keys](https://openrouter.ai/settings/keys) and create an API key
3. Paste it as `OPENROUTER_API_KEY` in `.env`
4. Add some credits; $5-10 is plenty to start

### Step 4: Set up Clerk (auth)

Clerk handles user sign-in. The setup takes ~2 minutes:

1. Go to [dashboard.clerk.com](https://dashboard.clerk.com) and create a new application
2. Pick a sign-in method (email, Google, GitHub, whatever you prefer)
3. Once created, go to **Configure → API Keys** in the sidebar
   - Copy **Publishable Key** → paste as `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in `.env`
   - Copy **Secret Key** → paste as `CLERK_SECRET_KEY` in `.env`
4. Go to **Configure → JWT Templates** in the sidebar
   - Click **New template** → select the **Convex** template → click **Save**
5. Go to **Configure → Settings** (or **Domains**)
   - Find your **Issuer URL** (looks like `https://your-app-name.clerk.accounts.dev`)
   - Paste it as `CLERK_JWT_ISSUER_DOMAIN` in `.env`

### Step 5: Start everything

```bash
make dev
```

This installs dependencies, builds and starts all Docker services (Postgres, Convex, frontend, backend, Mastra), and deploys the Convex schema. On first run, it automatically generates the Convex admin key — no manual steps needed. See [How `make dev` Works](#how-make-dev-works) for the full breakdown.

Once everything is ready, you'll see:

| Service | URL |
|---------|-----|
| **App** | [localhost:3500](http://localhost:3500) |
| **Convex dashboard** | [localhost:6791](http://localhost:6791) |
| **Mastra Studio** (workflow inspector) | [localhost:4111](http://localhost:4111) |

Open [localhost:3500](http://localhost:3500) and click **Get started** to sign in.

> **Note:** root `.env` is the only local env file. If you edit Convex functions in `frontend/convex/`, run `make convex-push` to deploy the changes.

> **Free tier:** each signed-in account gets **2,500 row operations per calendar month** (resets on the 1st, UTC). The header shows a live usage badge; system-owned curated datasets bypass the quota.

### Step 6 (optional): Load curated datasets

The original app includes curated public datasets that can show on the landing page:

```bash
make seed-public-datasets
```

This is idempotent; safe to run multiple times.

---

## How `make dev` Works

`make dev` is designed to handle everything — first run, subsequent runs, and recovery from bad state. You should never need to run any other setup command. Here's what it does, in order:

1. **Validates your `.env`** — checks that all required API keys are set. In local mode this means Clerk and OpenRouter; TinyFish is only required in web mode. Stops with a clear error if anything is missing.
2. **Installs dependencies** — runs `npm install` in both `frontend/` and `backend/`. Silent if already up to date.
3. **Starts the database layer** — brings up Postgres and Convex (self-hosted) first, since other services depend on them.
4. **Waits for Convex** — polls the Convex health endpoint until it's ready (up to 120s).
5. **Ensures the admin key** — if `CONVEX_SELF_HOSTED_ADMIN_KEY` is empty in `.env`, generates one automatically and writes it. If a key exists, validates it against the running Convex instance. If the key is stale (e.g. you ran `make clean` and wiped the database), it detects the mismatch and regenerates.
6. **Pushes Convex config** — sets the Clerk JWT issuer URL in Convex so auth tokens are validated correctly.
7. **Deploys Convex schema** — pushes the table schema and functions from `frontend/convex/` to the running instance.
8. **Starts remaining services** — brings up the frontend, backend, and Mastra. These read the now-populated `.env` including the admin key.
9. **Streams logs** — tails all container logs so you can see what's happening. `Ctrl+C` to stop watching (containers keep running).

### Commands

You only need three commands:

| Command | What it does |
|---------|-------------|
| `make dev` | Start everything (or recover from any broken state) |
| `make down` | Stop all containers (data is preserved) |
| `make clean` | Stop containers, delete all data, and clear the admin key |

Other commands you might use during development:

| Command | What it does |
|---------|-------------|
| `make convex-push` | Deploy Convex schema changes (run after editing `frontend/convex/`) |
| `make seed-public-datasets` | Load 9 curated public datasets for the landing page |

### What if something goes wrong?

`make dev` is self-healing. If you hit a problem, the fix is almost always just running `make dev` again.

| Problem | What happens |
|---------|-------------|
| Missing `.env` | Error: "Run: cp .env.example .env" |
| Missing API key | Error tells you exactly which key to set |
| Missing TinyFish key in local mode | Not required when `DATA_SOURCE_MODE=local` |
| Stale admin key (after `make clean`) | Detected automatically, regenerated |
| Containers already running | No-op for running services, starts any that are missing |
| Convex won't start | Error after 120s timeout — check Docker is running |

If you want a completely fresh start: `make clean` then `make dev`.

---

## Your `.env` at a Glance

| Variable | Required | Where to get it |
|----------|----------|----------------|
| `DATA_SOURCE_MODE` | ✅ | Set to `local` for this fork's intended local corpus mode |
| `LOCAL_CORPUS_DIR` | ✅ in local mode | Defaults to `./local-corpus`; place source files here |
| `LOCAL_SEARCH_LIMIT` | Optional | Defaults to `10` |
| `LOCAL_CHUNK_SIZE` | Optional | Defaults to `3000` |
| `LOCAL_CHUNK_OVERLAP` | Optional | Defaults to `300` |
| `OPENROUTER_API_KEY` | ✅ | openrouter.ai → Settings → Keys |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | ✅ | Clerk dashboard → API Keys |
| `CLERK_SECRET_KEY` | ✅ | Clerk dashboard → API Keys |
| `CLERK_JWT_ISSUER_DOMAIN` | ✅ | Clerk dashboard → Settings/Domains |
| `TINYFISH_API_KEY` | Web mode only | Only required if `DATA_SOURCE_MODE=web` |
| `CONVEX_SELF_HOSTED_ADMIN_KEY` | Auto | Auto-generated by `make dev` on first run |
| `RESEND_API_KEY` | Optional | For "dataset ready" emails. Leave blank to skip. |
| `NEXT_PUBLIC_POSTHOG_KEY` | Optional | For product analytics. Leave blank to disable. |

Minimal local-mode changes after copying `.env.example`:

```env
DATA_SOURCE_MODE=local
LOCAL_CORPUS_DIR=./local-corpus
OPENROUTER_API_KEY=sk-or-...
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
CLERK_JWT_ISSUER_DOMAIN=https://your-app.clerk.accounts.dev
```

Leave `TINYFISH_API_KEY` blank unless you intentionally use web mode.

---

## 🛠 Tech Stack

| Layer | Tech |
|-------|------|
| Frontend | Next.js 16, React 19, Tailwind 4 |
| Backend | Fastify, TypeScript (agent runner) |
| Auth | [Clerk](https://clerk.com) |
| Database | [Convex](https://convex.dev) (self-hosted) |
| Data Collection | Local source provider for filesystem corpus ingestion; TinyFish web provider remains optional compatibility code |
| AI orchestration | [Mastra](https://mastra.ai) workflows + [Vercel AI SDK](https://sdk.vercel.ai) + [OpenRouter](https://openrouter.ai) → Claude Sonnet (schema inference + populate agent) |
| Table view | [TanStack Table](https://tanstack.com/table) + [react-window](https://github.com/bvaughn/react-window) virtualization |
| Exports | CSV (built-in) + XLSX ([SheetJS](https://sheetjs.com), dynamic-imported) |
| Analytics | [PostHog](https://posthog.com) — events, session replay, error tracking (optional) |

## 📁 Project Structure

```text
bigset-local/
├── frontend/            Next.js 16 — UI + Convex schema & functions
│   ├── convex/          Convex functions, schema, authz + quota helpers
├── backend/             Fastify + Mastra — schema inference + populate agent
│   ├── src/pipeline/    Pure pipelines: schema inference + populate context
│   ├── src/mastra/      Mastra workflows, agents, and tools (Studio at :4111 in dev)
│   ├── src/email/       Transactional email (Resend) — sends "dataset ready" notifications
│   └── src/analytics/   Server-side PostHog wrapper for backend-only events
├── scripts/             One-off scripts (e.g. verify-authz.sh)
├── .env                 Local env for frontend, backend, Convex CLI, and Docker (not committed)
├── docker-compose.dev.yml
└── Makefile
```

---

## 🛣️ Roadmap

This fork is moving toward local document ingestion. Useful next steps include:

- [ ] **Cached local corpus index** — Avoid rescanning large corpora on every query.
- [ ] **Optional PDF parsing** — Add PDF text extraction without OCR.
- [ ] **Corpus status UI** — Show source mode, corpus path, supported file count, and indexing state.
- [ ] **Agent-native API** — So your agents can create, query, and consume datasets programmatically.
- [ ] **SQL query layer** — Query your datasets with SQL instead of just exporting.
- [ ] **Per-cell source provenance** — Click any cell to see exactly where the data came from.
- [ ] **Healer agents** — Automatically detect and fix broken or stale rows.
- [ ] **Incremental updates** — Refresh only changed local files instead of rebuilding the whole dataset.

---

## 🤝 Contributing

Contributions are welcome, especially around local corpus ingestion, provenance, Windows/Linux dev setup, and safer document parsing.

1. Fork the repo
2. Create a branch (`git checkout -b my-feature`)
3. Make your changes
4. Run `bash scripts/verify-authz.sh` to confirm the authorization layer still holds
5. Open a PR

If you're not sure where to start, open an issue in this fork.

## 📄 License

[AGPL-3.0](LICENSE)
