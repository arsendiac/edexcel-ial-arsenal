/* What the contribution form knows about the site, so a student picks a paper, question or resource from a list instead
   of typing our codes, and hears about a mistake before posting rather than from the bot afterwards. The lists are
   static files built with the site (src/pages/suggest/), fetched only once the form needs them.
   pipeline/contribute.py stays the authority: these checks repeat its rules and must not be stricter. */

/** [label], or [label, answer] for an MCQ; the answer is '' while its mark scheme isn't out. */
export type SuggestPart = [label: string, answer?: string];
export interface SuggestPaper { id: string; unit: string; name: string; noMs?: true; questions: [number: number, parts: SuggestPart[]][] }
export interface SubjectData { papers: SuggestPaper[]; groups: { unit: string; points: string[] }[] }
export interface SuggestResource { id: string; subject: string; title: string; creator: string; url: string }

const loading = new Map<string, Promise<unknown>>();
const ready = new Map<string, unknown>();
function load<T>(name: string): Promise<T> {
  if (!loading.has(name)) {
    loading.set(name, fetch(`/suggest/${name}.json`).then(async (r) => {
      if (!r.ok) throw new Error(`no ${name} list`);
      const data = await r.json();
      ready.set(name, data);
      return data;
    }).catch((e) => { loading.delete(name); throw e; }));   // so the next try asks again
  }
  return loading.get(name) as Promise<T>;
}
export const loadSubject = (subject: string) => load<SubjectData>(subject);
export const loadResources = () => load<SuggestResource[]>('resources');
/** The list if it has arrived, without waiting for it. */
export const subjectNow = (subject: string) => ready.get(subject) as SubjectData | undefined;
export const resourcesNow = () => ready.get('resources') as SuggestResource[] | undefined;

/** How this subject writes its spec points: 1–22 in Physics, 1.1–1.12 in Chemistry, P1.1.1–P1.1.12 in Maths. */
export function pointsExample(data: SubjectData) {
  const { unit, points } = data.groups[0];
  return { some: points.slice(0, 2).join(', '), range: `${points[0]}-${points.at(-1)}`, unit };
}

/** What's wrong with a list of spec points, or '' when it's fine (parse_points in contribute.py). */
export function pointsProblem(data: SubjectData, subject: string, text: string, units = false): string {
  const order = data.groups.flatMap((g) => g.points);
  const at = new Map(order.map((p, i) => [p, i]));
  const codes = new Set(units ? data.groups.map((g) => g.unit) : []);
  const ids = new Set<string>();
  for (const raw of text.replace(/\s*[-\u2013]\s*/g, '-').split(/[,;\s]+/)) {
    const id = raw.replace(/\.+$/, '');
    if (!id) continue;
    const [from, to] = id.split('-');
    const a = at.get(from), b = at.get(to);
    if (a !== undefined && b !== undefined && a <= b) order.slice(a, b + 1).forEach((p) => ids.add(p));
    else ids.add(units && codes.has(id.toUpperCase()) ? id.toUpperCase() : id);
  }
  const eg = pointsExample(data);
  if (!ids.size) return `Give the spec point numbers, like ${eg.some}.`;
  const bad = [...ids].filter((id) => !at.has(id) && !codes.has(id));
  if (bad.length) return `${bad.join(', ')} ${bad.length > 1 ? "aren't" : "isn't a"} ${subject} spec point${bad.length > 1 ? 's' : ''}. They look like ${eg.some}.`;
  const topics = new Set([...ids].map((id) => data.groups.findIndex((g) => g.points.includes(id)) + (codes.has(id) ? id : '')));
  if (ids.size > 6 && !(units && topics.size === 1)) {
    return units ? `That's ${ids.size} spec points. Give up to 6, all from one topic (like ${eg.range}), or a unit code (like ${eg.unit}) for a whole unit.`
      : `That's ${ids.size} spec points. A part can have up to 6.`;
  }
  return '';
}

/** What's wrong with a link to share, or ''. The bot looks much harder; this catches what a student can fix. */
export function linkProblem(text: string, known?: SuggestResource[]): string {
  let link: URL;
  try { link = new URL(text.trim()); } catch { return 'Enter the full link, starting with https://'; }
  if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) return 'Use a public http(s) link without a username or password in it.';
  if (!/\.[a-z][a-z\d-]+$/i.test(link.hostname) || link.port) return 'Use a link that anyone can open, like https://example.com/notes';
  const bare = (s: string) => s.trim().replace(/\/+$/, '');
  const same = known?.find((r) => bare(r.url) === bare(text));
  return same ? `That link is already on the site: "${same.title}".` : '';
}
