import { ValidationError } from "./errors.ts";
import type { AppliesTo, DocKind, ItemKind, SourceFrontmatter } from "./types.ts";

export interface ExtractedClaim {
  kind: ItemKind;
  key: string;
  statement: string;
  line: number;
  quote: string;
  fromKey?: string;
  toKey?: string;
}

export interface ParsedSource {
  raw: string;
  body: string;
  frontmatter: SourceFrontmatter;
  claims: ExtractedClaim[];
}

const DOC_KINDS: DocKind[] = ["note", "manual", "reference", "meeting"];
const CLAIM_RE = /^- 【(事实|关系|手册)】\s*key=([a-z0-9][a-z0-9._-]{2,80})\s+::\s+(.+)$/;
const RELATION_RE = /^(.+?)\s+\|\s+从:\s*([a-z0-9][a-z0-9._-]{2,80})\s+\|\s+到:\s*([a-z0-9][a-z0-9._-]{2,80})$/;

const SECRET_PATTERNS: RegExp[] = [
  /\bTEST-ONLY-SYNTHETIC-VALUE\b/g,
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{8,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{8,}\b/g,
  /\bAKIA[0-9A-Z]{8,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{8,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*["']?[^\s"']{6,}/gi,
  /(?:密码|口令|令牌|密钥)\s*[:：=]\s*[^\s，。；]{6,}/g
];

export function normalizeMarkdown(raw: string): string {
  return raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseInlineList(value: string, field: string): string[] {
  const trimmed = value.trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
    throw new ValidationError(`frontmatter 字段 ${field} 必须是行内数组，例如 [a, b]`);
  }
  const inner = trimmed.slice(1, -1).trim();
  if (inner === "") {
    return [];
  }
  return inner.split(",").map((item) => unquote(item)).filter((item) => item.length > 0);
}

function parseScalar(value: string, field: string): string | string[] {
  const trimmed = value.trim();
  if (trimmed === "|" || trimmed === ">" || trimmed === "|-" || trimmed === ">-") {
    throw new ValidationError(`frontmatter 字段 ${field} 不支持块标量`);
  }
  if (trimmed.startsWith("[")) {
    return parseInlineList(trimmed, field);
  }
  return unquote(trimmed);
}

function parseFrontmatterYaml(yaml: string): Record<string, unknown> {
  const lines = yaml.split("\n");
  const result: Record<string, unknown> = {};
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "" || line.trim().startsWith("#")) {
      index += 1;
      continue;
    }
    if (/^\s/.test(line)) {
      throw new ValidationError("frontmatter 缩进无效：缩进行必须归属于上一个映射字段");
    }
    const match = /^([A-Za-z][A-Za-z0-9_-]*):(.*)$/.exec(line);
    if (!match) {
      throw new ValidationError(`frontmatter 行无法解析：${line}`);
    }
    const key = match[1] as string;
    const rest = match[2] ?? "";
    if (rest.trim() !== "") {
      result[key] = parseScalar(rest, key);
      index += 1;
      continue;
    }
    const nested: string[] = [];
    index += 1;
    while (index < lines.length) {
      const child = lines[index] ?? "";
      if (child.trim() === "" || child.trim().startsWith("#")) {
        index += 1;
        continue;
      }
      if (!/^\s/.test(child)) {
        break;
      }
      nested.push(child);
      index += 1;
    }
    if (nested.length === 0) {
      result[key] = "";
      continue;
    }
    const first = nested[0]?.trim() ?? "";
    if (first.startsWith("- ")) {
      result[key] = nested.map((entry) => {
        const item = entry.trim();
        if (!item.startsWith("- ")) {
          throw new ValidationError(`frontmatter 字段 ${key} 的列表项格式无效`);
        }
        return unquote(item.slice(2));
      });
    } else {
      const map: Record<string, string> = {};
      for (const entry of nested) {
        const childMatch = /^\s+([A-Za-z0-9_.-]+):\s*(.*)$/.exec(entry);
        if (!childMatch) {
          throw new ValidationError(`frontmatter 字段 ${key} 的映射行无法解析：${entry.trim()}`);
        }
        map[childMatch[1] as string] = unquote(childMatch[2] ?? "");
      }
      result[key] = map;
    }
  }
  return result;
}

function splitFrontmatter(raw: string): { yaml: string; body: string } {
  const lines = raw.split("\n");
  if (lines[0] !== "---") {
    throw new ValidationError("Markdown 源文件缺少开头的 YAML frontmatter（---）");
  }
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i] === "---") {
      end = i;
      break;
    }
  }
  if (end < 0) {
    throw new ValidationError("Markdown 源文件的 YAML frontmatter 未闭合");
  }
  return {
    yaml: lines.slice(1, end).join("\n"),
    body: lines.slice(end + 1).join("\n")
  };
}

