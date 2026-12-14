const APP_ID = '6222423';
const encoder = new TextEncoder();
const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const json64 = value => encode(encoder.encode(JSON.stringify(value)));
function der(tag, bytes) {
  let n = bytes.length;
  const length = [];
  if (n < 128) length.push(n);
  else { while (n > 0) { length.unshift(n & 255); n = Math.floor(n / 256); } length.unshift(128 | length.length); }
  return Uint8Array.from([tag,...length,...bytes]);
}
function pkcs8(pkcs1) {
  return der(0x30, Uint8Array.from([0x02,0x01,0x00,0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00,...der(0x04,pkcs1)]));
}
export async function appJwt(pem, now = Math.floor(Date.now() / 1000)) {
  if (typeof pem !== 'string' || !pem.trim()) throw new Error('secret_missing');
  const match = /^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\s\S]+)-----END \1-----$/.exec(pem.trim());
  if (!match) throw new Error('pem_format');
  const base64 = match[2].replace(/\s+/g, '');
  if (base64.length > 16384 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) throw new Error('pem_encoding');
  let raw;
  try { raw = Uint8Array.from(atob(base64), c=>c.charCodeAt(0)); } catch { throw new Error('pem_encoding'); }
  let key;
  try { key = await crypto.subtle.importKey('pkcs8', match[1] === 'RSA PRIVATE KEY' ? pkcs8(raw) : raw, {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'}, false, ['sign']); } catch { throw new Error('key_import'); }
  const data = json64({alg:'RS256',typ:'JWT'}) + '.' + json64({iat:now-60,exp:now+480,iss:APP_ID});
  try { return data + '.' + encode(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(data)))); }
  catch { throw new Error('jwt_sign'); }
}

const INSTALLATION_ID = '193003957';
const REPO = 'arsendiac/arsenal-contributions-sandbox';
const API = 'https://api.github.com';

// Read-only smoke test. Never creates an issue or returns credentials.
export async function checkAuth(env, fetcher = fetch) {
  let stage = 'private-key', token;
  const call = async (path, credential, method='GET', body) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      return await fetcher(API+path, {
        method, redirect:'error', headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+credential,'User-Agent':'Arsenal-Contributions-Test','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},
        ...(body?{body:JSON.stringify(body)}:{}), signal:controller.signal
      });
    } catch {
      throw new Error(controller.signal.aborted ? 'request_timeout' : 'request_failed');
    } finally { clearTimeout(timer); }
  };
  const readJson = async response => {
    try { return await response.json(); } catch { throw new Error('invalid_api_response'); }
  };
  try {
    const jwt = await appJwt(env.GITHUB_PRIVATE_KEY);
    stage = 'installation-token';
    const response = await call('/app/installations/'+INSTALLATION_ID+'/access_tokens',jwt,'POST',{repositories:['arsenal-contributions-sandbox'],permissions:{issues:'read'}});
    if (!response.ok) return {ok:false,stage,status:response.status};
    const info = await readJson(response);
    token = info.token;
    if (typeof token !== 'string' || info.permissions?.issues !== 'read' || Object.entries(info.permissions).some(([k,v])=>!['issues','metadata'].includes(k)||v!=='read')) return {ok:false,stage:'token-scope'};
    stage = 'repository-access';
    const repos = await call('/installation/repositories?per_page=2',token);
    if (!repos.ok) return {ok:false,stage,status:repos.status};
    const data = await readJson(repos);
    if (data.total_count !== 1 || data.repositories?.length !== 1 || data.repositories[0].full_name !== REPO || data.repositories[0].private !== true) return {ok:false,stage:'repository-scope'};
    return {ok:true,mode:'read-only',repository:REPO,submitted:false};
  } catch(error) {
    const reason = error instanceof Error && ['secret_missing','pem_format','pem_encoding','key_import','key_type','jwt_sign'].includes(error.message) ? error.message : 'unexpected';
    return stage === 'private-key' ? {ok:false,stage,reason} : {ok:false,stage,reason: ['request_timeout','request_failed','invalid_api_response'].includes(error?.message) ? error.message : 'unexpected'};
  }
  finally { if (typeof token === 'string') { try { await call('/installation/token',token,'DELETE'); } catch {} } }
}
