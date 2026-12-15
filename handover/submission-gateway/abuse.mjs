const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const ACTION = 'correction';
const UNAVAILABLE = {status:503,error:'Verification temporarily unavailable.'};
const INVALID = {status:403,error:'Complete the security challenge again.'};

// Bound the whole operation, including response parsing, not just response headers.
async function bounded(operation, ms) {
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(Error('timeout')); }, ms);
    });
    return await Promise.race([operation(controller.signal), deadline]);
  } finally { clearTimeout(timer); }
}

export async function admit(request, env) {
  if (env?.GATEWAY_ENABLED !== 'true') return {status:503,error:'Corrections temporarily unavailable.'};
  if (typeof env.TURNSTILE_SECRET !== 'string' || !env.TURNSTILE_SECRET.trim() || typeof env.CORRECTION_LIMITER?.limit !== 'function') return UNAVAILABLE;
  // Only use Cloudflare's edge-supplied header, never client-controlled forwarding headers.
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || ip.length > 45 || !/^[0-9a-f:.]+$/i.test(ip)) return UNAVAILABLE;
  try {
    const result = await bounded(() => env.CORRECTION_LIMITER.limit({key:'correction:'+ip}), 2000);
    if (result?.success === false) return {status:429,error:'Too many attempts. Try again shortly.',retryAfter:'60'};
    if (result?.success !== true) return UNAVAILABLE;
    return {ip};
  } catch { return UNAVAILABLE; }
}

export async function verifyChallenge(request, env, ip, hostname, fetcher = fetch, action = ACTION) {
  const token = request.headers.get('X-Turnstile-Token');
  if (!token || token.length > 2048 || /\s/.test(token)) return INVALID;
  try {
    const result = await bounded(async signal => {
      const response = await fetcher(SITEVERIFY, {
        method:'POST', redirect:'error', signal,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({secret:env.TURNSTILE_SECRET,response:token,remoteip:ip})
      });
      if (!response.ok) throw Error('upstream');
      return await response.json();
    }, 5000);
    if (result?.success !== true || result.hostname !== hostname || result.action !== action) return INVALID;
    return {ok:true};
  } catch { return UNAVAILABLE; }
}
