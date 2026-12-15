// Compatibility entry point. The credential-bearing HTTP diagnostic was retired.
// auth.mjs is retained for isolated, offline/mock or explicitly private testing only.
export { default, validateCorrection } from './worker.mjs';
