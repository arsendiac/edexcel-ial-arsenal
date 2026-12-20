/* Live tools: things the page that's open right now lets Kernel do. A lab registers its own tools while it is mounted
   (build this circuit, add this reagent, run this synthesis) and Kernel offers them to the AI next to its site-wide
   tools. Labs stay independent of Kernel: they only import this tiny module.

   In a lab component:
     import { provideKernelTools } from '../../lib/kernel/live';
     onMount(() => provideKernelTools('circuit', 'Circuit Builder: …what the student sees, what the tools do…', [
       { name: 'circuit_build', description: '…', parameters: { type: 'object', properties: {…} }, run: (args) => '…result text…' },
     ]));
   Tool names should start with the lab's scope so they never clash. `run` may be async, and returns text for the AI
   (what happened, and anything the student should now see), or { text, images }. Throw an Error with a helpful
   message when the arguments don't make sense; the AI sees the message and can try again. */

import type { ToolDef, ToolResult } from '../ai';

export interface LiveTool extends ToolDef {
  run(args: Record<string, unknown>): string | ToolResult | Promise<string | ToolResult>;
}

interface Provider { scope: string; about: string; tools: LiveTool[] }
const providers = new Map<string, Provider>();
const watchers = new Set<() => void>();
const changed = () => watchers.forEach((f) => f());

/** Calls `f` whenever a lab's tools come or go (webmcp.ts passes them on to the browser's own AI). */
export function onLiveTools(f: () => void) { watchers.add(f); }

/** Register a lab's tools for as long as it is on screen. Returns the unregister function (return it from onMount). */
export function provideKernelTools(scope: string, about: string, tools: LiveTool[]): () => void {
  const p = { scope, about, tools };
  providers.set(scope, p);
  changed();
  return () => { if (providers.get(scope) === p) { providers.delete(scope); changed(); } };
}

/** The live tools right now, and a description of each lab offering them (for the system prompt). */
export function liveTools(): { defs: ToolDef[]; about: string[] } {
  const all = [...providers.values()];
  return {
    defs: all.flatMap((p) => p.tools.map(({ name, description, parameters }) => ({ name, description, parameters }))),
    about: all.map((p) => p.about),
  };
}

export function findLiveTool(name: string): LiveTool | undefined {
  for (const p of providers.values()) { const t = p.tools.find((x) => x.name === name); if (t) return t; }
  return undefined;
}

/* Models often send "p + p" where a tool wants ["p", "p"], "5" for 5 or "true" for true. Coerce each argument to
   its declared type before the lab sees it, so every lab tolerates this without its own checks. */
type Schema = { type?: string; items?: Schema; properties?: Record<string, Schema> };
function coerce(v: unknown, sc: Schema | undefined): unknown {
  if (!sc || v === undefined || v === null) return v;
  if (sc.type === 'array' && typeof v === 'string') {
    const s = v.trim();
    if (s.startsWith('[')) { try { const j = JSON.parse(s); if (Array.isArray(j)) return j.map((x) => coerce(x, sc.items)); } catch { /* not JSON */ } }
    // a list of pairs: "1,2; 3,4", "(1,2), (3,4)" or one pair per line
    const it = sc.items;
    if (it?.type === 'array' || (it?.type === 'object' && it.properties)) {
      const groups = (s.includes('(') ? [...s.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]) : s.split(/\s*[;\n]\s*/)).filter((g) => g.trim());
      if (it.type === 'array') return groups.map((g) => coerce(g, it));
      // "1,2" against { x, y }: the values in the order the properties are declared
      const keys = Object.keys(it.properties!);
      return groups.map((g) => coerce(Object.fromEntries(g.split(/\s*,\s*/).map((v, i) => [keys[i], v])), it));
    }
    // separators need spaces round "+" and "and", so particle names like "pi+" or "e+" stay whole
    return s ? s.split(/\s*[,;]\s*|\s+\+\s+|\s+and\s+/).filter(Boolean).map((x) => coerce(x, sc.items)) : [];
  }
  if (sc.type === 'array' && Array.isArray(v)) return v.map((x) => coerce(x, sc.items));
  if ((sc.type === 'number' || sc.type === 'integer') && typeof v === 'string' && /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(v)) return Number(v);
  if (sc.type === 'boolean' && typeof v === 'string' && /^(true|false)$/i.test(v.trim())) return v.trim().toLowerCase() === 'true';
  if (sc.type === 'object' && typeof v === 'string' && v.trim().startsWith('{')) { try { return coerce(JSON.parse(v), sc); } catch { return v; } }
  if (sc.type === 'object' && v && typeof v === 'object' && !Array.isArray(v) && sc.properties) {
    const o: Record<string, unknown> = { ...(v as Record<string, unknown>) };
    for (const [k, s2] of Object.entries(sc.properties)) if (k in o) o[k] = coerce(o[k], s2);
    return o;
  }
  return v;
}

export async function runLiveTool(t: LiveTool, args: Record<string, unknown>): Promise<ToolResult> {
  try {
    const r = await t.run(coerce(args, { type: 'object', ...(t.parameters as Schema) }) as Record<string, unknown>);
    return typeof r === 'string' ? { text: r } : r;
  } catch (e) {
    return { text: `That didn't work: ${(e as Error).message}` };
  }
}
