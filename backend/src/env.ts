import { config as loadDotenv } from "dotenv";
import { fileURLToPath } from "node:url";

loadDotenv({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sourceModeFromEnv(): "web" | "local" {
  const mode = process.env.DATA_SOURCE_MODE || "web";
  if (mode === "web" || mode === "local") return mode;
  throw new Error(`Invalid DATA_SOURCE_MODE: ${mode}. Expected "web" or "local".`);
}

export const env = {
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || "http://localhost:3500",
  CONVEX_URL: required("CONVEX_URL"),
  PORT: numberFromEnv("PORT", 3501),
  DATA_SOURCE_MODE: sourceModeFromEnv(),
  LOCAL_CORPUS_DIR: process.env.LOCAL_CORPUS_DIR || "./local-corpus",
  LOCAL_SEARCH_LIMIT: numberFromEnv("LOCAL_SEARCH_LIMIT", 10),
  LOCAL_CHUNK_SIZE: numberFromEnv("LOCAL_CHUNK_SIZE", 3000),
  LOCAL_CHUNK_OVERLAP: numberFromEnv("LOCAL_CHUNK_OVERLAP", 300),

  // Used by ./convex.ts to call internal Convex functions (e.g. agent-driven
  // row inserts). Optional today because no scheduled jobs run yet; required
  // once the agent runner actually writes to Convex.
  CONVEX_ADMIN_KEY: process.env.CONVEX_SELF_HOSTED_ADMIN_KEY,

  // Used by ./clerk-auth.ts to verify JWTs on protected routes (e.g.
  // /infer-schema). Required for the backend to function.
  CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY,
  CLERK_PUBLISHABLE_KEY:
    process.env.CLERK_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,

  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,

  // Default models — used when a user has not saved a preference.
  // Each must be a valid OpenRouter model slug.
  SCHEMA_INFERENCE_MODEL:
    process.env.SCHEMA_INFERENCE_MODEL ?? "anthropic/claude-sonnet-4.6",
  POPULATE_ORCHESTRATOR_MODEL:
    process.env.POPULATE_ORCHESTRATOR_MODEL ?? "qwen/qwen3.7-max",
  INVESTIGATE_SUBAGENT_MODEL:
    process.env.INVESTIGATE_SUBAGENT_MODEL ?? "qwen/qwen3.7-max",

  // Resend (transactional email). Optional — when RESEND_API_KEY is unset
  // the email module no-ops with a log line, so local dev works without
  // a Resend account. EMAIL_FROM must be a domain that's verified in the
  // Resend dashboard.
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  EMAIL_FROM: process.env.EMAIL_FROM || "BigSet <simantak@tinyfish.ai>",

  // PostHog (server-side analytics for events the frontend can't observe —
  // currently just the transactional email lifecycle). Same project key
  // as the frontend (`phc_...`); events identify by Clerk userId so they
  // associate to the same user the frontend already identified.
  // No-op when unset.
  POSTHOG_KEY: process.env.POSTHOG_KEY || process.env.NEXT_PUBLIC_POSTHOG_KEY,
  POSTHOG_HOST:
    process.env.POSTHOG_HOST ||
    process.env.NEXT_PUBLIC_POSTHOG_HOST ||
    "https://us.i.posthog.com",

  REFRESH_SCHEDULER_ENABLED:
    process.env.REFRESH_SCHEDULER_ENABLED !== "false",
  REFRESH_SCHEDULER_POLL_MS: numberFromEnv(
    "REFRESH_SCHEDULER_POLL_MS",
    60_000,
  ),
  REFRESH_SCHEDULER_BATCH_SIZE: numberFromEnv(
    "REFRESH_SCHEDULER_BATCH_SIZE",
    5,
  ),
  REFRESH_SCHEDULER_STALE_AFTER_MS: numberFromEnv(
    "REFRESH_SCHEDULER_STALE_AFTER_MS",
    6 * 60 * 60 * 1000,
  ),
};
