import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { appJwt, checkAuth } from './auth.mjs';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const pem=privateKey.export({type:'pkcs1',format:'pem'});
const pkcs8=privateKey.export({type:'pkcs8',format:'pem'});
for(const key of [pem,pkcs8]) {
 const [h,p,s]=(await appJwt(key,1000)).split('.');
 assert.deepEqual(JSON.parse(Buffer.from(h,'base64url')),{alg:'RS256',typ:'JWT'});
 assert.deepEqual(JSON.parse(Buffer.from(p,'base64url')),{iat:940,exp:1480,iss:'6222423'});
 assert.ok(verify('RSA-SHA256',Buffer.from(h+'.'+p),publicKey,Buffer.from(s,'base64url')));
}
await assert.rejects(appJwt('invalid'),/pem_format/);
const env={GITHUB_PRIVATE_KEY:pem};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const calls=[];
const mock=async(url,opts)=>{
 calls.push([url,opts.method]);
 if(url.endsWith('/access_tokens')){assert.deepEqual(JSON.parse(opts.body),{repositories:['arsenal-contributions-sandbox'],permissions:{issues:'read'}});return json({token:'mock-token',permissions:{issues:'read',metadata:'read'}},201);}
 if(url.includes('/installation/repositories'))return json({total_count:1,repositories:[{full_name:'arsendiac/arsenal-contributions-sandbox',private:true}]});
 if(url.endsWith('/installation/token')&&opts.method==='DELETE')return new Response(null,{status:204});
 throw Error('Unexpected endpoint');
};
assert.deepEqual(await checkAuth(env,mock),{ok:true,mode:'read-only',repository:'arsendiac/arsenal-contributions-sandbox',submitted:false});
assert.equal(calls.length,3);
assert.deepEqual(await checkAuth(env,async()=>json({},401)),{ok:false,stage:'installation-token',status:401});
assert.deepEqual(await checkAuth({GITHUB_PRIVATE_KEY:'bad'},mock),{ok:false,stage:'private-key',reason:'pem_format'});
assert.deepEqual(await checkAuth(env,async(u,o)=>u.endsWith('/access_tokens')?json({token:'mock',permissions:{issues:'write'}}):new Response(null,{status:204})),{ok:false,stage:'token-scope'});
assert.deepEqual(await checkAuth(env,async(u,o)=>u.includes('/installation/repositories')?json({total_count:2,repositories:[]}):mock(u,o)),{ok:false,stage:'repository-scope'});
console.log('PASS: both PEM formats, RSA verification, JWT claims, read-only scope, sandbox target, rejection paths, token revocation.');

assert.deepEqual(await checkAuth({},mock),{ok:false,stage:'private-key',reason:'secret_missing'});
assert.deepEqual(await checkAuth({GITHUB_PRIVATE_KEY:'-----BEGIN RSA PRIVATE KEY-----\n!!!\n-----END RSA PRIVATE KEY-----'},mock),{ok:false,stage:'private-key',reason:'pem_encoding'});
assert.deepEqual(await checkAuth({GITHUB_PRIVATE_KEY:'-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----'},mock),{ok:false,stage:'private-key',reason:'key_import'});
assert.ok(await appJwt(pem.replace(/\n/g,' '),1000));