function validateAttachmentName(name: string): void {
  if (name.length === 0 || name.length > 180) {
    throw new ValidationError("附件名长度无效");
  }
  if (name.includes("/") || name.includes("\\") || name.includes("..") || name.includes("\0")) {
    throw new ValidationError(`附件名不允许路径分隔符或上级引用：${name}`);
  }
  if (!/^[^/\\\0]+\.[A-Za-z0-9]{1,8}$/.test(name)) {
    throw new ValidationError(`附件名必须包含合法扩展名：${name}`);
  }
}

export function validateFrontmatter(value: Record<string, unknown>): SourceFrontmatter {
  const id = typeof value.id === "string" ? value.id : "";
  if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(id)) {
    throw new ValidationError("frontmatter.id 必须为 3-64 位小写字母、数字或连字符组成的稳定 ID");
  }
  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (title.length === 0 || title.length > 120) {
    throw new ValidationError("frontmatter.title 必须为非空且不超过 120 字符");
  }
  const type = value.type;
  if (typeof type !== "string" || !DOC_KINDS.includes(type as DocKind)) {
    throw new ValidationError(`frontmatter.type 必须是 ${DOC_KINDS.join("/")} 之一`);
  }
  if (!Array.isArray(value.access) || value.access.some((entry) => typeof entry !== "string")) {
    throw new ValidationError("frontmatter.access 必须是范围字符串数组");
  }
  const access = [...new Set(value.access as string[])].sort();
  if (access.length === 0 || access.some((scope) => !/^[a-z][a-z0-9_-]*:[a-z0-9_-]+$/.test(scope))) {
    throw new ValidationError("frontmatter.access 必须包含至少一个形如 team:alpha 的范围");
  }
  if (
    value.appliesTo === null ||
    typeof value.appliesTo !== "object" ||
    Array.isArray(value.appliesTo) ||
    Object.keys(value.appliesTo as object).length === 0
  ) {
    throw new ValidationError("frontmatter.appliesTo 必须是非空映射");
  }
  const appliesTo: AppliesTo = {};
  for (const [key, raw] of Object.entries(value.appliesTo as Record<string, unknown>)) {
    if (!/^[a-z][a-z0-9_-]*$/.test(key) || typeof raw !== "string" || raw.trim() === "") {
      throw new ValidationError(`frontmatter.appliesTo 条目无效：${key}`);
    }
    appliesTo[key] = raw.trim();
  }
  const rawAttachments = value.attachments ?? [];
  if (!Array.isArray(rawAttachments) || rawAttachments.some((entry) => typeof entry !== "string")) {
    throw new ValidationError("frontmatter.attachments 必须是附件名数组");
  }
  const attachments = rawAttachments as string[];
  attachments.forEach(validateAttachmentName);
  const rawTags = value.tags ?? [];
  if (!Array.isArray(rawTags) || rawTags.some((entry) => typeof entry !== "string")) {
    throw new ValidationError("frontmatter.tags 必须是字符串数组");
  }
  return {
    id,
    title,
    type: type as DocKind,
    access,
    appliesTo,
    attachments,
    tags: rawTags as string[]
  };
}

export function extractClaims(raw: string): ExtractedClaim[] {
  const lines = raw.split("\n");
  const claims: ExtractedClaim[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = (lines[index] ?? "").trim();
    const match = CLAIM_RE.exec(line);
    if (!match) {
      continue;
    }
    const [, rawKind, key, remainder] = match;
    const kind = rawKind === "事实" ? "fact" : rawKind === "关系" ? "relation" : "manual";
    let statement = (remainder ?? "").trim();
    let fromKey: string | undefined;
    let toKey: string | undefined;
    if (kind === "relation") {
      const relationMatch = RELATION_RE.exec(statement);
      if (!relationMatch) {
        throw new ValidationError(`关系声明格式无效（需含 从: 与 到:）：${line}`);
      }
      statement = (relationMatch[1] ?? "").trim();
      fromKey = relationMatch[2];
      toKey = relationMatch[3];
    }
    if (statement.length === 0) {
      throw new ValidationError(`声明正文为空：${line}`);
    }
    claims.push({
      kind: kind as ItemKind,
      key: key as string,
      statement,
      line: index + 1,
      quote: line,
      fromKey,
      toKey
    });
  }
  return claims;
}

export function parseMarkdownSource(raw: string): ParsedSource {
  const normalized = normalizeMarkdown(raw);
  const { yaml, body } = splitFrontmatter(normalized);
  const parsedYaml = parseFrontmatterYaml(yaml);
  const frontmatter = validateFrontmatter(parsedYaml);
  return {
    raw: normalized,
    body,
    frontmatter,
    claims: extractClaims(normalized)
  };
}

export function scanSecrets(text: string): string[] {
  const found = new Set<string>();
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      if (match[0]) {
        found.add(match[0]);
      }
    }
  }
  return [...found].sort();
}

export function redactSecrets(text: string): string {
  let redacted = text;
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    redacted = redacted.replace(pattern, "[REDACTED_FAKE_SECRET]");
  }
  return redacted;
}

export function lineAt(raw: string, line: number): string | null {
  const lines = raw.split("\n");
  if (line < 1 || line > lines.length) {
    return null;
  }
  return lines[line - 1] ?? null;
}
