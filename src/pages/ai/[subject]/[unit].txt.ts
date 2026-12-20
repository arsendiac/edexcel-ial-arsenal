/* A unit's papers as plain text, for a student's own AI (see lib/papers/aiText.ts). */
import type { APIRoute } from 'astro';
import { asText, siteRoot, textSubjects, unitText } from '../../../lib/papers/aiText';

export const getStaticPaths = () => textSubjects.flatMap((s) =>
  s.units.map((u) => ({ params: { subject: s.id, unit: u.code.toLowerCase() }, props: { s, u } })));

export const GET: APIRoute = ({ props, site }) => asText(unitText(props.s, props.u, siteRoot(site)));
