/* WebMCP: lets an AI built into the browser use this site's tools directly (find a paper, open a question, build a mock,
   drive a lab) instead of guessing from a screenshot. Spec: https://webmachinelearning.github.io/webmcp/
   Very few browsers have it yet, so this file only looks for it. The tools (kernel/webmcp.ts) load only where it exists,
   and every other browser pays for nothing but this check. */

/** What a page hands the browser for one tool. */
export interface WebTool {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean; untrustedContentHint?: boolean };
  execute(args: Record<string, unknown> | undefined, client?: { signal?: AbortSignal }): Promise<string>;
}
export interface WebMcp {
  registerTool(tool: object, options: { signal: AbortSignal }): Promise<void> | void;
  waitForToolsUntil?(ready: Promise<unknown>): void;
}

/** The browser's side of it. The spec has moved it from `document.modelContext`, where Chrome and Edge have it, to
    `window.toolManager`, so look in both places. */
function find(): WebMcp | null {
  const spec = (window as { toolManager?: WebMcp }).toolManager;
  const chrome = (document as { modelContext?: WebMcp }).modelContext;
  return [spec, chrome].find((m) => typeof m?.registerTool === 'function') ?? null;
}

/** Once per page load. Pages swapped in by the soft navigation keep the tools. */
export function initWebMcp() {
  const api = find();
  if (!api) return;
  const ready = import('./kernel/webmcp').then((m) => m.offerTools(api)).catch(() => { /* an extra: the page works without it */ });
  // an agent that arrives early waits for the tools rather than deciding there are none
  try { api.waitForToolsUntil?.(ready); } catch { /* not in this version */ }
}
