/* Client-side draft validation only; the existing bot remains authoritative. */
export type SuggestionKind = 'resource' | 'mcq-explanation';
export function makeSuggestionDraft(kind: SuggestionKind, input: Record<string, string>) {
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
