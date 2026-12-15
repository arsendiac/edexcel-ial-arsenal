/* Keep the draft client-side. GitHub dropdown choices are included in the text for confirmation, not assumed prefilled. */
export interface CorrectionInput {
  part: string; what: string; answer: string; topics: string; details: string; credit: string; name: string;
}
export function makeCorrectionDraft(base: string, input: CorrectionInput) {
  const types = ["The MCQ answer is wrong", "The topic tags are wrong", "A picture is cut off, missing or wrong", "The mark scheme doesn't match the question", "Something else"];
  const credits = ["My GitHub username", "The name below", "Don't credit me"];
  const details = input.details.trim();
  const topics = input.what === types[1] ? input.topics.trim() : "";
  const answer = input.what === types[0] ? input.answer : "";
  const name = input.credit === credits[1] ? input.name.trim() : "";
  if (!types.includes(input.what) || !credits.includes(input.credit) || !details || !input.part || details.length > 1000 || topics.length > 160 || name.length > 60) throw new Error("Check the required fields.");
  if (input.what === types[0] && !/^[A-D]$/.test(answer)) throw new Error("Choose the corrected MCQ answer.");
  if (input.what === types[1] && !topics) throw new Error("Enter the corrected topic codes.");
  if (input.credit === credits[1] && !name) throw new Error("Enter the name to credit.");
  const url = new URL(base);
  if (url.origin !== "https://github.com" || url.pathname !== "/TheCodeHeist/edexcel-ial-arsenal/issues/new" || url.searchParams.get("template") !== "correction.yml") throw new Error("Invalid correction form.");
  const paper = url.searchParams.get("paper") || "";
  const page = url.searchParams.get("page") || "";
  const note = ["Correction type: " + input.what, answer && "Correct MCQ answer: " + answer, topics && "Correct topics: " + topics, "Credit: " + input.credit, name && "Name: " + name].filter(Boolean).join("\n") + "\n\n" + details;
  url.searchParams.set("part", input.part);
  url.searchParams.set("title", "Fix: " + paper + " " + input.part);
  url.searchParams.set("details", note);
  for (const [key, value] of [["topics", topics], ["name", name]]) {
    if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
  }
  return { text: "Paper: " + paper + "\nQuestion or part: " + input.part + "\nPage: " + page + "\n\n" + note, url: url.toString() };
}

export function normalizeCorrectionContext(paper: string,part: string) {
 const id=paper.trim().toUpperCase(),label=part.trim().toLowerCase();
 if(!/^W[A-Z]{2}\d{2}_\d{4}_\d{2}(?:_[A-Z])?$/.test(id))throw Error("Enter a paper code such as WPH11_2019_01.");
 if(!/^[1-9]\d{0,2}(?:\([a-z]{1,6}\))*$/.test(label))throw Error("Enter a question or part such as 3 or 12(b)(i).");
 return {paper:id,part:label,question:Number(label.match(/^\d+/)![0])};
}
