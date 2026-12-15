/* OFFLINE CONTRACT ONLY: not a Worker, not a server-side validator, no network or credentials. The real bot remains authoritative. */
export function serializeDraft(kind, fields) {
  const schemas={
    correction:["Paper","Question or part","What's wrong?","Correct MCQ answer","Correct topics","Tell us more","Page","Credit","Name to show"],
    resource:["Subject","Spec points","Link","Title","Type","Made by","Start at","Why it's good","Checks","Credit","Name to show"],
    "mcq-explanation":["Paper","Question or part","The key idea","Why the answer is right","Why A is wrong","Why B is wrong","Why C is wrong","Why D is wrong","Checks","Credit","Name to show"],
    recall:["Resource","Questions","Checks","Credit","Name to show"],
    feedback:["What kind?","Tell us more","Page"]
  };
  if(!Object.prototype.hasOwnProperty.call(schemas,kind))throw Error("Unknown kind");
  const schema=schemas[kind];
  if(!fields||typeof fields!=="object"||Array.isArray(fields)||Object.keys(fields).some(k=>!schema.includes(k)))throw Error("Unexpected fields");
  const out=[];
  for(const label of schema){
    let s=fields[label]??"";
    if(typeof s!=="string"||s.length>16000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s))throw Error("Invalid field");
    s=s.replace(/\r\n?/g,"\n").trim();
    if(label!=="Questions"&&label!=="Tell us more")s=s.replace(/\s+/gu," ");
    if(label==="Credit"&&!["The name below","Don't credit me"].includes(s))throw Error("Anonymous credit only");
    if(label==="Checks"&&!s.startsWith("[x] "))throw Error("Confirmation required");
    // Escape parser heading lines and mention markers in free text. Structured recall lines retain their syntax.
    s=s.replace(/^###(?=\s)/gm,"\\###");
    if(!["Link","Page","Resource"].includes(label))s=s.replace(/@/g,"@\u200b");
    if(s==="_No response_")throw Error("Reserved placeholder");
    out.push("### "+label+"\n\n"+(s||"_No response_"));
  }
  if(kind!=="feedback"){
    const credit=fields.Credit,name=(fields["Name to show"]??"").trim();
    if(credit==="The name below"&&(!name||name.length>40))throw Error("Invalid credit name");
    if(credit==="Don't credit me"&&name)throw Error("Unexpected credit name");
  }
  const body=out.join("\n\n")+"\n";
  if(body.length>19000)throw Error("Draft too long");
  return {body,labels:kind==="feedback"?["feedback"]:["contribution",kind],submitted:false};
}
