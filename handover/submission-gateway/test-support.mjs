import { createWorker } from './worker.mjs';
export const env = {GATEWAY_ENABLED:'true',TURNSTILE_SECRET:'mock-secret',CORRECTION_LIMITER:{limit:async()=>({success:true})}};
export const worker = createWorker(async()=>new Response(JSON.stringify({success:true,hostname:'issue-8-native-correction.ial-arsenal-dev.pages.dev',action:'correction'})));
export function headers(extra={}) { return {'CF-Connecting-IP':'192.0.2.1','X-Turnstile-Token':'mock-token',...extra}; }
