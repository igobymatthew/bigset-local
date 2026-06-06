import type { SourceDocument, SourceProvider, SourceSearchResult } from "./types.js";

const FETCH_TIMEOUT_MS = 30_000;
const MAX_FETCH_CHARS = 15_000;

function requireTinyFishApiKey(operation: string): string {
  const apiKey = process.env.TINYFISH_API_KEY;
  if (!apiKey) {
    throw new Error(`TINYFISH_API_KEY is not configured. ${operation} is unavailable.`);
  }
  return apiKey;
}

export const webSourceProvider: SourceProvider = {
  mode: "web",

  async search(query, options): Promise<SourceSearchResult[]> {
    if (!query?.trim()) throw new Error("query is required and cannot be empty.");

    const apiKey = requireTinyFishApiKey("Web search");
    const url = `https://api.search.tinyfish.ai?query=${encodeURIComponent(query)}`;
    console.log(`[web_source.search] Searching: "${query}"`);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        headers: { "X-API-Key": apiKey, "X-TF-Request-Origin": "bigset" },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        const body = await res.text();
        console.error(`[web_source.search] API error ${res.status}:`, body.slice(0, 200));
        if (res.status === 429) throw new Error("Search rate limit hit.");
        if (res.status === 401) throw new Error("Invalid TINYFISH_API_KEY.");
        throw new Error(`Search API returned HTTP ${res.status}.`);
      }

      const data = await res.json();
      const results = (data.results ?? []).map((r: Record<string, unknown>) => ({
        id: r.url as string,
        title: r.title as string,
        snippet: r.snippet as string,
        uri: r.url as string,
        sourceType: "web" as const,
      }));

      console.log(`[web_source.search] Got ${results.length} results`);
      return typeof options?.limit === "number" ? results.slice(0, options.limit) : results;
    } catch (err) {
      clearTimeout(timeout);
      if (err instanceof Error && err.name === "AbortError") throw new Error("Search timed out.");
      throw err;
    }
  },

  async fetch(idOrUri): Promise<SourceDocument> {
    if (!idOrUri?.trim()) throw new Error("url is required and cannot be empty.");
    if (!idOrUri.startsWith("http://") && !idOrUri.startsWith("https://")) {
      throw new Error(`Invalid URL "${idOrUri}". Must start with http:// or https://.`);
    }

    const apiKey = requireTinyFishApiKey("Page fetch");
    console.log(`[web_source.fetch] Fetching: ${idOrUri}`);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch("https://api.fetch.tinyfish.ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": apiKey,
          "X-TF-Request-Origin": "bigset",
        },
        body: JSON.stringify({ urls: [idOrUri], format: "markdown" }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        const body = await res.text();
        console.error(`[web_source.fetch] API error ${res.status}:`, body.slice(0, 200));
        if (res.status === 429) throw new Error("Fetch rate limit hit.");
        if (res.status === 401) throw new Error("Invalid TINYFISH_API_KEY.");
        throw new Error(`Fetch API returned HTTP ${res.status}.`);
      }

      const data = await res.json();
      if (data.errors?.length > 0) {
        const err = data.errors[0];
        const hints: Record<string, string> = {
          bot_blocked: "This site blocks automated access.",
          timeout: "Page took too long to load.",
          target_unreachable: "Could not connect to this site.",
          page_not_found: "Page not found (404).",
          target_http_error: `Site returned HTTP ${err.status ?? "error"}.`,
        };
        throw new Error(hints[err.error] ?? `Fetch failed: ${err.error}.`);
      }

      const page = data.results?.[0];
      if (!page?.text) throw new Error("Page loaded but had no extractable text content.");

      const fullText = page.text as string;
      const text = fullText.length > MAX_FETCH_CHARS
        ? `${fullText.slice(0, MAX_FETCH_CHARS)}\n\n[Truncated — showing first ${MAX_FETCH_CHARS} of ${fullText.length} chars]`
        : fullText;

      console.log(`[web_source.fetch] Got ${fullText.length} chars from "${page.title}" (returning ${text.length})`);
      return {
        id: idOrUri,
        title: (page.title as string | undefined) ?? idOrUri,
        uri: idOrUri,
        sourceType: "web",
        text,
      };
    } catch (err) {
      clearTimeout(timeout);
      if (err instanceof Error && err.name === "AbortError") throw new Error("Page fetch timed out.");
      throw err;
    }
  },
};
