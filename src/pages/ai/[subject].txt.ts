/* A subject's units as plain text, for a student's own AI (see lib/papers/aiText.ts). */
import type { APIRoute } from 'astro';
import { asText, siteRoot, subjectText, textSubjects } from '../../lib/papers/aiText';

export const getStaticPaths = () => textSubjects.map((s) => ({ params: { subject: s.id }, props: { s } }));

export const GET: APIRoute = ({ props, site }) => asText(subjectText(props.s, siteRoot(site)));
