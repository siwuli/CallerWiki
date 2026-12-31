export interface WikiLinkDocument {
  docId: string;
  title: string;
  path: string;
}

export interface ParsedWikiLink {
  start: number;
  end: number;
  targetStart: number;
  targetEnd: number;
  target: string;
  text: string;
}

export interface ParsedMarkdownLink {
  start: number;
  end: number;
  targetStart: number;
  targetEnd: number;
  target: string;
  angle: boolean;
  encoded: boolean;
  label: string;
}

export interface DocumentLinkIndex<T extends WikiLinkDocument = WikiLinkDocument> {
  general: Map<string, T[]>;
  path: Map<string, T[]>;
  byId: Map<string, T>;
}

export type DocumentLinkResolution<T extends WikiLinkDocument = WikiLinkDocument> =
  | { status: "resolved"; doc: T; kind: "wiki" | "markdown" | "relative" }
  | { status: "unresolved" }
  | { status: "ambiguous"; candidates: T[] }
  | { status: "ignored" };

export interface LinkRepairSimulation {
  content: string;
  changed: boolean;
  conflicts: string[];
}

export interface LinkRepairMove {
  docId: string;
  fromPath: string;
  toPath: string;
}

export interface LinkRepairConflict {
  docId: string;
  title: string;
  details: string[];
}

export interface LinkRepairReport {
  updated: Array<{ docId: string; title: string }>;
  conflicts: LinkRepairConflict[];
  hiddenConflicts: boolean;
  error?: string;
}

const MD_EXTENSION = /\.md$/i;

function trimLinkPath(value: string): string {
  return value
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^vault\/+/i, "")
    .replace(/^(?:\.\/)+/, "")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

/** Identity key for path, title and docId lookups. NFC only; never NFKC. */
export function normalizeLinkIdentity(value: string): string {
  return trimLinkPath(value).replace(MD_EXTENSION, "").normalize("NFC").toLowerCase();
}

export function buildDocumentLinkIndex<T extends WikiLinkDocument>(
  docs: T[]
): DocumentLinkIndex<T> {
  const index: DocumentLinkIndex<T> = {
    general: new Map(),
    path: new Map(),
    byId: new Map()
  };
  const add = (map: Map<string, T[]>, key: string, doc: T): void => {
    if (!key) return;
    const existing = map.get(key) ?? [];
    if (!existing.some((entry) => entry.docId === doc.docId)) {
      existing.push(doc);
      map.set(key, existing);
    }
  };
  for (const doc of docs) {
    index.byId.set(doc.docId, doc);
    const relative = normalizeLinkIdentity(doc.path);
    if (relative) {
      add(index.path, relative, doc);
    }
    for (const key of [doc.docId, doc.title, doc.path]) {
      add(index.general, normalizeLinkIdentity(key), doc);
    }
    if (relative) {
      const segments = relative.split("/");
      for (let start = 0; start < segments.length; start += 1) {
        add(index.general, segments.slice(start).join("/"), doc);
      }
    }
  }
  return index;
}

export function buildWikiLinkIndex(docs: WikiLinkDocument[]): Map<string, WikiLinkDocument[]> {
  return buildDocumentLinkIndex(docs).general;
}

export function resolveWikiTarget(
  index: Map<string, WikiLinkDocument[]>,
  target: string
): WikiLinkDocument | null {
  const found = index.get(normalizeLinkIdentity(target.split("|")[0]!.split("#")[0]!));
  return found && found.length === 1 ? found[0]! : null;
}

type CandidateLookup<T> =
  | { kind: "none"; candidates: [] }
  | { kind: "self"; candidates: [] }
  | { kind: "one"; candidates: [T] }
  | { kind: "many"; candidates: T[] };

function lookupCandidates<T extends WikiLinkDocument>(
  set: T[] | undefined,
  sourceDocId: string
): CandidateLookup<T> {
  if (!set || set.length === 0) return { kind: "none", candidates: [] };
  const candidates = set
    .filter((entry) => entry.docId !== sourceDocId)
    .sort((left, right) => left.docId.localeCompare(right.docId));
  if (set.length > 1) {
    // Ambiguity is a property of the target before excluding the source. A
    // link from one of two same-named documents is still ambiguous, never a
    // forced edge to the other document.
    return { kind: "many", candidates };
  }
  if (candidates.length === 0) return { kind: "self", candidates: [] };
  return { kind: "one", candidates: [candidates[0]!] };
}

