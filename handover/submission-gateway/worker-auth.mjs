import { checkAuth } from './auth.mjs';
/* Phase 2 isolated validation prototype. It NEVER creates an issue or stores a submission. Read-only GitHub auth check is for private dashboard testing only.
   Keep this endpoint separate from the production gateway until anti-abuse and App authorization are reviewed. */
export function validateCorrection(input) {
  const types=["The MCQ answer is wrong","The topic tags are wrong","A picture is cut off, missing or wrong","The mark scheme doesn't match the question","Something else"];
  const allowed=["paper","part","what","answer","topics","details","name"];
  if(!input || typeof input!=="object" || Array.isArray(input) || Object.keys(input).some(k=>!allowed.includes(k))) throw Error("Unexpected submission fields.");
  const line=(key,max,minimum=0)=>{
    const value=input[key]??"";
    if(typeof value!=="string") throw Error("Invalid "+key+".");
    const s=value.replace(/\s+/gu," ").trim();
    if(s.length<minimum||s.length>max||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s)) throw Error("Check "+key+".");
    return s;
  };
  const paper=line("paper",32,1),part=line("part",40,1),what=line("what",100,1);
  if(!/^W[A-Z]{2}\d{2}_\d{4}_\d{2}(_[A-Z])?$/.test(paper))throw Error("Invalid paper code.");
  if(!/^[1-9]\d{0,2}(?:\([a-z]{1,6}\))*$/.test(part))throw Error("Invalid question or part.");
  if(!types.includes(what))throw Error("Choose a correction type.");
  const details=line("details",1000,10);
  const answer=line("answer",1),topics=line("topics",160);
  const name=line("name",40).replace(/[<>\[\]()*_`#|\\]/g,"").trim();
  if(what===types[0] ? !/^[A-D]$/.test(answer) : !!answer)throw Error("Choose a corrected MCQ answer only for an answer correction.");
  if(what===types[1] ? !topics : !!topics)throw Error("Supply topic codes only for a topic correction.");
  // Names are optional, not verified identities. Never let user text add parser headings or mentions.
  const safe=s=>s.replace(/@/g,"@\u200b");
  const subject=paper.startsWith("WPH")?"physics":paper.startsWith("WCH")?"chemistry":paper.startsWith("WBI")?"biology":"maths";
  const page="https://ial-arsenal.thecodeheist.is-a.dev/papers/"+subject+"/"+paper.toLowerCase()+"/#q"+part.match(/^\d+/)[0];
  const fields=[["Paper",paper],["Question or part",part],["What's wrong?",what],["Correct MCQ answer",answer||"Not an MCQ answer fix"],["Correct topics",topics],["Tell us more",details],["Page",page],["Credit",name?"The name below":"Don't credit me"],["Name to show",name]];
  return {title:"Fix: "+paper+" "+part,body:fields.map(([key,value])=>"### "+key+"\n\n"+(safe(value)||"_No response_")).join("\n\n")+"\n",labels:["contribution","correction"]};
}

const ORIGINS = new Set(["https://issue-8-native-correction.ial-arsenal-dev.pages.dev"]);
const MAX_BYTES = 8192;

export default {
  async fetch(request, env) {
    // Keep workers.dev and preview URLs disabled. Remove this route before any public activation.
    if (request.method === 'GET' && new URL(request.url).pathname === '/auth-check') {
      const result = await checkAuth(env);
      return new Response(JSON.stringify(result), {status:result.ok?200:502,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
    }
    const origin = request.headers.get("Origin");
    const headers = {"Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff"};
    const respond = (data,status=200) => new Response(JSON.stringify(data),{status,headers});
    if (!ORIGINS.has(origin)) return respond({error:"Origin not allowed."},403);
    headers["Access-Control-Allow-Origin"]=origin;
    if (new URL(request.url).pathname !== "/validate/correction") return respond({error:"Not found."},404);
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Methods"]="POST, OPTIONS";
      headers["Access-Control-Allow-Headers"]="Content-Type";
      headers["Access-Control-Max-Age"]="600";
      return new Response(null,{status:204,headers});
    }
    if (request.method !== "POST") return respond({error:"Method not allowed."},405);
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") return respond({error:"JSON required."},415);
    if (Number(request.headers.get("Content-Length")) > MAX_BYTES) return respond({error:"Request too large."},413);
    try {
      const reader = request.body?.getReader();
      if (!reader) return respond({error:"Missing body."},400);
      const chunks=[]; let size=0;
      while (true) {
        const {done,value}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>MAX_BYTES){await reader.cancel();return respond({error:"Request too large."},413);}
        chunks.push(value);
      }
      const bytes=new Uint8Array(size);let offset=0;
      for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
      let input;
      try{input=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
      catch{return respond({error:"Invalid JSON."},400);}
      const draft=validateCorrection(input);
      // No payload content is persisted or echoed to logs; the client gets a dry-run result only.
      return respond({ok:true,mode:"dry-run",submitted:false,draft});
    } catch(error) {
      return respond({error:error instanceof Error ? error.message : "Invalid correction."},400);
    }
  }
};
