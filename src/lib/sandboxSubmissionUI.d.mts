import type { SandboxConfig } from './sandboxSubmission.mjs';
export function mountSandboxSubmission(dialog: HTMLDialogElement, enabled: boolean, signal?: AbortSignal, config?: SandboxConfig | null): {allowed:boolean;reset():void;prepare(kind:string,payload:Record<string,unknown>):Promise<void>};
