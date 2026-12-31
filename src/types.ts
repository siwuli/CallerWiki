export type DocKind = "note" | "manual" | "reference" | "meeting";
export type ItemKind = "fact" | "relation" | "manual";
export type AppliesTo = Record<string, string>;
export type CompilerEngine =
  | "deterministic-mock-v1"
  | "atomicstrata-llm-wiki-compiler-1.8.0"
  | "caller-mcp-evidence-v1";

export interface CompilerProvenance {
  provider: "anthropic" | "external-caller";
  model: string;
  upstreamVersion: "1.8.0" | null;
  slug: string;
  upstreamCandidateId: string;
  generatedAt: string | null;
  promptVersion: string | null;
}

export interface CallerProvenance {
  source: "mcp-caller";
  modelName: string | null;
  submittedBy: string;
  submittedAt: string;
  idempotencyKeyHash: string;
}

export interface Principal {
  id: string;
  scopes: string[];
}

export interface SourceFrontmatter {
  id: string;
  title: string;
  type: DocKind;
  access: string[];
  appliesTo: AppliesTo;
  attachments: string[];
  tags: string[];
}

export interface AttachmentRef {
  name: string;
  sha256: string;
}

export interface SourceSnapshot {
  docId: string;
  revision: number;
  path: string;
  present: boolean;
  raw: string | null;
  contentHash: string | null;
  title: string;
  type: DocKind;
  access: string[];
  appliesTo: AppliesTo;
  attachments: AttachmentRef[];
  createdAt: string;
  change?: "created" | "updated" | "renamed" | "deleted";
}

export interface DocState {
  docId: string;
  currentRevision: number;
  path: string;
  present: boolean;
  title: string;
  updatedAt: string;
}

export interface EvidenceRef {
  docId: string;
  revision: number;
  path: string;
  lineStart: number;
  lineEnd: number;
  quote: string;
  quoteSha256: string;
  sourceContentHash: string;
  locator: string;
}

export interface CandidateChecks {
  evidenceVerified: boolean;
  secretScan: "clean" | "redacted";
  accessValid: boolean;
  baseCurrentAtCompile: boolean;
}

export type CandidateStatus = "pending" | "approved" | "rejected" | "superseded";
export type CandidateOperation = "upsert" | "withdraw";

export interface Candidate {
  id: string;
  itemId: string;
  itemKey: string;
  kind: ItemKind;
  operation: CandidateOperation;
  title: string;
  statement: string;
  appliesTo: AppliesTo;
  access: string[];
  fromKey?: string;
  toKey?: string;
  evidence: EvidenceRef[];
  baseSourceRevisions: Record<string, number>;
  baseItemVersion: number;
  proposedVersion: number;
  previousHash: string | null;
  checks: CandidateChecks;
  quarantined: boolean;
  quarantineReasons: string[];
  status: CandidateStatus;
  reviewer?: string;
  decisionReason?: string;
  decidedAt?: string;
  createdAt: string;
  candidateHash: string;
  simulated: boolean;
  engine: CompilerEngine;
  compilerProvenance?: CompilerProvenance;
  callerProvenance?: CallerProvenance;
}

export interface KnowledgeItem {
  itemId: string;
  key: string;
  kind: ItemKind;
  title: string;
  statement: string;
  appliesTo: AppliesTo;
  access: string[];
  fromKey?: string;
  toKey?: string;
  version: number;
  status: "published" | "withdrawn";
  evidence: EvidenceRef[];
  previousVersion: number | null;
  publishedAt: string;
  updatedAt: string;
  withdrawnAt?: string;
  withdrawalReason?: string;
  simulated: boolean;
  engine: CompilerEngine;
  compilerProvenance?: CompilerProvenance;
  callerProvenance?: CallerProvenance;
}

export interface ItemVersionRecord extends KnowledgeItem {
  version: number;
  archivedAt: string;
}

export interface CompileReport {
  simulated: true;
  engine: "deterministic-mock-v1";
  llmUsed: false;
  scannedSources: number;
  extractedClaims: number;
  candidatesCreated: number;
  candidatesSkipped: number;
  candidatesQuarantined: number;
  withdrawalsProposed: number;
  supersededCandidates: number;
  candidateIds: string[];
  conflicts: string[];
}

export type Freshness = "fresh" | "stale" | "source-missing";

export interface PublicEvidence {
  locator: string;
  docId: string;
  revision: number;
  lineStart: number;
  lineEnd: number;
  excerpt: string;
  excerptSha256: string;
  sourceState: "current" | "stale" | "missing";
  sourceCurrentRevision: number | null;
}

export interface PublicItem {
  itemId: string;
  key: string;
  kind: ItemKind;
  title: string;
  statement: string;
  appliesTo: AppliesTo;
  currentVersion: number;
  status: "published";
  freshness: Freshness;
  evidence: PublicEvidence[];
  fromKey?: string;
  toKey?: string;
  simulated: boolean;
  engine: CompilerEngine;
  compilerProvenance?: CompilerProvenance;
  callerProvenance?: CallerProvenance;
}

export interface WithdrawnTombstone {
  itemId: string;
  key: string;
  status: "withdrawn";
  currentVersion: number;
  appliesTo: AppliesTo;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
}

export interface SearchOptions {
  appliesTo?: AppliesTo;
  includeStale?: boolean;
}

export interface SearchResponse {
  query: string;
  principal: string;
  results: PublicItem[];
  total: number;
  excludedStaleCount: number;
}

export interface RelatedResult {
  item: PublicItem;
  relation: {
    relationItemId: string;
    statement: string;
    direction: "outgoing" | "incoming";
    locator: string;
  };
}
