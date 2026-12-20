/* One paper as plain text, for a student's own AI (see lib/papers/aiText.ts). */
import type { APIRoute } from 'astro';
import { asText, paperText, siteRoot, textSubjects } from '../../../../lib/papers/aiText';
import { paperSlug, papersForUnit } from '../../../../lib/papers/registry';

export const getStaticPaths = () => textSubjects.flatMap((s) => s.units.flatMap((u) => papersForUnit(s.id, u.code).map((p) => ({
  params: { subject: s.id, unit: u.code.toLowerCase(), paper: paperSlug(p) }, props: { s, u, p },
}))));

export const GET: APIRoute = ({ props, site }) => asText(paperText(props.s, props.u, props.p, siteRoot(site)));
