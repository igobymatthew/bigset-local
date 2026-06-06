import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { getSourceMode, getSourceProvider } from "../../sources/index.js";

const searchResultSchema = z.object({
  id: z.string(),
  title: z.string(),
  snippet: z.string().optional(),
  uri: z.string(),
  sourceType: z.enum(["web", "file"]),
  score: z.number().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const sourceSearchTool = createTool({
  id: "source_search",
  description:
    'Search the configured source provider. In web mode this searches the web; in local mode this searches the configured local corpus. Call with: {"query": "your search terms", "limit": 10}',
  inputSchema: z.object({
    query: z.string().describe("The search query string"),
    limit: z.number().int().min(1).max(50).optional().describe("Maximum results to return"),
  }),
  outputSchema: z.object({
    mode: z.enum(["web", "local"]).optional(),
    results: z.array(searchResultSchema).optional(),
    error: z.string().optional(),
  }),
  execute: async ({ query, limit }) => {
    if (!query?.trim()) return { error: "query is required and cannot be empty." };
    const mode = getSourceMode();
    try {
      const results = await getSourceProvider().search(query, { limit });
      if (results.length === 0) {
        const where = mode === "local" ? "the local corpus" : "this query";
        return { mode, results: [], error: `No results found in ${where}. Try a broader search.` };
      }
      return { mode, results };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[source_search] Failed mode=${mode}:`, msg);
      return { mode, error: mode === "local" ? `Local corpus search failed: ${msg}` : `Search failed: ${msg}. Skip web search and use synthetic data.` };
    }
  },
});

export const sourceFetchTool = createTool({
  id: "source_fetch",
  description:
    'Fetch a configured source document. In web mode pass an http(s) URL; in local mode pass a local chunk id or local:// URI returned by source_search. Call with: {"id_or_uri": "source id or URI"}',
  inputSchema: z.object({
    id_or_uri: z.string().describe("The source id or URI to fetch"),
  }),
  outputSchema: z.object({
    mode: z.enum(["web", "local"]).optional(),
    id: z.string().optional(),
    title: z.string().optional(),
    uri: z.string().optional(),
    sourceType: z.enum(["web", "file"]).optional(),
    text: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    error: z.string().optional(),
  }),
  execute: async ({ id_or_uri }) => {
    if (!id_or_uri?.trim()) return { error: "id_or_uri is required and cannot be empty." };
    const mode = getSourceMode();
    try {
      const doc = await getSourceProvider().fetch(id_or_uri);
      return { mode, ...doc };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[source_fetch] Failed mode=${mode}:`, msg);
      return { mode, error: mode === "local" ? `Local corpus fetch failed: ${msg}` : `Fetch failed: ${msg}. Use data from search snippets instead.` };
    }
  },
});
