export function mountSandboxSubmission(dialog: HTMLDialogElement, enabled: boolean): {allowed:boolean;reset():void;prepare(kind:string,payload:Record<string,unknown>):Promise<void>};
