/* Client-side draft validation only; the existing bot remains authoritative. */
export type SuggestionKind = 'resource' | 'mcq-explanation' | 'recall' | 'feedback';
export interface RecallQuestion { kind: string; q: string; answer: string; options: string[]; correct: number; why: string; }
export function makeSuggestionDraft(kind: SuggestionKind, input: Record<string, string>, items: RecallQuestion[] = []) {
  if (kind === 'recall' || kind === 'feedback') return makeExtraSuggestionDraft(kind, input, items);
  const line=(key: string,max: number,min=0)=>{
    const value=(input[key]??"").replace(/\s+/gu," ").trim();
    if(value.length<min||value.length>max)throw Error("Check "+key.replace(/_/g," ")+".");
    return value;
  };
  const credit=line("credit",40,1);
  if(!["Don't credit me","The name below","My GitHub username"].includes(credit))throw Error("Choose a credit option.");
  const name=credit==="The name below"?line("name",40,1):"";
  if(input.checks!=="yes")throw Error("Confirm the required check.");
  let title;
  const fields: string[][]=[];
  const prefill: Record<string, string>={};
  if(kind==="resource"){
    const subject=line("subject",20,1),points=line("points",300,1),url=line("url",500,1),label=line("title",120,1),type=line("type",40,1),creator=line("creator",80,1),time=line("time",8),why=line("why",600,10);
    if(!["Physics","Chemistry","Biology","Maths"].includes(subject))throw Error("Choose a subject.");
    if(!/^https?:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(url))throw Error("Enter the original http(s) link.");
    if(!["Video","Lecture or playlist","Notes or revision sheet","Worked examples","Interactive or simulation","Something else"].includes(type))throw Error("Choose a resource type.");
    if(time&&!/^(?:\d{1,2}:)?\d{1,2}:\d{2}$/.test(time))throw Error("Use a time like 2:15 or 1:02:15.");
    title="Resource: "+label;
    fields.push(["Subject",subject],["Spec points",points],["Link",url],["Title",label],["Type",type],["Made by",creator],["Start at",time],["Why it's good",why],["Checks","[x] Links to the creator's original work."]);
    Object.assign(prefill,{subject,points,url,creator,time,why});
  }else if(kind==="mcq-explanation"){
    const paper=line("paper",32,1).toUpperCase(),part=line("part",40,1).toLowerCase(),idea=line("idea",300),right=line("right",700,20);
    if(!/^W[A-Z]{2}\d{2}_\d{4}_\d{2}(?:_[A-Z])?$/.test(paper))throw Error("Enter a paper code such as WPH11_2019_01.");
    if(!/^\d+(?:\([a-z]+\))*$/.test(part))throw Error("Enter a question or part like 3 or 12(b)(i).");
    const wrong=["A","B","C","D"].map(L=>[L,line("wrong_"+L,500)]);
    const count=wrong.filter(([,value])=>!!value).length;
    if(count<1||count>3)throw Error("Explain at least one wrong option and leave the correct option empty.");
    title="MCQ explanation: "+paper+" "+part;
    fields.push(["Paper",paper],["Question or part",part],["The key idea",idea],["Why the answer is right",right],...wrong.map(([L,value])=>["Why "+L+" is wrong",value]),["Checks","[x] Wrote it myself and checked the mark scheme."]);
    Object.assign(prefill,{paper,part,idea,right},Object.fromEntries(wrong.map(([L,value])=>["wrong_"+L,value])));
  }else throw Error("Unknown contribution type.");
  fields.push(["Credit",credit],["Name to show",name]);
  if(name)Object.assign(prefill,{name});
  return {title,prefill,text:fields.map(([label,value])=>label+": "+(value||"(blank)")).join("\n\n")};
}

export function formatRecallQuestions(items: RecallQuestion[]) {
  if(items.length<1||items.length>10)throw Error("Add one to ten questions.");
  const seen=new Set();
  return items.map((item,i)=>{
    const n=i+1;
    const line=(value: string,max: number,min=0)=>{
      const clean=(value||"").replace(/\s+/gu," ").trim();
      if(clean.length<min||clean.length>max)throw Error("Check the length of question "+n+" and its answers.");
      return clean;
    };
    const q=line(item.q,300,8),why=line(item.why,400);
    if(seen.has(q.toLowerCase()))throw Error("Question "+n+" repeats another question.");
    seen.add(q.toLowerCase());
    const lines=["Q: "+q];
    if(item.kind==="card")lines.push("A: "+line(item.answer,400,1));
    else if(item.kind==="mcq"){
      const opts=item.options.map(value=>line(value,150));
      const active=opts.filter(Boolean);
      if(opts.length!==5||active.length<2||!Number.isInteger(item.correct)||item.correct<0||item.correct>=opts.length||!opts[item.correct])throw Error("Question "+n+": add two to five options and choose the correct one.");
      if(new Set(active.map(x=>x.toLowerCase())).size!==active.length)throw Error("Question "+n+" has duplicate options.");
      opts.forEach((value,index)=>{if(value)lines.push((index===item.correct?"* ":"- ")+value);});
    }else throw Error("Choose a question type.");
    if(why)lines.push("Why: "+why);
    return lines.join("\n");
  }).join("\n\n");
}

function makeExtraSuggestionDraft(kind: 'recall' | 'feedback', input: Record<string, string>, items: RecallQuestion[]): {title: string; prefill: Record<string, string>; text: string} {
  const clean=(key: string,max: number,min=0,multiline=false)=>{
    const raw=input[key]||"";
    const value=(multiline?raw.replace(/\r\n?/g,"\n"):raw.replace(/\s+/gu," ")).trim();
    if(value.length<min||value.length>max)throw Error("Check "+key+".");
    return value;
  };
  if(kind==="feedback"){
    const type=clean("kind",40,1),details=clean("details",3000,1,true),page=clean("page",500);
    if(!["Something's broken","An idea","Something else"].includes(type))throw Error("Choose a feedback type.");
    if(page&&!/^https?:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(page))throw Error("Enter a full page URL, or leave it blank.");
    return {title:"Feedback: "+type,prefill:{details,page},text:"What kind?: "+type+"\n\nTell us more:\n"+details+"\n\nPage: "+(page||"(blank)")};
  }
  if(kind!=="recall")throw Error("Unknown contribution type.");
  const resource=clean("resource",500,1),credit=clean("credit",40,1);
  if(!/^r\d+$/i.test(resource)&&!/^https?:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(resource))throw Error("Enter an existing resource code, such as r12, or its link.");
  if(!["Don't credit me","The name below","My GitHub username"].includes(credit))throw Error("Choose a credit option.");
  if(input.checks!=="yes")throw Error("Confirm you wrote and checked the questions.");
  const name=credit==="The name below"?clean("name",40,1):"";
  const questions=formatRecallQuestions(items);
  return {title:"Recall: "+resource.slice(0,120),prefill:{resource,questions,name},text:"Resource: "+resource+"\n\nQuestions:\n"+questions+"\n\nChecks: [x] Wrote and checked every answer.\n\nCredit: "+credit+"\n\nName to show: "+(name||"(blank)")};
}
