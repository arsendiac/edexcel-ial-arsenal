import { admit, verifyChallenge } from './abuse.mjs';
import { suggestionKinds, validateSuggestion } from './suggestions.mjs';
/* Phase 2 isolated validation prototype. It NEVER creates an issue, stores a submission or calls GitHub.
   Keep this endpoint separate from the production gateway until anti-abuse and App authorization are reviewed. */
export function validateCorrection(input) {
  const types=["The MCQ answer is wrong","The topic tags are wrong","A picture is cut off, missing or wrong","The mark scheme doesn't match the question","Something else"];
  const allowed=["paper","part","what","answer","topics","details","name"];
  if(!input || typeof input!=="object" || Array.isArray(input) || Object.keys(input).some(k=>!allowed.includes(k))) throw Error("Unexpected submission fields.");
  const line=(key,max,minimum=0)=>{
    const value=input[key]??"";
    if(typeof value!=="string") throw Error("Invalid "+key+".");
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) throw Error("Check "+key+".");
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

const ORIGINS = new Set(["https://issue-8-native-correction.ial-arsenal-dev.pages.dev","https://issue-8-contributions-only.ial-arsenal-dev.pages.dev"]);
const MAX_BYTES = 8192;
const BODY_TIMEOUT_MS = 5000;

// CORS is a browser restriction, not authentication. No credentialed or write route exists.
async function readBody(request, maxBytes = MAX_BYTES) {
  const reader = request.body?.getReader();
  if (!reader) return { status: 400, error: "Missing body." };
  let timer;
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => resolve(null), BODY_TIMEOUT_MS);
  });
  const bytes = new Uint8Array(maxBytes);
  let size = 0, complete = false;
  try {
    while (true) {
      const chunk = await Promise.race([reader.read(), deadline]);
      if (chunk === null) return { status: 408, error: "Request timed out." };
      if (chunk.done) { complete = true; break; }
      if (size + chunk.value.byteLength > maxBytes) return { status: 413, error: "Request too large." };
      bytes.set(chunk.value, size);
      size += chunk.value.byteLength;
    }
    return { input: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size))) };
  } catch {
    return { status: 400, error: "Invalid request body." };
  } finally {
    clearTimeout(timer);
    if (!complete) {
      // Do not wait for cancellation: an uncooperative stream could otherwise stall the response.
      void reader.cancel().catch(() => {});
    }
    reader.releaseLock();
  }
}

export function createWorker(fetcher = fetch) {
  return { async fetch(request, env, observe = () => {}) {
    const origin = request.headers.get("Origin");
    const headers = {"Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff"};
    const respond = (data,status=200) => new Response(JSON.stringify(data),{status,headers});
    if (!ORIGINS.has(origin)) return respond({error:"Origin not allowed."},403);
    headers["Access-Control-Allow-Origin"]=origin;
    const match = /^\/validate\/([a-z-]+)$/.exec(new URL(request.url).pathname);
    const kind = match?.[1];
    if (kind !== "correction" && !suggestionKinds.includes(kind)) return respond({error:"Not found."},404);
    const maxBytes = kind === "recall" ? 32768 : MAX_BYTES;
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Methods"]="POST, OPTIONS";
      headers["Access-Control-Allow-Headers"]="Content-Type, X-Turnstile-Token";
      headers["Access-Control-Max-Age"]="600";
      return new Response(null,{status:204,headers});
    }
    if (request.method !== "POST") return respond({error:"Method not allowed."},405);
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") return respond({error:"JSON required."},415);
    if (Number(request.headers.get("Content-Length")) > maxBytes) return respond({error:"Request too large."},413);
    observe('GW-ADMISSION');
    const admission = await admit(request, env);
    if (admission.error) {
      if (admission.retryAfter) headers["Retry-After"] = admission.retryAfter;
      return respond({error:admission.error}, admission.status);
    }
    observe('GW-BODY');
    const result = await readBody(request, maxBytes);
    if (result.error) return respond({error: result.error}, result.status);
    observe('GW-DRAFT');
    let draft;
    try {
      draft = kind === "correction" ? validateCorrection(result.input) : validateSuggestion(kind,result.input);
    } catch (error) {
      // Only the validator's fixed field-level messages are returned. No upstream diagnostics.
      return respond({error:error instanceof Error ? error.message : "Invalid correction."},400);
    }
    observe('GW-CHALLENGE');
    const challenge = await verifyChallenge(request, env, admission.ip, new URL(origin).hostname, fetcher, kind, observe);
    if (!challenge.ok) return respond({error:challenge.error}, challenge.status);
    return respond({ok:true,mode:"dry-run",submitted:false,draft});
  }};
}

export default createWorker();
