import { createPrivateKey, sign } from 'node:crypto';
import { Buffer } from 'node:buffer';

const APP_ID = '6222423';
const INSTALLATION_ID = '193003957';
const REPO = 'arsendiac/arsenal-contributions-sandbox';
const API = 'https://api.github.com';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

export function appJwt(pem, now = Math.floor(Date.now() / 1000)) {
  if (typeof pem !== 'string' || !pem.trim()) throw new Error('secret_missing');
  const match = /^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\s\S]+)-----END \1-----$/.exec(pem.trim());
  if (!match) throw new Error('pem_format');
  const base64 = match[2].replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) throw new Error('pem_encoding');
  const normalized = '-----BEGIN '+match[1]+'-----\n'+base64.match(/.{1,64}/g).join('\n')+'\n-----END '+match[1]+'-----\n';
  let key;
  try { key = createPrivateKey(normalized); } catch { throw new Error('key_import'); }
  if (key.asymmetricKeyType !== 'rsa') throw new Error('key_type');
  const data = encode({alg:'RS256',typ:'JWT'}) + '.' + encode({iat:now-60,exp:now+480,iss:APP_ID});
  try { return data + '.' + sign('RSA-SHA256', Buffer.from(data), key).toString('base64url'); }
  catch { throw new Error('jwt_sign'); }
}

// Read-only smoke test. Never creates an issue or returns credentials.
export async function checkAuth(env, fetcher = fetch) {
  let stage = 'private-key', token;
  const call = (path, credential, method='GET', body) => fetcher(API+path, {
    method, redirect:'error', headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+credential,'User-Agent':'Arsenal-Contributions-Test','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{}), signal:AbortSignal.timeout(10000)
  });
  try {
    const jwt = appJwt(env.GITHUB_PRIVATE_KEY);
    stage = 'installation-token';
    const response = await call('/app/installations/'+INSTALLATION_ID+'/access_tokens',jwt,'POST',{repositories:['arsenal-contributions-sandbox'],permissions:{issues:'read'}});
    if (!response.ok) return {ok:false,stage,status:response.status};
    const info = await response.json();
    token = info.token;
    if (typeof token !== 'string' || info.permissions?.issues !== 'read' || Object.entries(info.permissions).some(([k,v])=>!['issues','metadata'].includes(k)||v!=='read')) return {ok:false,stage:'token-scope'};
    stage = 'repository-access';
    const repos = await call('/installation/repositories?per_page=2',token);
    if (!repos.ok) return {ok:false,stage,status:repos.status};
    const data = await repos.json();
    if (data.total_count !== 1 || data.repositories?.length !== 1 || data.repositories[0].full_name !== REPO || data.repositories[0].private !== true) return {ok:false,stage:'repository-scope'};
    return {ok:true,mode:'read-only',repository:REPO,submitted:false};
  } catch(error) {
    const reason = error instanceof Error && ['secret_missing','pem_format','pem_encoding','key_import','key_type','jwt_sign'].includes(error.message) ? error.message : 'unexpected';
    return stage === 'private-key' ? {ok:false,stage,reason} : {ok:false,stage};
  }
  finally { if (typeof token === 'string') { try { await call('/installation/token',token,'DELETE'); } catch {} } }
}
