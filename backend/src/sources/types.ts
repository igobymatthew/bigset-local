export type SourceMode = "web" | "local";

export interface SourceSearchResult {
  id: string;
  title: string;
  uri: string;
  sourceType: "web" | "file";
  score?: number;
  snippet?: string;
  metadata?: Record<string, unknown>;
}

export interface SourceDocument {
  id: string;
  title: string;
  uri: string;
  sourceType: "web" | "file";
  text: string;
  metadata?: Record<string, unknown>;
}

export interface SourceProvider {
  mode: SourceMode;
  search(query: string, options?: { limit?: number }): Promise<SourceSearchResult[]>;
  fetch(idOrUri: string): Promise<SourceDocument>;
}
