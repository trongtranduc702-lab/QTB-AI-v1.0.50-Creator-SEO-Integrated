export type RecoveryState = 'clean' | 'dirty' | 'recoverable' | 'corrupt' | 'stale';

export interface CreatorAutosaveEnvelope<TSnapshot> {
  schemaVersion: 1;
  projectId: string;
  version: number;
  savedAt: number;
  sourceVersion?: string;
  snapshot: TSnapshot;
  checksum: string;
}

export interface RecoveryInspection {
  state: RecoveryState;
  message: string;
  ageMs: number;
  canRestore: boolean;
}

const stableStringify = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a],[b]) => a.localeCompare(b));
  return `{${entries.map(([key,val]) => `${JSON.stringify(key)}:${stableStringify(val)}`).join(',')}}`;
};

export const recoveryChecksum = (value: unknown): string => {
  const text = stableStringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8,'0')}`;
};

export const createAutosaveEnvelope = <TSnapshot>(input: {
  projectId: string;
  snapshot: TSnapshot;
  version: number;
  savedAt?: number;
  sourceVersion?: string;
}): CreatorAutosaveEnvelope<TSnapshot> => {
  const body = {
    schemaVersion: 1 as const,
    projectId: input.projectId,
    version: Math.max(1, Math.floor(input.version)),
    savedAt: input.savedAt ?? Date.now(),
    sourceVersion: input.sourceVersion,
    snapshot: input.snapshot,
  };
  return {...body, checksum: recoveryChecksum(body)};
};

export const verifyAutosaveEnvelope = <TSnapshot>(envelope: CreatorAutosaveEnvelope<TSnapshot>): boolean => {
  const {checksum, ...body} = envelope;
  return checksum === recoveryChecksum(body);
};

export const inspectRecovery = <TSnapshot>(input: {
  envelope?: CreatorAutosaveEnvelope<TSnapshot> | null;
  currentVersion: number;
  now?: number;
  staleAfterMs?: number;
  hasUnsavedChanges?: boolean;
}): RecoveryInspection => {
  const {envelope} = input;
  if (!envelope) return {
    state: input.hasUnsavedChanges ? 'dirty' : 'clean',
    message: input.hasUnsavedChanges ? 'Có thay đổi chưa autosave.' : 'Project đã đồng bộ.',
    ageMs: 0,
    canRestore: false,
  };
  const now = input.now ?? Date.now();
  const ageMs = Math.max(0, now - envelope.savedAt);
  if (!verifyAutosaveEnvelope(envelope)) return {state:'corrupt',message:'Autosave checksum không hợp lệ.',ageMs,canRestore:false};
  if (ageMs > (input.staleAfterMs ?? 7 * 24 * 60 * 60 * 1000)) return {state:'stale',message:'Autosave quá cũ, chỉ nên restore thủ công.',ageMs,canRestore:true};
  if (envelope.version > input.currentVersion || input.hasUnsavedChanges) return {state:'recoverable',message:'Có autosave mới hơn có thể khôi phục.',ageMs,canRestore:true};
  return {state:'clean',message:'Autosave khớp với project hiện tại.',ageMs,canRestore:false};
};
