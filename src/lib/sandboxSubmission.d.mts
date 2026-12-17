export interface SandboxConfig { origin: string; endpoint: string; siteKey: string }
export function sandboxConfiguration(env?: Record<string,string|undefined>): SandboxConfig | null;
export const SANDBOX_CONFIG: SandboxConfig | null;
export const SANDBOX_ORIGIN: string;
export const SANDBOX_ENDPOINT: string;
export const SITE_KEY: string;
export function sandboxAllowed(enabled: boolean, origin: string, config?: SandboxConfig | null): boolean;
export function correctionPayload(paper: string, input: import('./correctionDraft').CorrectionInput): Record<string, unknown>;
export function suggestionPayload(kind: import('./suggestionDraft').SuggestionKind, fields: Record<string,string>, questions?: import('./suggestionDraft').RecallQuestion[]): Record<string,unknown>;
