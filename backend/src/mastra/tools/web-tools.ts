import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { webSourceProvider } from "../../sources/web-source.js";

const searchResultSchema = z.object({
  title: z.string(),
  snippet: z.string(),
  url: z.string(),
});

export const searchWebTool = createTool({
  id: "search_web",
  description:
    'Search the web for information. Returns a list of results with titles, snippets, and URLs. Call with: {"query": "your search terms"}',
  inputSchema: z.object({
    query: z.string().describe("The search query string"),
  }),
  outputSchema: z.object({
    results: z.array(searchResultSchema).optional(),
    error: z.string().optional(),
  }),
  execute: async ({ query }) => {
    if (!query?.trim()) return { error: "query is required and cannot be empty." };
    try {
      const results = await webSourceProvider.search(query);
      const legacyResults = results.map((result) => ({
        title: result.title,
        snippet: result.snippet ?? "",
        url: result.uri,
      }));
      if (legacyResults.length === 0) return { results: [], error: "No results found for this query. Try a broader search or use synthetic data." };
      return { results: legacyResults };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[search_web] Failed:", msg);
      return { error: `${msg} Try a different query or use synthetic data.` };
    }
  },
});

export const fetchPageTool = createTool({
  id: "fetch_page",
  description:
    'Fetch a web page and extract its content as clean markdown text. Call with: {"url": "https://example.com/page"}',
  inputSchema: z.object({
    url: z.string().describe("The full URL to fetch, starting with https://"),
  }),
  outputSchema: z.object({
    title: z.string().optional(),
    text: z.string().optional(),
    error: z.string().optional(),
  }),
  execute: async ({ url: targetUrl }) => {
    if (!targetUrl?.trim()) return { error: "url is required and cannot be empty." };
    try {
      const doc = await webSourceProvider.fetch(targetUrl);
      return { title: doc.title, text: doc.text };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[fetch_page] Failed:", msg);
      return { error: `${msg} Use data from search snippets instead.` };
    }
  },
});
