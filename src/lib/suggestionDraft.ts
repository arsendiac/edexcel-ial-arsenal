/* Client-side draft validation only; the existing bot remains authoritative. */
import type { ContributionDraft, ContributionKind } from './contribute.ts';

export type SuggestionKind = Exclude<ContributionKind, 'correction'>;
export interface RecallQuestion { kind: string; q: string; answer: string; options: string[]; correct: number; why: string; }
const problem=(message: string,field?: string,question?: number)=>Object.assign(Error(message),{field,question});
/** Why an answer's length isn't right, in words a student can act on. */
const lengthProblem=(length: number,max: number,min: number)=>!length?"This is empty.":length<min?"Say a little more: at least "+min+" characters.":"Keep this under "+max.toLocaleString("en-GB")+" characters.";
export function makeSuggestionDraft(kind: SuggestionKind, input: Record<string, string>, items: RecallQuestion[] = []): ContributionDraft {
  if (kind === 'recall' || kind === 'feedback') return makeExtraSuggestionDraft(kind, input, items);
  const line=(key: string,max: number,min=0)=>{
    const value=(input[key]??"").replace(/\s+/gu," ").trim();
    if(value.length<min||value.length>max)throw problem(lengthProblem(value.length,max,min),key);
    return value;
  };
  const credit=line("credit",40,1);
  if(!["Don't credit me","The name below","My GitHub username"].includes(credit))throw problem("Choose a credit option.","credit");
  const name=credit==="The name below"?line("name",40,1):"";
  if(input.checks!=="yes")throw problem("Confirm the required check.","checks");
  let title;
  const fields: ContributionDraft['fields']=[];
  if(kind==="resource"){
    const subject=line("subject",20,1),points=line("points",300,1),url=line("url",500,1),label=line("title",120,1),type=line("type",40,1),creator=line("creator",80,1),time=line("time",8),why=line("why",600,10);
    if(!["Physics","Chemistry","Biology","Maths"].includes(subject))throw problem("Choose a subject.","subject");
    if(!/^https?:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(url))throw problem("Enter the original http(s) link.","url");
    if(!["Video","Lecture or playlist","Notes or revision sheet","Worked examples","Interactive or simulation","Something else"].includes(type))throw problem("Choose a resource type.","type");
    if(time&&!/^(?:\d{1,2}:)?\d{1,2}:\d{2}$/.test(time))throw problem("Use a time like 2:15 or 1:02:15.","time");
    title="Resource: "+label;
    fields.push(["Subject",subject],["Spec points",points],["Link",url],["Title",label],["Type",type],["Made by",creator],["Start at",time],["Why it's good",why],["Checks","- [x] This links to the original, made and shared by its creator (not a re-upload of someone else's work)."]);
  }else if(kind==="mcq-explanation"){
    const paper=line("paper",32,1).toUpperCase(),part=line("part",40,1).toLowerCase(),idea=line("idea",300),right=line("right",700,20);
    if(!/^W[A-Z]{2}\d{2}_\d{4}_\d{2}(?:_[A-Z])?$/.test(paper))throw problem("Choose a paper.","paper");
    if(!/^\d+(?:\([a-z]+\))*$/.test(part))throw problem("Choose a question or part.","part");
    const wrong=["A","B","C","D"].map(L=>[L,line("wrong_"+L,500)]);
    const count=wrong.filter(([,value])=>!!value).length;
    if(count<1||count>3)throw problem(count?"Leave the correct option empty.":"Explain at least one wrong option.","wrong");
    title="MCQ explanation: "+paper+" "+part;
    fields.push(["Paper",paper],["Question or part",part],["The key idea",idea],["Why the answer is right",right],...wrong.map(([L,value]): [string,string]=>["Why "+L+" is wrong",value]),["Checks","- [x] I wrote or improved this myself and checked it against the mark scheme."]);
  }else throw Error("Unknown contribution type.");
  fields.push(["Credit",credit],["Name to show",name]);
  return {title,fields};
}

export function formatRecallQuestions(items: RecallQuestion[]) {
  if(items.length<1||items.length>10)throw Error("Add one to ten questions.");
  const seen=new Set();
  return items.map((item,i)=>{
    const n=i+1;
    const line=(value: string,max: number,min=0)=>{
      const clean=(value||"").replace(/\s+/gu," ").trim();
      if(clean.length<min||clean.length>max)throw problem("Question "+n+": "+(clean.length<min?(clean.length?"the question is very short.":"something is empty."):"something is too long."),undefined,n);
      return clean;
    };
    const q=line(item.q,300,8),why=line(item.why,400);
    if(seen.has(q.toLowerCase()))throw problem("Question "+n+" repeats another question.",undefined,n);
    seen.add(q.toLowerCase());
    const lines=["Q: "+q];
    if(item.kind==="card")lines.push("A: "+line(item.answer,400,1));
    else if(item.kind==="mcq"){
      const opts=item.options.map(value=>line(value,150));
      const active=opts.filter(Boolean);
      if(opts.length!==5||active.length<2||!Number.isInteger(item.correct)||item.correct<0||item.correct>=opts.length||!opts[item.correct])throw problem("Question "+n+": add two to five options and choose the correct one.",undefined,n);
      if(new Set(active.map(x=>x.toLowerCase())).size!==active.length)throw problem("Question "+n+" has the same option twice.",undefined,n);
      opts.forEach((value,index)=>{if(value)lines.push((index===item.correct?"* ":"- ")+value);});
    }else throw Error("Choose a question type.");
    if(why)lines.push("Why: "+why);
    return lines.join("\n");
  }).join("\n\n");
}

function makeExtraSuggestionDraft(kind: 'recall' | 'feedback', input: Record<string, string>, items: RecallQuestion[]): ContributionDraft {
  const clean=(key: string,max: number,min=0,multiline=false)=>{
    const raw=input[key]||"";
    const value=(multiline?raw.replace(/\r\n?/g,"\n"):raw.replace(/\s+/gu," ")).trim();
    if(value.length<min||value.length>max)throw problem(lengthProblem(value.length,max,min),key);
    return value;
  };
  if(kind==="feedback"){
    const type=clean("kind",40,1),details=clean("details",3000,1,true),page=clean("page",500);
    if(!["Something's broken","An idea","Something else"].includes(type))throw problem("Choose a feedback type.","kind");
    if(page&&!/^https?:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(page))throw problem("Enter a full page URL, or leave it blank.","page");
    return {title:"Feedback: "+type,fields:[["What kind?",type],["Tell us more",details],["Page",page]]};
  }
  if(kind!=="recall")throw Error("Unknown contribution type.");
  const resource=clean("resource",500,1),credit=clean("credit",40,1);
  if(!/^r\d+$/i.test(resource)&&!/^https?:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(resource))throw problem("Choose a resource.","resource");
  if(!["Don't credit me","The name below","My GitHub username"].includes(credit))throw problem("Choose a credit option.","credit");
  if(input.checks!=="yes")throw problem("Confirm you wrote and checked the questions.","checks");
  const name=credit==="The name below"?clean("name",40,1):"";
  const questions=formatRecallQuestions(items);
  return {title:"Recall: "+resource.slice(0,120),fields:[["Resource",resource],["Questions",questions],
    ["Checks","- [x] I wrote these myself and checked every answer against the resource and the spec."],["Credit",credit],["Name to show",name]]};
}
