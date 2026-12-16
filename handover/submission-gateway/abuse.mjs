const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const ACTION = 'correction';
const UNAVAILABLE = {status:503,error:'Verification temporarily unavailable.'};
const INVALID = {status:403,error:'Complete the security challenge again.'};

// Bound the whole operation, including response parsing, not just response headers.
async function bounded(operation, ms, onTimeout = () => {}) {
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => { onTimeout(); controller.abort(); reject(Error('timeout')); }, ms);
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

// Emit only fixed categories. Never expose Siteverify bodies, tokens, secrets or exceptions.
export async function verifyChallenge(request, env, ip, hostname, fetcher = fetch, action = ACTION, observe = () => {}) {
  const deny = (code, reply = INVALID) => { observe('GW-CHALLENGE-'+code); return reply; };
  const token = request.headers.get('X-Turnstile-Token');
  if (!token || token.length > 2048 || /\s/.test(token)) return deny('TOKEN');
  let failure = 'NETWORK', timedOut = false;
  try {
    const result = await bounded(async signal => {
      const response = await fetcher(SITEVERIFY, {
        method:'POST', redirect:'error', signal,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({secret:env.TURNSTILE_SECRET,response:token,remoteip:ip})
      });
      if (!response.ok) { failure = 'HTTP'; throw Error('upstream'); }
      failure = 'JSON';
      return await response.json();
    }, 5000, () => { timedOut = true; });
    if (typeof result?.success !== 'boolean') return deny('RESPONSE');
    if (!result.success) {
      const errors = Array.isArray(result['error-codes']) ? result['error-codes'] : [];
      if (errors.includes('invalid-input-secret') || errors.includes('missing-input-secret')) return deny('SECRET');
      if (errors.includes('timeout-or-duplicate')) return deny('EXPIRED');
      if (errors.includes('internal-error')) return deny('SERVICE');
      return deny('REJECTED');
    }
    if (result.hostname !== hostname) return deny('HOSTNAME');
    if (result.action !== action) return deny('ACTION');
    return {ok:true};
  } catch { return deny(timedOut ? 'TIMEOUT' : failure, UNAVAILABLE); }
}
