/* Checks a correction before it's posted. Client-side only; pipeline/contribute.py stays the authority. */
import { paperPage, type ContributionDraft } from './contribute.ts';

const problem = (message: string, field?: string) => Object.assign(new Error(message), { field });

export interface CorrectionInput {
  paper: string; part: string; what: string; answer: string; topics: string; details: string; credit: string; name: string;
}
export function makeCorrectionDraft(input: CorrectionInput): ContributionDraft {
  const types = ["The MCQ answer is wrong", "The topic tags are wrong", "A picture is cut off, missing or wrong", "The mark scheme doesn't match the question", "Something else"];
  const credits = ["My GitHub username", "The name below", "Don't credit me"];
  const { paper, part, question } = normalizeCorrectionContext(input.paper, input.part);
  const details = input.details.trim();
  const topics = input.what === types[1] ? input.topics.trim() : "";
  const answer = input.what === types[0] ? input.answer : "";
  const name = input.credit === credits[1] ? input.name.trim() : "";
  if (!types.includes(input.what)) throw problem("Choose what's wrong.", "what");
  if (!credits.includes(input.credit)) throw problem("Choose a credit option.", "credit");
  if (details.replace(/\s+/g, " ").length < 10) throw problem("Say a little more: at least 10 characters.", "details");
  if (details.length > 1000) throw problem("Keep this under 1,000 characters.", "details");
  if (topics.length > 160) throw problem("Keep this under 160 characters.", "topics");
  if (name.length > 40) throw problem("Keep the name under 40 characters.", "name");
  if (input.what === types[0] && !/^[A-D]$/.test(answer)) throw problem("Choose the corrected MCQ answer.", "answer");
  if (input.what === types[1] && !topics) throw problem("Enter the corrected topic codes.", "topics");
  if (input.credit === credits[1] && !name) throw problem("Enter the name to credit.", "name");
  return { title: `Fix: ${paper} ${part}`, fields: [["Paper", paper], ["Question or part", part], ["What's wrong?", input.what],
    ["Correct MCQ answer", answer], ["Correct topics", topics], ["Tell us more", details], ["Page", paperPage(paper, question)],
    ["Credit", input.credit], ["Name to show", name]] };
}

export function normalizeCorrectionContext(paper: string,part: string) {
 const id=paper.trim().toUpperCase(),label=part.trim().toLowerCase();
 if(!/^W[A-Z]{2}\d{2}_\d{4}_\d{2}(?:_[A-Z])?$/.test(id))throw problem("Choose a paper.","paper");
 if(!/^[1-9]\d{0,2}(?:\([a-z]{1,6}\))*$/.test(label))throw problem("Choose a question or part.","part");
 return {paper:id,part:label,question:Number(label.match(/^\d+/)![0])};
}
