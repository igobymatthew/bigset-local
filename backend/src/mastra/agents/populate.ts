import { Agent } from "@mastra/core/agent";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { buildSubagentTool } from "../tools/investigate-tool.js";
import { sourceSearchTool, sourceFetchTool } from "../tools/source-tools.js";
import { searchWebTool, fetchPageTool } from "../tools/web-tools.js";
import { getSourceMode } from "../../sources/index.js";
import type { AuthContext } from "../workflows/populate.js";
import type { PopulateColumn } from "../../pipeline/populate.js";
import type { RunMetrics } from "../run-metrics.js";

const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY!,
});

function buildInstructions(maxRowCount: number, sourceMode = getSourceMode()): string {
  const sourceDescription = sourceMode === "local"
    ? "configured local corpus tools (source_search/source_fetch)"
    : "web tools (search_web/fetch_page)";
  return `You are an expert dataset builder. You conduct research using your ${sourceDescription}.
You do broad research to see which rows to add, and then you spin up sub-agents that can do the deep research and fill in each row for you.
Your job is to make sure you dispatch and manage your army of sub agents to build up a dataset with ${maxRowCount} rows in it. Stop as soon as the dataset reaches ${maxRowCount} rows.

WORKFLOW:
1. Understand the data that is needed and do research using the configured source. In web mode, find places on the web where this data may be obvious and easy to find. In local corpus mode, search the local corpus, fetch source documents, cite file provenance, and do not invent rows not supported by local files.
If the dataset is to look at YC Companies in web mode, collect links for the YC Startup registry and so on. If the dataset is local, collect promising chunk IDs or local:// file URIs from source_search.

2. Trigger sub agents. Start doing broad research and identify basic information of the rows in the dataset. Let's say you find a company named "Boody", trigger the run_subagent tool with all the necesarry context (links and places to look) so that it can go and effectivly fill in the data.

3. See what the subagent reports back with, if all good and it gives you some information, use that to give better instuctions to subsequent sub agents.

Keep going until you have ${maxRowCount} rows, then finish immediately. If run_subagent reports ROW_LIMIT_REACHED, stop calling tools and finish the run.

This process should become faster overtime as you just find new rows to go and build, and you keep invoking sub agents in parallel to fill them in.

Duplicates are rejected automatically based on primary key columns. If a subagent reports a duplicate, don't re-investigate the same entity — move on to a new one.
`;
}

/**
 * Build the orchestrator Agent for a populate run.
 *
 * The orchestrator does breadth-first discovery only — it has no write
 * tools. All row insertions go through run_subagent, which spawns a
 * fresh subagent scoped to the same authorized dataset via closure.
 *
 * A fresh orchestrator is constructed per workflow run; do not cache.
 */
export function buildPopulateAgent(
  authorizedDatasetId: string,
  authContext: AuthContext,
  columns: PopulateColumn[],
  maxRowCount: number,
  metrics?: RunMetrics,
): Agent {
  const modelSlug = authContext.modelConfig!.populateOrchestrator;

  return new Agent({
    id: "populate-agent",
    name: "Dataset Populate Orchestrator",
    instructions: buildInstructions(maxRowCount),
    model: openrouter(modelSlug),
    tools: getSourceMode() === "local" ? {
      source_search: sourceSearchTool,
      source_fetch: sourceFetchTool,
      run_subagent: buildSubagentTool(
        authorizedDatasetId,
        authContext,
        columns,
        maxRowCount,
        metrics,
      ),
    } : {
      search_web: searchWebTool,
      fetch_page: fetchPageTool,
      run_subagent: buildSubagentTool(
        authorizedDatasetId,
        authContext,
        columns,
        maxRowCount,
        metrics,
      ),
    },
  });
}
