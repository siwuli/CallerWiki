import { CallerWikiError } from "./errors.ts";
import { sameScopeSet } from "./folder-domain.ts";
import { canAccess } from "./search.ts";
import type { FnsSyncCoordinator } from "./fns-sync.ts";
import type { CallerWikiService } from "./service.ts";
import {
  buildDocumentLinkIndex,
  simulateLinkRepair,
  type LinkRepairConflict,
  type LinkRepairMove,
  type LinkRepairReport
} from "./wiki-links.ts";

interface RepairDocument {
  docId: string;
  title: string;
  path: string;
  access: string[];
  raw: string;
  revision: number;
}

/**
 * Rewrites only unambiguous path-based wiki and inline Markdown links through
 * the existing FNS revision flow. All other affected links are left untouched
 * and reported.
 * Hidden documents are inspected internally only to produce a non-identifying
 * hiddenConflicts flag; their names, paths, counts, and content never leave here.
 */
export async function repairLinksAfterMoves(
  service: CallerWikiService,
  fns: FnsSyncCoordinator,
  principal: { id: string; scopes: string[] },
  moves: LinkRepairMove[],
  scopeAccess: string[]
): Promise<LinkRepairReport> {
  const snapshots = await service.listLatestSnapshots();
  const moveByDocId = new Map(moves.map((move) => [move.docId, move]));
  const docs: RepairDocument[] = snapshots
    .filter((snapshot) => snapshot.present && snapshot.raw !== null)
    .map((snapshot) => ({
      docId: snapshot.docId,
      title: snapshot.title,
      path: snapshot.path,
      access: [...snapshot.access],
      raw: snapshot.raw as string,
      revision: snapshot.revision
    }));
  if (docs.length === 0 || moves.length === 0) {
    return { updated: [], conflicts: [], hiddenConflicts: false };
  }

  const docsBefore: RepairDocument[] = docs.map((doc) => {
    const move = moveByDocId.get(doc.docId);
    return move ? { ...doc, path: `vault/${move.fromPath}` } : doc;
  });
  const visibleBefore = docsBefore.filter((doc) => canAccess(doc.access, principal.scopes));
  const visibleAfter = docs.filter((doc) => canAccess(doc.access, principal.scopes));
  const oldIndex = buildDocumentLinkIndex(visibleBefore);
  const newIndex = buildDocumentLinkIndex(visibleAfter);
  const oldFullIndex = buildDocumentLinkIndex(docsBefore);
  const newFullIndex = buildDocumentLinkIndex(docs);

  const updated: Array<{ docId: string; title: string }> = [];
  const conflicts: LinkRepairConflict[] = [];
  let hiddenConflicts = false;

  for (const doc of docs) {
    const visible = canAccess(doc.access, principal.scopes);
    if (!visible) {
      const simulation = simulateLinkRepair({
        content: doc.raw,
        docId: doc.docId,
        oldIndex: oldFullIndex,
        newIndex: newFullIndex,
        moves
      });
      if (simulation.changed || simulation.conflicts.length > 0) {
        hiddenConflicts = true;
      }
      continue;
    }
    const simulation = simulateLinkRepair({
      content: doc.raw,
      docId: doc.docId,
      oldIndex,
      newIndex,
      moves
    });
    if (!simulation.changed && simulation.conflicts.length === 0) {
      continue;
    }
    const details = [...simulation.conflicts];
    if (simulation.changed) {
      if (!sameScopeSet(doc.access, scopeAccess)) {
        details.push("访问范围与移动范围不同，未自动改写");
      } else {
        try {
          await fns.saveDocument(principal, doc.docId, {
            baseRevision: doc.revision,
            content: simulation.content
          });
          updated.push({ docId: doc.docId, title: doc.title });
        } catch (error) {
          details.push(
            error instanceof CallerWikiError
              ? `写入未完成：${error.message}`
              : "写入未完成，未自动改写"
          );
        }
      }
    }
    if (details.length > 0) {
      conflicts.push({
        docId: doc.docId,
        title: doc.title,
        details: [...new Set(details)]
      });
    }
  }

  return {
    updated: updated.sort((left, right) => left.title.localeCompare(right.title, "zh-CN")),
    conflicts: conflicts.sort((left, right) => left.title.localeCompare(right.title, "zh-CN")),
    hiddenConflicts
  };
}
