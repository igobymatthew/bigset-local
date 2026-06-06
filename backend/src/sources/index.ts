import { localSourceProvider } from "./local-source.js";
import type { SourceMode, SourceProvider } from "./types.js";
import { webSourceProvider } from "./web-source.js";

export function getSourceMode(): SourceMode {
  const mode = process.env.DATA_SOURCE_MODE ?? "web";
  if (mode === "web" || mode === "local") return mode;
  throw new Error(`Invalid DATA_SOURCE_MODE "${mode}". Expected "web" or "local".`);
}

export function getSourceProvider(): SourceProvider {
  return getSourceMode() === "local" ? localSourceProvider : webSourceProvider;
}
