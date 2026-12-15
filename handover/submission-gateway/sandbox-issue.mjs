import { appJwt } from './auth.mjs';

// A separate write path, intentionally impossible to retarget via a request or env variable.
export const SANDBOX_REPO = 'arsendiac/arsenal-contributions-sandbox';
const INSTALLATION_ID = '193003957';
const API = 'https://api.github.com';
export const ISSUE_KINDS = Object.freeze(['correction','resource','mcq-explanation','recall','feedback']);
export const RECEIPT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SAFE_MARKUP = /<!--|-->|```|~~~|<\s*\/?\s*(?:details|summary|script|style|pre|table|div|iframe)\b/i;
const labelsFor = kind => kind === 'feedback' ? ['feedback'] : ['contribution',kind];

export function validDraft(kind,draft) {
  if (!ISSUE_KINDS.includes(kind) || !draft || typeof draft !== 'object' || Array.isArray(draft) ||
      Object.keys(draft).some(k=>!['title','body','labels'].includes(k))) return false;
  const labels = labelsFor(kind);
  return typeof draft.title === 'string' && draft.title.length>0 && draft.title.length<=200 &&
    !/[\r\n]/.test(draft.title) && !SAFE_MARKUP.test(draft.title) &&
    typeof draft.body === 'string' && draft.body.length<=30000 && draft.body.startsWith('### ') &&
    !SAFE_MARKUP.test(draft.body) &&
    !(kind==='correction' && /### Tell us more\n\n_No response_\n/.test(draft.body)) &&
    Array.isArray(draft.labels) && draft.labels.length===labels.length &&
    labels.every((label,index)=>draft.labels[index]===label);
}

// Bound headers AND JSON reading. No redirects, no automatic retry, no raw diagnostics.
async function apiCall(fetcher,path,credential,method='GET',body,parse=true,timeout=8000) {
  const controller=new AbortController();
  let timer;
  try {
    const deadline=new Promise((_,reject)=>{
      timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},timeout);
    });
    const operation=(async()=>{
      const r=await fetcher(API+path,{method,redirect:'error',signal:controller.signal,
        headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+credential,
          'User-Agent':'Arsenal-Contributions-Sandbox','X-GitHub-Api-Version':'2022-11-28',
          ...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
      return {status:r.status,data:parse&&r.ok?await r.json():null};
    })();
    return await Promise.race([operation,deadline]);
  } finally {clearTimeout(timer);}
}

// A caller must durably reserve the submission before invoking this function.
// Only a failure BEFORE the issue POST is safe to retry automatically with a fresh challenge.
export async function createSandboxIssue(env,kind,draft,receipt,{fetcher=fetch,signer=appJwt}={}) {
  if (env?.GATEWAY_ENABLED!=='true' || env?.SANDBOX_SUBMISSION_ENABLED!=='true' ||
      !validDraft(kind,draft) || !RECEIPT_RE.test(receipt)) return {state:'retryable'};
  let token, attempted=false;
  try {
    const jwt=await signer(env.GITHUB_PRIVATE_KEY);
    const minted=await apiCall(fetcher,'/app/installations/'+INSTALLATION_ID+'/access_tokens',jwt,'POST',{
      repositories:['arsenal-contributions-sandbox'],permissions:{issues:'write',metadata:'read'}
    });
    if(minted.status!==201) return {state:'retryable'};
    const info=minted.data;
    if(typeof info?.token==='string'&&info.token.length>0)token=info.token;
    if(!token || info.permissions?.issues!=='write' || info.permissions?.metadata!=='read' ||
       Object.keys(info.permissions).some(k=>!['issues','metadata'].includes(k)))return {state:'retryable'};
    const access=await apiCall(fetcher,'/installation/repositories?per_page=2',token);
    const repos=access.data;
    if(access.status!==200 || repos?.total_count!==1 || repos.repositories?.length!==1 ||
       repos.repositories[0].full_name!==SANDBOX_REPO || repos.repositories[0].private!==true ||
       repos.repositories[0].has_issues!==true) return {state:'retryable'};
    // GitHub can omit missing or unauthorized labels. Verify all expected labels first.
    for(const label of labelsFor(kind)){
      const found=await apiCall(fetcher,'/repos/'+SANDBOX_REPO+'/labels/'+encodeURIComponent(label),token);
      if(found.status!==200||found.data?.name!==label)return {state:'retryable'};
    }
    // From this point on, any exception or unexpected response may mean an issue exists.
    attempted=true;
    const created=await apiCall(fetcher,'/repos/'+SANDBOX_REPO+'/issues',token,'POST',{
      title:draft.title,body:'<!-- arsenal-submission: '+receipt+' -->\n\n'+draft.body,labels:labelsFor(kind)
    });
    const issue=created.data;
    const number=issue?.number;
    if(created.status!==201 || !Number.isSafeInteger(number) || number<=0 ||
       issue.html_url!=='https://github.com/'+SANDBOX_REPO+'/issues/'+number ||
       !Array.isArray(issue.labels) || issue.labels.length!==labelsFor(kind).length ||
       !labelsFor(kind).every(label=>issue.labels.some(x=>x?.name===label)))return {state:'uncertain'};
    return {state:'created',number};
  } catch {
    return {state:attempted?'uncertain':'retryable'};
  } finally {
    if(token){try{await apiCall(fetcher,'/installation/token',token,'DELETE',undefined,false,3000);}catch{/* expires automatically */}}
  }
}
