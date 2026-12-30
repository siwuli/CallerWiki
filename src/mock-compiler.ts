import { sha256Hex, stableStringify } from "./hash.ts";
import { extractClaims, lineAt, redactSecrets, scanSecrets } from "./frontmatter.ts";
import type {
  AppliesTo,
  Candidate,
  CompileReport,
  EvidenceRef,
  ItemKind,
  KnowledgeItem,
  SourceSnapshot
} from "./types.ts";

export const MOCK_ENGINE = "deterministic-mock-v1" as const;

export interface CompileMockInput {
  latestSnapshots: SourceSnapshot[];
  currentItems: KnowledgeItem[];
  existingCandidates: Candidate[];
  now: string;
}

export interface CompileMockOutput {
  candidates: Candidate[];
  supersededCandidateIds: string[];
  report: CompileReport;
}

export function normalizeAppliesTo(appliesTo: AppliesTo): AppliesTo {
  const normalized: AppliesTo = {};
  for (const key of Object.keys(appliesTo).sort()) {
    normalized[key] = appliesTo[key] as string;
  }
  return normalized;
}

export function itemIdFor(kind: ItemKind, key: string, appliesTo: AppliesTo): string {
  const normalized = normalizeAppliesTo(appliesTo);
  return `item-${sha256Hex(stableStringify([kind, key, normalized])).slice(0, 12)}`;
}

export function locatorFor(docId: string, revision: number, lineStart: number, lineEnd = lineStart): string {
  return `callerwiki://source/${docId}@${revision}#L${lineStart}-L${lineEnd}`;
}

export function itemContentHash(item: Pick<
  KnowledgeItem,
  | "itemId"
  | "key"
  | "kind"
  | "title"
  | "statement"
  | "appliesTo"
  | "access"
  | "fromKey"
  | "toKey"
  | "evidence"
>): string {
  return sha256Hex(stableStringify(item));
}

function evidenceFor(snapshot: SourceSnapshot, claim: ReturnType<typeof extractClaims>[number], secretFound: boolean): EvidenceRef {
  const rawLine = lineAt(snapshot.raw ?? "", claim.line) ?? claim.quote;
  const quote = secretFound ? redactSecrets(claim.quote) : claim.quote;
  return {
    docId: snapshot.docId,
    revision: snapshot.revision,
    path: snapshot.path,
    lineStart: claim.line,
    lineEnd: claim.line,
    quote,
    quoteSha256: sha256Hex(quote),
    sourceContentHash: snapshot.contentHash ?? sha256Hex(snapshot.raw ?? ""),
    locator: locatorFor(snapshot.docId, snapshot.revision, claim.line)
  };
}

function candidateHashFor(candidate: Omit<Candidate, "id" | "candidateHash" | "createdAt" | "status">): string {
  return sha256Hex(stableStringify(candidate));
}

function evidenceMatchesCurrent(current: KnowledgeItem, snapshot: SourceSnapshot, evidence: EvidenceRef, statement: string): boolean {
  if (current.evidence.length !== 1) {
    return false;
  }
  const existing = current.evidence[0] as EvidenceRef;
  return (
    current.statement === statement &&
    existing.docId === snapshot.docId &&
    existing.revision === snapshot.revision &&
    existing.sourceContentHash === snapshot.contentHash &&
    existing.quoteSha256 === evidence.quoteSha256 &&
    existing.lineStart === evidence.lineStart &&
    existing.lineEnd === evidence.lineEnd
  );
}

