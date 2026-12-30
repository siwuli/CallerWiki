import type { AppliesTo, PublicItem } from "./types.ts";

export function normalizeSearchText(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function tokenizeForSearch(text: string): string[] {
  const normalized = normalizeSearchText(text);
  const tokens = new Set<string>();
  for (const match of normalized.matchAll(/[a-z0-9][a-z0-9._-]*/g)) {
    const word = match[0];
    if (word.length >= 2) {
      tokens.add(word);
    }
  }
  for (const match of normalized.matchAll(/\p{Script=Han}+/gu)) {
    const run = match[0];
    if (run.length <= 2) {
      tokens.add(run);
      continue;
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      tokens.add(run.slice(index, index + 2));
    }
    if (run.length <= 8) {
      tokens.add(run);
    }
  }
  return [...tokens].sort();
}

export interface SearchScore {
  score: number;
  distinctMatched: number;
  tokenCount: number;
  fullPhrase: boolean;
}

export function evaluateSearchQuery(
  query: string,
  item: Pick<PublicItem, "title" | "statement" | "key" | "appliesTo">
): SearchScore {
  const normalizedQuery = normalizeSearchText(query);
  const tokens = tokenizeForSearch(query);
  if (normalizedQuery === "") {
    return { score: 0, distinctMatched: 0, tokenCount: 0, fullPhrase: false };
  }
  const statementText = normalizeSearchText(item.statement);
  const titleText = normalizeSearchText(item.title);
  const keyText = normalizeSearchText(item.key);
  const appliesText = normalizeSearchText(Object.entries(item.appliesTo).flat().join(" "));
  let score = 0;
  let distinctMatched = 0;
  for (const token of tokens) {
    let matched = false;
    if (statementText.includes(token)) {
      score += 4;
      matched = true;
    }
    if (titleText.includes(token)) {
      score += 2;
      matched = true;
    }
    if (keyText.includes(token)) {
      score += 1;
      matched = true;
    }
    if (appliesText.includes(token)) {
      score += 1;
      matched = true;
    }
    if (matched) {
      distinctMatched += 1;
    }
  }
  let fullPhrase = false;
  if (statementText.includes(normalizedQuery)) {
    score += 4;
    fullPhrase = true;
  } else if (titleText.includes(normalizedQuery)) {
    score += 2;
    fullPhrase = true;
  } else if (keyText.includes(normalizedQuery)) {
    score += 1;
    fullPhrase = true;
  }
  return { score, distinctMatched, tokenCount: tokens.length, fullPhrase };
}

export function scoreItem(query: string, item: Pick<PublicItem, "title" | "statement" | "key" | "appliesTo">): number {
  return evaluateSearchQuery(query, item).score;
}

export function matchesAppliesTo(itemAppliesTo: AppliesTo, filter?: AppliesTo): boolean {
  if (!filter) {
    return true;
  }
  return Object.entries(filter).every(([key, value]) => itemAppliesTo[key] === value);
}

export function canAccess(accessScopes: string[], grantedScopes: string[]): boolean {
  if (accessScopes.length === 0) {
    return false;
  }
  const granted = new Set(grantedScopes);
  return accessScopes.some((scope) => granted.has(scope));
}

export function filterByAppliesTo(items: PublicItem[], filter?: AppliesTo): PublicItem[] {
  return items.filter((item) => matchesAppliesTo(item.appliesTo, filter));
}