function resolvePosixPath(baseDir: string, target: string): string | null {
  const combined = target.startsWith("/") ? target.slice(1) : `${baseDir}/${target}`;
  const parts: string[] = [];
  for (const part of combined.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

function lastPathExtension(value: string): string {
  const base = value.slice(value.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

export function cleanMarkdownTarget(raw: string): string | null {
  let target = raw.trim().replace(/^<|>$/g, "");
  if (!target || target.startsWith("#") || target.startsWith("//")) {
    return null;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) {
    return null;
  }
  target = target.split("#")[0]!.split("?")[0]!.trim();
  if (!target) {
    return null;
  }
  try {
    target = decodeURIComponent(target);
  } catch {
    // Keep the literal target; it will resolve or be reported without throwing.
  }
  target = target.replace(/\\/g, "/");
  return target || null;
}

export function resolveLinkTarget<T extends WikiLinkDocument>(
  indexes: DocumentLinkIndex<T>,
  source: Pick<WikiLinkDocument, "docId" | "path">,
  attempt: { kind: "wiki" | "markdown"; target: string }
): DocumentLinkResolution<T> {
  if (attempt.kind === "wiki") {
    const target = attempt.target.trim();
    if (!target) return { status: "ignored" };
    const key = normalizeLinkIdentity(target);
    if (!key) return { status: "ignored" };
    const outcome = lookupCandidates(indexes.general.get(key), source.docId);
    if (outcome.kind === "one") {
      return { status: "resolved", doc: outcome.candidates[0], kind: "wiki" };
    }
    if (outcome.kind === "many") return { status: "ambiguous", candidates: outcome.candidates };
    if (outcome.kind === "self") return { status: "ignored" };
    if (/[\/.]/.test(target)) {
      const extension = lastPathExtension(target);
      if (extension && extension !== "md") return { status: "ignored" };
    }
    return { status: "unresolved" };
  }

  const target = cleanMarkdownTarget(attempt.target);
  if (!target) return { status: "ignored" };
  const extension = lastPathExtension(target);

  const sourceRel = trimLinkPath(source.path).replace(MD_EXTENSION, "");
  const baseDir = sourceRel.includes("/") ? sourceRel.slice(0, sourceRel.lastIndexOf("/")) : "";

  if (target.startsWith("/")) {
    const direct = lookupCandidates(
      indexes.path.get(normalizeLinkIdentity(target)),
      source.docId
    );
    if (direct.kind === "one") {
      return { status: "resolved", doc: direct.candidates[0], kind: "markdown" };
    }
    if (direct.kind === "many") return { status: "ambiguous", candidates: direct.candidates };
    if (direct.kind === "self") return { status: "ignored" };
  } else {
    const relativePath = resolvePosixPath(baseDir, target);
    if (relativePath) {
      const relative = lookupCandidates(
        indexes.path.get(normalizeLinkIdentity(relativePath)),
        source.docId
      );
      if (relative.kind === "one") {
        return { status: "resolved", doc: relative.candidates[0], kind: "relative" };
      }
      if (relative.kind === "many") return { status: "ambiguous", candidates: relative.candidates };
      if (relative.kind === "self") return { status: "ignored" };
    }
    if (!target.includes("/")) {
      const fallback = lookupCandidates(
        indexes.general.get(normalizeLinkIdentity(target)),
        source.docId
      );
      if (fallback.kind === "one") {
        return { status: "resolved", doc: fallback.candidates[0], kind: "markdown" };
      }
      if (fallback.kind === "many") return { status: "ambiguous", candidates: fallback.candidates };
      if (fallback.kind === "self") return { status: "ignored" };
    }
  }

  if (extension && extension !== "md") return { status: "ignored" };
  return { status: "unresolved" };
}

function isEscaped(text: string, index: number): boolean {
  let slashes = 0;
  for (let cursor = index - 1; cursor >= 0 && text[cursor] === "\\"; cursor -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

/** Replaces fenced, unclosed-fenced and matched inline code with spaces, preserving offsets. */
export function maskCodeForLinks(content: string): string {
  const chars = content.split("");
  const mask = (start: number, end: number): void => {
    for (let index = start; index < end && index < chars.length; index += 1) {
      if (chars[index] !== "\n" && chars[index] !== "\r") chars[index] = " ";
    }
  };

  let offset = 0;
  let fence: { char: string; length: number } | null = null;
  while (offset <= content.length) {
    const newline = content.indexOf("\n", offset);
    const end = newline < 0 ? content.length : newline;
    const line = content.slice(offset, end);
    if (fence) {
      mask(offset, end);
      const close = /^ {0,3}(`{3,}|~{3,})[ \t\r]*$/.exec(line);
      if (close && close[1]![0] === fence.char && close[1]!.length >= fence.length) {
        fence = null;
      }
    } else {
      const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (open) {
        const marker = open[1]!;
        const info = open[2] ?? "";
        if (!(marker[0] === "`" && info.includes("`"))) {
          fence = { char: marker[0]!, length: marker.length };
          mask(offset, end);
        }
      }
    }
    if (newline < 0) break;
    offset = newline + 1;
  }

  for (let index = 0; index < chars.length; ) {
    if (chars[index] !== "`" || isEscaped(content, index)) {
      index += 1;
      continue;
    }
    let run = 1;
    while (chars[index + run] === "`") run += 1;
    let cursor = index + run;
    let close = -1;
    while (cursor < chars.length) {
      if (chars[cursor] !== "`") {
        cursor += 1;
        continue;
      }
      let closingRun = 1;
      while (chars[cursor + closingRun] === "`") closingRun += 1;
      if (closingRun === run) {
        close = cursor + closingRun;
        break;
      }
      cursor += closingRun;
    }
    if (close < 0) {
      index += run;
      continue;
    }
    mask(index, close);
    index = close;
  }
  return chars.join("");
}

function parseWikiLinksOn(content: string, masked: string): ParsedWikiLink[] {
  const result: ParsedWikiLink[] = [];
  for (const match of masked.matchAll(/(?<!!)\[\[([^\]\n]+)\]\]/g)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const body = match[1] ?? "";
    const bodyStart = start + 2;
    const boundary = [body.indexOf("#"), body.indexOf("|")]
      .filter((value) => value >= 0)
      .sort((left, right) => left - right)[0];
    const targetSegment = body.slice(0, boundary ?? body.length);
    const target = targetSegment.trim();
    if (!target) continue;
    const leading = targetSegment.length - targetSegment.trimStart().length;
    const trailing = targetSegment.length - targetSegment.trimEnd().length;
    result.push({
      start,
      end,
      targetStart: bodyStart + leading,
      targetEnd: bodyStart + (boundary ?? body.length) - trailing,
      target,
      text: body
    });
  }
  return result;
}

/** Finds wiki links outside code. Embeds are attachments, not document links. */
export function parseWikiLinks(content: string): ParsedWikiLink[] {
  return parseWikiLinksOn(content, maskCodeForLinks(content));
}

function skipInlineWhitespace(text: string, index: number): number {
  let cursor = index;
  while (cursor < text.length && /\s/.test(text[cursor]!)) cursor += 1;
  return cursor;
}

function findInlineLinkClose(masked: string, index: number): number {
  let cursor = skipInlineWhitespace(masked, index);
  if (masked[cursor] === ")") return cursor;
  const quote = masked[cursor];
  if (quote === '"' || quote === "'") {
    cursor += 1;
    while (cursor < masked.length) {
      if (masked[cursor] === "\\") {
        cursor += 2;
        continue;
      }
      if (masked[cursor] === quote) {
        cursor += 1;
        break;
      }
      cursor += 1;
    }
    if (masked[cursor - 1] !== quote) return -1;
    cursor = skipInlineWhitespace(masked, cursor);
    return masked[cursor] === ")" ? cursor : -1;
  }
  if (quote === "(") {
    let depth = 0;
    while (cursor < masked.length) {
      const char = masked[cursor];
      if (char === "\\") {
        cursor += 2;
        continue;
      }
      if (char === "(") depth += 1;
      if (char === ")") {
        depth -= 1;
        if (depth === 0) {
          cursor += 1;
          break;
        }
      }
      cursor += 1;
    }
    cursor = skipInlineWhitespace(masked, cursor);
    return masked[cursor] === ")" ? cursor : -1;
  }
  return -1;
}

interface InlineDestination {
  rawStart: number;
  rawEnd: number;
  closeParen: number;
  angle: boolean;
}

function parseInlineDestination(masked: string, openParen: number): InlineDestination | null {
  let cursor = skipInlineWhitespace(masked, openParen + 1);
  if (masked[cursor] === "<") {
    const rawStart = cursor + 1;
    cursor = rawStart;
    while (cursor < masked.length) {
      if (masked[cursor] === "\\") {
        cursor += 2;
        continue;
      }
      if (masked[cursor] === ">") break;
      if (masked[cursor] === "\n" || masked[cursor] === "\r") return null;
      cursor += 1;
    }
    if (masked[cursor] !== ">") return null;
    const closeParen = findInlineLinkClose(masked, cursor + 1);
    if (closeParen < 0) return null;
    return { rawStart, rawEnd: cursor, closeParen, angle: true };
  }

  const rawStart = cursor;
  let depth = 0;
  while (cursor < masked.length) {
    const char = masked[cursor];
    if (char === "\\") {
      cursor += 2;
      continue;
    }
    if (char === "\n" || char === "\r") return null;
    if (char === "(") {
      depth += 1;
      cursor += 1;
      continue;
    }
    if (char === ")") {
      if (depth === 0) {
        return { rawStart, rawEnd: cursor, closeParen: cursor, angle: false };
      }
      depth -= 1;
      cursor += 1;
      continue;
    }
    if (/\s/.test(char!) && depth === 0) {
      const closeParen = findInlineLinkClose(masked, cursor);
      if (closeParen < 0) return null;
      return { rawStart, rawEnd: cursor, closeParen, angle: false };
    }
    cursor += 1;
  }
  return null;
}

/** Parses inline `[label](destination)` links, never reference definitions. */
export function parseInlineMarkdownLinks(content: string): ParsedMarkdownLink[] {
  const masked = maskCodeForLinks(content);
  const wikiLinks = parseWikiLinksOn(content, masked);
  const result: ParsedMarkdownLink[] = [];
  for (const match of masked.matchAll(/(?<!!)\[([^\]\n]*)\]\(/g)) {
    const start = match.index ?? 0;
    const openParen = start + match[0].length - 1;
    if (wikiLinks.some((link) => start >= link.start && start < link.end)) continue;
    const destination = parseInlineDestination(masked, openParen);
    if (!destination) continue;
    let targetStart = destination.rawStart;
    let targetEnd = destination.rawEnd;
    while (targetStart < targetEnd && /\s/.test(content[targetStart]!)) targetStart += 1;
    while (targetEnd > targetStart && /\s/.test(content[targetEnd - 1]!)) targetEnd -= 1;
    let cut = targetEnd;
    for (let cursor = targetStart; cursor < targetEnd; cursor += 1) {
      if ((content[cursor] === "#" || content[cursor] === "?") && !isEscaped(content, cursor)) {
        cut = cursor;
        break;
      }
    }
    while (cut > targetStart && /\s/.test(content[cut - 1]!)) cut -= 1;
    if (cut <= targetStart) continue;
    const target = content.slice(targetStart, cut);
    result.push({
      start,
      end: destination.closeParen + 1,
      targetStart,
      targetEnd: cut,
      target,
      angle: destination.angle,
      encoded: /%[0-9a-f]{2}/i.test(target),
      label: match[1] ?? ""
    });
  }
  return result;
}

function linkTextForConflict(content: string, start: number, end: number): string {
  const text = content.slice(start, end);
  return text.length > 200 ? `${text.slice(0, 197)}…` : text;
}

function isExplicitWikiPath(target: string): boolean {
  const raw = target.trim();
  return raw.includes("/") || /^vault\//i.test(raw);
}

function relativePathBetween(fromDir: string, targetPath: string): string {
  const from = fromDir ? fromDir.split("/") : [];
  const to = targetPath.split("/");
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) {
    common += 1;
  }
  return [
    ...Array.from({ length: from.length - common }, () => ".."),
    ...to.slice(common)
  ].join("/");
}

function encodeBareMarkdownPath(path: string): string {
  return path
    .split("/")
    .map((segment) => segment.replace(/[% ()<>#?\t]/g, (char) => encodeURIComponent(char)))
    .join("/");
}

function encodeFullMarkdownPath(path: string): string {
  return path
    .split("/")
    .map((segment) => (segment === "" ? "" : encodeURIComponent(segment)))
    .join("/");
}

function formatMarkdownReplacement(
  link: ParsedMarkdownLink,
  path: string
): string {
  if (link.encoded) return encodeFullMarkdownPath(path);
  if (link.angle) {
    return path.replace(/[%<>]/g, (char) => encodeURIComponent(char));
  }
  return encodeBareMarkdownPath(path);
}

function wikiReplacementTarget(
  link: ParsedWikiLink,
  move: LinkRepairMove
): string {
  const hadMd = MD_EXTENSION.test(link.target.trim());
  const prefix = /^(?:\.\/)+/.test(link.target.trim()) ? "./" : "";
  const destination = trimLinkPath(move.toPath).replace(MD_EXTENSION, "");
  return `${prefix}${destination}${hadMd ? ".md" : ""}`;
}

function markdownReplacementTarget(
  link: ParsedMarkdownLink,
  sourceAfter: WikiLinkDocument,
  targetAfter: WikiLinkDocument
): string {
  const targetRelative = trimLinkPath(targetAfter.path);
  const hadMd = MD_EXTENSION.test(link.target);
  const destination = hadMd ? targetRelative : targetRelative.replace(MD_EXTENSION, "");
  if (link.target.startsWith("/")) {
    return `/${destination}`;
  }
  const sourceRelative = trimLinkPath(sourceAfter.path);
  const withoutExt = sourceRelative.replace(MD_EXTENSION, "");
  const baseDir = withoutExt.includes("/") ? withoutExt.slice(0, withoutExt.lastIndexOf("/")) : "";
  let relative = relativePathBetween(baseDir, destination);
  if (/^(?:\.\/)+/.test(link.target) && !relative.startsWith(".")) {
    relative = `./${relative}`;
  }
  return relative;
}

export function simulateLinkRepair(input: {
  content: string;
  docId: string;
  oldIndex: DocumentLinkIndex;
  newIndex: DocumentLinkIndex;
  moves: LinkRepairMove[];
}): LinkRepairSimulation {
  const sourceBefore = input.oldIndex.byId.get(input.docId);
  const sourceAfter = input.newIndex.byId.get(input.docId);
  if (!sourceBefore || !sourceAfter) {
    return { content: input.content, changed: false, conflicts: [] };
  }
  const movesByDocId = new Map(input.moves.map((move) => [move.docId, move]));
  const replacements: Array<{ start: number; end: number; value: string }> = [];
  const conflicts: string[] = [];

  const movedCandidateIntersects = (
    ...resolutions: Array<DocumentLinkResolution<WikiLinkDocument>>
  ): boolean => {
    for (const resolution of resolutions) {
      const docs =
        resolution.status === "resolved"
          ? [resolution.doc]
          : resolution.status === "ambiguous"
            ? resolution.candidates
            : [];
      if (docs.some((doc) => movesByDocId.has(doc.docId))) return true;
    }
    return false;
  };

  const addConflict = (linkStart: number, linkEnd: number, detail: string): void => {
    conflicts.push(`${linkTextForConflict(input.content, linkStart, linkEnd)} ${detail}`);
  };

  const processLink = (
    kind: "wiki" | "markdown",
    linkStart: number,
    linkEnd: number,
    targetStart: number,
    targetEnd: number,
    before: DocumentLinkResolution<WikiLinkDocument>,
    after: DocumentLinkResolution<WikiLinkDocument>,
    explicitPath: boolean,
    replacementFor: (targetDoc: WikiLinkDocument) => { value: string; validates: boolean } | null
  ): void => {
    if (before.status === "ignored") return;

    if (before.status === "resolved") {
      const move = movesByDocId.get(before.doc.docId);
      const sourceMoved = movesByDocId.has(input.docId);
      const shouldRewrite =
        (kind === "wiki" && Boolean(move) && explicitPath) ||
        (kind === "markdown" && explicitPath && (Boolean(move) || sourceMoved));
      if (shouldRewrite) {
        const candidate = replacementFor(before.doc);
        if (candidate?.validates) {
          if (input.content.slice(targetStart, targetEnd) !== candidate.value) {
            replacements.push({ start: targetStart, end: targetEnd, value: candidate.value });
          }
          return;
        }
      }

      const sameResolved =
        after.status === "resolved" && after.doc.docId === before.doc.docId;
      if (sameResolved) {
        return;
      }
      if (after.status === "resolved") {
        addConflict(linkStart, linkEnd, "现在指向另一篇文档，未自动改写");
      } else if (after.status === "ambiguous") {
        addConflict(linkStart, linkEnd, "现在指向多个候选文档，未自动改写");
      } else {
        addConflict(linkStart, linkEnd, "不再指向原文档，未自动改写");
      }
      return;
    }

    if (before.status === "ambiguous") {
      if (movedCandidateIntersects(before, after)) {
        addConflict(linkStart, linkEnd, "存在多个候选文档，未自动改写");
      }
      return;
    }

    if (before.status === "unresolved") {
      if (after.status === "resolved") {
        if (movesByDocId.has(after.doc.docId) || movesByDocId.has(input.docId)) {
          addConflict(linkStart, linkEnd, "由未解析变为可解析，未自动改写");
        }
      } else if (after.status === "ambiguous" && movedCandidateIntersects(after)) {
        addConflict(linkStart, linkEnd, "未解析目标现在对应多个候选文档，未自动改写");
      }
    }
  };

  for (const link of parseWikiLinks(input.content)) {
    const before = resolveLinkTarget(input.oldIndex, sourceBefore, {
      kind: "wiki",
      target: link.target
    });
    const after = resolveLinkTarget(input.newIndex, sourceAfter, {
      kind: "wiki",
      target: link.target
    });
    processLink(
      "wiki",
      link.start,
      link.end,
      link.targetStart,
      link.targetEnd,
      before,
      after,
      isExplicitWikiPath(link.target),
      (targetDoc) => {
        const move = movesByDocId.get(targetDoc.docId);
        if (!move) return null;
        const value = wikiReplacementTarget(link, move);
        const rewritten = resolveLinkTarget(input.newIndex, sourceAfter, {
          kind: "wiki",
          target: value
        });
        return {
          value,
          validates:
            rewritten.status === "resolved" && rewritten.doc.docId === targetDoc.docId
        };
      }
    );
  }

  for (const link of parseInlineMarkdownLinks(input.content)) {
    const before = resolveLinkTarget(input.oldIndex, sourceBefore, {
      kind: "markdown",
      target: link.target
    });
    const after = resolveLinkTarget(input.newIndex, sourceAfter, {
      kind: "markdown",
      target: link.target
    });
    const explicitPath =
      link.target.startsWith("/") ||
      link.target.includes("/") ||
      (before.status === "resolved" && before.kind === "relative");
    processLink(
      "markdown",
      link.start,
      link.end,
      link.targetStart,
      link.targetEnd,
      before,
      after,
      explicitPath,
      (targetDoc) => {
        const targetAfter = input.newIndex.byId.get(targetDoc.docId);
        if (!targetAfter) return null;
        const rawCandidate = markdownReplacementTarget(link, sourceAfter, targetAfter);
        const value = formatMarkdownReplacement(link, rawCandidate);
        const rewritten = resolveLinkTarget(input.newIndex, sourceAfter, {
          kind: "markdown",
          target: value
        });
        return {
          value,
          validates:
            rewritten.status === "resolved" &&
            rewritten.doc.docId === targetDoc.docId &&
            (link.target.startsWith("/") || rewritten.kind === "relative")
        };
      }
    );
  }

  let content = input.content;
  for (const replacement of replacements.sort((left, right) => right.start - left.start)) {
    content = `${content.slice(0, replacement.start)}${replacement.value}${content.slice(replacement.end)}`;
  }
  return {
    content,
    changed: replacements.length > 0,
    conflicts: [...new Set(conflicts)]
  };
}
