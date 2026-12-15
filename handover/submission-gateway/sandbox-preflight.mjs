// Optional local sandbox setup. Only --prepare-labels may write, and only fixed labels in the private sandbox.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SANDBOX_REPO } from './sandbox-issue.mjs';
export const REQUIRED_LABELS=Object.freeze({contribution:'7057ff',correction:'d73a4a',resource:'0e8a16','mcq-explanation':'1d76db',recall:'5319e7',feedback:'fbca04'});
function gh(args){
  try{
    const env={...process.env};
    for(const key of ['GITHUB_PRIVATE_KEY','DEDUPE_SECRET','TURNSTILE_SECRET'])delete env[key];
    return execFileSync('gh',args,{env,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:20000,maxBuffer:8*1024*1024});
  }
  catch{throw Error('GitHub CLI access unavailable or command failed. Check existing authentication and sandbox permissions.');}
}
function json(args){return JSON.parse(gh(args));}
export function checkSandbox({prepareLabels=false}={}){
  const repo=json(['api','repos/'+SANDBOX_REPO]);
  if(repo.full_name!==SANDBOX_REPO||repo.private!==true||repo.has_issues!==true)throw Error('Private sandbox repository not verified.');
  const branch=json(['api','repos/'+SANDBOX_REPO+'/branches/'+encodeURIComponent(repo.default_branch)]);
  const tree=json(['api','repos/'+SANDBOX_REPO+'/git/trees/'+branch.commit.commit.tree.sha+'?recursive=1']);
  if(tree.truncated||tree.tree.some(e=>e.path==='.github/workflows'||e.path.startsWith('.github/workflows/')))throw Error('Sandbox contains workflows or an incomplete tree; inspect automation before a live smoke test.');
  const list=()=>json(['label','list','--repo',SANDBOX_REPO,'--limit','1000','--json','name']);
  let names=new Set(list().map(x=>x.name));
  let missing=Object.keys(REQUIRED_LABELS).filter(k=>!names.has(k));
  if(prepareLabels){
    for(const label of missing)gh(['label','create',label,'--repo',SANDBOX_REPO,'--color',REQUIRED_LABELS[label],'--description','Arsenal contribution sandbox label']);
    names=new Set(list().map(x=>x.name));missing=Object.keys(REQUIRED_LABELS).filter(k=>!names.has(k));
  }
  return {repository:SANDBOX_REPO,private:true,workflowsOnDefaultBranch:false,missingLabels:missing,ready:missing.length===0};
}
export function findSmokeReceipt(receipt){
  const issues=json(['issue','list','--repo',SANDBOX_REPO,'--state','all','--limit','1000','--json','number,body']);
  if(issues.length>=1000)throw Error('Too many issues for bounded smoke-test inspection.');
  return issues.filter(x=>x.body?.includes('<!-- arsenal-submission: '+receipt+' -->')).map(x=>x.number);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{
    const args=process.argv.slice(2);if(args.some(x=>x!=='--prepare-labels'))throw Error('Usage: node sandbox-preflight.mjs [--prepare-labels]');
    const result=checkSandbox({prepareLabels:args.includes('--prepare-labels')});console.log(JSON.stringify(result,null,2));
    if(!result.ready)process.exitCode=2;
  }catch(e){console.error(e.message);process.exitCode=1;}
}