export function compileMock(input: CompileMockInput): CompileMockOutput {
  const latestSnapshots = [...input.latestSnapshots].sort((left, right) => left.docId.localeCompare(right.docId));
  const latestByDoc = new Map(latestSnapshots.map((snapshot) => [snapshot.docId, snapshot]));
  const itemsById = new Map(input.currentItems.map((item) => [item.itemId, item]));
  const existingById = new Map(input.existingCandidates.map((candidate) => [candidate.id, candidate]));
  const existingPendingByItem = new Map<string, Candidate[]>();
  for (const candidate of input.existingCandidates) {
    if (candidate.status === "pending") {
      const list = existingPendingByItem.get(candidate.itemId) ?? [];
      list.push(candidate);
      existingPendingByItem.set(candidate.itemId, list);
    }
  }

  interface ClaimOccurrence {
    snapshot: SourceSnapshot;
    claim: ReturnType<typeof extractClaims>[number];
    secretFound: boolean;
    itemId: string;
    evidence: EvidenceRef;
  }

  const occurrences: ClaimOccurrence[] = [];
  let extractedClaims = 0;
  for (const snapshot of latestSnapshots) {
    if (!snapshot.present || snapshot.raw === null) {
      continue;
    }
    const secretFound = scanSecrets(snapshot.raw).length > 0;
    let claims: ReturnType<typeof extractClaims>;
    try {
      claims = extractClaims(snapshot.raw);
    } catch {
      continue;
    }
    for (const claim of claims) {
      extractedClaims += 1;
      const itemId = itemIdFor(claim.kind, claim.key, snapshot.appliesTo);
      occurrences.push({
        snapshot,
        claim,
        secretFound,
        itemId,
        evidence: evidenceFor(snapshot, claim, secretFound)
      });
    }
  }

  const occurrenceCount = new Map<string, number>();
  for (const occurrence of occurrences) {
    occurrenceCount.set(occurrence.itemId, (occurrenceCount.get(occurrence.itemId) ?? 0) + 1);
  }

  const created: Candidate[] = [];
  const superseded = new Set<string>();
  let candidatesSkipped = 0;
  let candidatesQuarantined = 0;
  let withdrawalsProposed = 0;
  let supersededCandidates = 0;
  const matchedPublishedItemIds = new Set<string>();

  for (const occurrence of occurrences) {
    const { snapshot, claim, secretFound, itemId, evidence } = occurrence;
    const current = itemsById.get(itemId);
    if (current?.status === "withdrawn") {
      candidatesSkipped += 1;
      continue;
    }
    if (current && current.status === "published" && evidenceMatchesCurrent(current, snapshot, evidence, claim.statement)) {
      matchedPublishedItemIds.add(itemId);
      candidatesSkipped += 1;
      continue;
    }

    const duplicateAnchor = (occurrenceCount.get(itemId) ?? 0) > 1;
    const accessValid = snapshot.access.length > 0;
    const quarantineReasons: string[] = [];
    if (secretFound) {
      quarantineReasons.push("source-contains-secret");
    }
    if (duplicateAnchor) {
      quarantineReasons.push("duplicate-anchor");
    }
    if (!accessValid) {
      quarantineReasons.push("missing-access-scope");
    }
    const quarantined = quarantineReasons.length > 0;
    const statement = secretFound ? redactSecrets(claim.statement) : claim.statement;
    const evidenceVerified = (lineAt(snapshot.raw ?? "", claim.line) ?? null) === claim.quote;
    const baseItemVersion = current?.version ?? 0;
    const proposedVersion = baseItemVersion + 1;
    const candidateWithoutIdentity: Omit<Candidate, "id" | "candidateHash" | "createdAt" | "status"> = {
      itemId,
      itemKey: claim.key,
      kind: claim.kind,
      operation: "upsert",
      title: snapshot.title,
      statement,
      appliesTo: normalizeAppliesTo(snapshot.appliesTo),
      access: [...snapshot.access].sort(),
      ...(claim.fromKey ? { fromKey: claim.fromKey } : {}),
      ...(claim.toKey ? { toKey: claim.toKey } : {}),
      evidence: [evidence],
      baseSourceRevisions: { [snapshot.docId]: snapshot.revision },
      baseItemVersion,
      proposedVersion,
      previousHash: current ? itemContentHash(current) : null,
      checks: {
        evidenceVerified,
        secretScan: secretFound ? "redacted" : "clean",
        accessValid,
        baseCurrentAtCompile: true
      },
      quarantined,
      quarantineReasons,
      simulated: true,
      engine: MOCK_ENGINE
    };
    const candidateHash = candidateHashFor(candidateWithoutIdentity);
    const id = `cand-${candidateHash.slice(0, 16)}`;
    matchedPublishedItemIds.add(itemId);
    if (existingById.has(id)) {
      candidatesSkipped += 1;
      continue;
    }
    const candidate: Candidate = {
      ...candidateWithoutIdentity,
      id,
      candidateHash,
      status: "pending",
      createdAt: input.now
    };
    created.push(candidate);
    if (quarantined) {
      candidatesQuarantined += 1;
    }
    for (const pending of existingPendingByItem.get(itemId) ?? []) {
      if (pending.id !== id && !superseded.has(pending.id)) {
        superseded.add(pending.id);
      }
    }
  }

  for (const current of [...input.currentItems].sort((left, right) => left.itemId.localeCompare(right.itemId))) {
    if (current.status !== "published" || matchedPublishedItemIds.has(current.itemId)) {
      continue;
    }
    const baseSourceRevisions: Record<string, number> = {};
    for (const evidence of current.evidence) {
      const latest = latestByDoc.get(evidence.docId);
      if (latest) {
        baseSourceRevisions[evidence.docId] = latest.revision;
      }
    }
    const candidateWithoutIdentity: Omit<Candidate, "id" | "candidateHash" | "createdAt" | "status"> = {
      itemId: current.itemId,
      itemKey: current.key,
      kind: current.kind,
      operation: "withdraw",
      title: current.title,
      statement: `最新源版本中未找到稳定锚点 ${current.key}，建议撤回原声明。`,
      appliesTo: normalizeAppliesTo(current.appliesTo),
      access: [...current.access].sort(),
      ...(current.fromKey ? { fromKey: current.fromKey } : {}),
      ...(current.toKey ? { toKey: current.toKey } : {}),
      evidence: current.evidence.map((evidence) => ({ ...evidence })),
      baseSourceRevisions,
      baseItemVersion: current.version,
      proposedVersion: current.version + 1,
      previousHash: itemContentHash(current),
      checks: {
        evidenceVerified: true,
        secretScan: "clean",
        accessValid: current.access.length > 0,
        baseCurrentAtCompile: true
      },
      quarantined: false,
      quarantineReasons: [],
      simulated: true,
      engine: MOCK_ENGINE
    };
    const candidateHash = candidateHashFor(candidateWithoutIdentity);
    const id = `cand-${candidateHash.slice(0, 16)}`;
    if (existingById.has(id)) {
      candidatesSkipped += 1;
      continue;
    }
    const candidate: Candidate = {
      ...candidateWithoutIdentity,
      id,
      candidateHash,
      status: "pending",
      createdAt: input.now
    };
    created.push(candidate);
    withdrawalsProposed += 1;
    for (const pending of existingPendingByItem.get(current.itemId) ?? []) {
      if (pending.id !== id && !superseded.has(pending.id)) {
        superseded.add(pending.id);
      }
    }
  }

  created.sort((left, right) => left.id.localeCompare(right.id));
  const supersededCandidateIds = [...superseded].sort();
  supersededCandidates = supersededCandidateIds.length;
  const report: CompileReport = {
    simulated: true,
    engine: MOCK_ENGINE,
    llmUsed: false,
    scannedSources: latestSnapshots.length,
    extractedClaims,
    candidatesCreated: created.length,
    candidatesSkipped,
    candidatesQuarantined,
    withdrawalsProposed,
    supersededCandidates,
    candidateIds: created.map((candidate) => candidate.id),
    conflicts: []
  };
  return { candidates: created, supersededCandidateIds, report };
}
