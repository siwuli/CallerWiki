import { normalizeMarkdown } from "./frontmatter.ts";

export interface MarkdownTocEntry {
  level: number;
  text: string;
  id: string;
}

export interface MarkdownRenderOptions {
  resolveWikiLink?: (target: string) => { docId: string; title: string } | null;
  attachments?: Array<{ name: string; sha256: string }>;
}

export interface MarkdownRenderResult {
  html: string;
  toc: MarkdownTocEntry[];
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function safeHref(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > 2048 || /[\x00-\x20\x7f]/.test(value)) {
    return null;
  }
  if (/^(https?:\/\/|mailto:)/i.test(value)) {
    return value;
  }
  if (/^(#|\/(?!\/)|\.{1,2}\/)/.test(value)) {
    return value;
  }
  return null;
}

function inlineText(raw: string, options: MarkdownRenderOptions): string {
  const tokens: string[] = [];
  const stash = (html: string): string => {
    const index = tokens.length;
    tokens.push(html);
    return `\u0000${index}\u0000`;
  };
  let text = raw.replace(/\u0000/g, "");

  // Code spans are literal. Wiki links are resolved only against an explicit map.
  text = text.replace(/`([^`\n]+)`/g, (_match, code: string) => stash(`<code>${escapeHtml(code)}</code>`));
  text = text.replace(/!\[\[([^\]\n]+)\]\]/g, (_match, body: string) => {
    const [name, label] = body.split("|");
    const attachmentName = (name ?? "").trim();
    const attachment = options.attachments?.find((entry) => entry.name === attachmentName);
    const caption = escapeHtml((label ?? attachmentName).trim());
    if (!attachment) {
      return stash(`<span class="attachment-unresolved">附件未在当前文档中声明：${caption}</span>`);
    }
    return stash(
      `<button type="button" class="attachment-link" data-attachment-sha="${escapeHtml(attachment.sha256)}" data-attachment-name="${escapeHtml(attachment.name)}">附件：${caption}</button>`
    );
  });
  text = text.replace(/\[\[([^\]\n]+)\]\]/g, (_match, body: string) => {
    const [targetRaw, labelRaw] = body.split("|");
    const target = (targetRaw ?? "").trim();
    const label = escapeHtml((labelRaw ?? targetRaw ?? "").trim());
    const resolved = options.resolveWikiLink?.(target);
    if (!resolved) {
      return stash(`<span class="wiki-unresolved">${label}</span>`);
    }
    return stash(`<a href="#/doc/${encodeURIComponent(resolved.docId)}" class="wiki-link">${label}</a>`);
  });

  text = escapeHtml(text);

  // Images are never fetched from arbitrary origins. Raster attachments go through
  // the protected preview UI; standard Markdown images become a safe text link.
  text = text.replace(/!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, (_match, alt: string, href: string) => {
    const safe = safeHref(href.replace(/&amp;/g, "&"));
    if (!safe || !/^(https?:\/\/|\.{1,2}\/|\/(?!\/))/.test(safe)) {
      return `<span class="image-blocked">图片未内嵌：${alt || "未命名图片"}</span>`;
    }
    return `<a href="${escapeHtml(safe)}" rel="noreferrer noopener">${alt || "外部图片"}（外链）</a>`;
  });
  text = text.replace(/\[([^\]\n]+)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, (_match, label: string, href: string) => {
    const safe = safeHref(href.replace(/&amp;/g, "&"));
    if (!safe) {
      return `<span class="link-blocked">${label}<span class="sr-only">（不安全链接已移除）</span></span>`;
    }
    const attachment = options.attachments?.find((entry) => {
      try {
        const decoded = decodeURIComponent(safe);
        return decoded === entry.name || decoded.endsWith(`/${entry.name}`);
      } catch {
        return false;
      }
    });
    if (attachment && /^\.{0,2}\//.test(safe)) {
      return `<button type="button" class="attachment-link" data-attachment-sha="${escapeHtml(attachment.sha256)}" data-attachment-name="${escapeHtml(attachment.name)}">${label}</button>`;
    }
    if (/^https?:\/\//i.test(safe)) {
      return `<a href="${escapeHtml(safe)}" rel="noreferrer noopener">${label}</a>`;
    }
    return `<a href="${escapeHtml(safe)}">${label}</a>`;
  });

  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^_])_([^_\n]+)_/g, "$1<em>$2</em>");
  text = text.replace(/  \n/g, "<br />");
  text = text.replace(/\n/g, " ");

  return text.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => tokens[Number(index)] ?? "");
}

function splitTableRow(line: string): string[] {
  let source = line.trim();
  if (source.startsWith("|")) {
    source = source.slice(1);
  }
  if (source.endsWith("|")) {
    source = source.slice(0, -1);
  }
  return source.split("|").map((cell) => cell.trim());
}

function isTableDivider(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s+/g, "")));
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  return (
    /^(#{1,6})\s+/.test(line) ||
    /^\s*(```|~~~)/.test(line) ||
    /^>\s?/.test(line) ||
    /^\s*([-*_])(\s*\1){2,}\s*$/.test(line) ||
    /^\s*([-+*]|\d+[.)])\s+/.test(line) ||
    (line.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1] ?? ""))
  );
}

function renderList(lines: string[], start: number, options: MarkdownRenderOptions): { html: string; next: number } {
  const first = lines[start] ?? "";
  const ordered = /^\s*\d+[.)]\s+/.test(first);
  const items: string[] = [];
  let index = start;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const match = ordered ? /^\s*\d+[.)]\s+(.*)$/.exec(line) : /^\s*[-+*]\s+(.*)$/.exec(line);
    if (!match) {
      break;
    }
    let content = match[1] ?? "";
    let prefix = "";
    const task = /^\[([ xX])\]\s+(.*)$/.exec(content);
    if (task) {
      prefix = `<input type="checkbox" disabled${task[1]?.toLowerCase() === "x" ? " checked" : ""} aria-label="任务状态" /> `;
      content = task[2] ?? "";
    }
    // Indented continuation lines belong to the same list item.
    index += 1;
    while (index < lines.length && /^\s{2,}\S/.test(lines[index] ?? "") && !/^\s*([-+*]|\d+[.)])\s+/.test(lines[index] ?? "")) {
      content += ` ${(lines[index] ?? "").trim()}`;
      index += 1;
    }
    items.push(`<li>${prefix}${inlineText(content, options)}</li>`);
  }
  return {
    html: ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`,
    next: index
  };
}

/**
 * Dependency-free deterministic Markdown renderer for the human product UI.
 * It never emits raw input HTML, never allows javascript/data URLs and never
 * directly embeds untrusted attachments or remote images.
 */
export function renderMarkdown(raw: string, options: MarkdownRenderOptions = {}): MarkdownRenderResult {
  const normalized = normalizeMarkdown(raw ?? "").replace(/\u0000/g, "");
  let source = normalized;
  if (source.startsWith("---\n")) {
    const end = source.indexOf("\n---", 4);
    if (end >= 0) {
      const after = source.indexOf("\n", end + 4);
      source = after < 0 ? "" : source.slice(after + 1);
    }
  }
  const lines = source.split("\n");
  const html: string[] = [];
  const toc: MarkdownTocEntry[] = [];
  let index = 0;
  let headingIndex = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "") {
      index += 1;
      continue;
    }
    const fence = /^\s*(```|~~~)\s*([A-Za-z0-9_+.#-]{0,40})\s*$/.exec(line);
    if (fence) {
      const marker = fence[1] as string;
      const language = fence[2] ?? "";
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? "").trim().startsWith(marker)) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      if (index < lines.length) {
        index += 1;
      }
      const languageClass = language ? ` class="language-${escapeHtml(language)}"` : "";
      html.push(`<pre class="code-block"><code${languageClass}>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const level = (heading[1] ?? "#").length;
      const text = (heading[2] ?? "").replace(/[*_`~]/g, "").trim();
      headingIndex += 1;
      const id = `h-${headingIndex}`;
      toc.push({ level, text, id });
      html.push(`<h${level} id="${id}">${inlineText(heading[2] ?? "", options)}</h${level}>`);
      index += 1;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      html.push("<hr />");
      index += 1;
      continue;
    }
    if (line.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1] ?? "")) {
      const headers = splitTableRow(line);
      const divider = splitTableRow(lines[index + 1] ?? "");
      const alignments = divider.map((cell) => {
        const trimmed = cell.replace(/\s+/g, "");
        if (trimmed.startsWith(":") && trimmed.endsWith(":")) return "center";
        if (trimmed.endsWith(":")) return "right";
        return "left";
      });
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? "").includes("|") && (lines[index] ?? "").trim() !== "") {
        rows.push(splitTableRow(lines[index] ?? ""));
        index += 1;
      }
      const head = headers
        .map((cell, cellIndex) => `<th scope="col" class="align-${alignments[cellIndex] ?? "left"}">${inlineText(cell, options)}</th>`)
        .join("");
      const body = rows
        .map(
          (row) =>
            `<tr>${headers
              .map((_header, cellIndex) => `<td class="align-${alignments[cellIndex] ?? "left"}">${inlineText(row[cellIndex] ?? "", options)}</td>`)
              .join("")}</tr>`
        )
        .join("");
      html.push(`<div class="table-scroll" role="region" aria-label="Markdown 表格" tabindex="0"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`);
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quoted: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index] ?? "")) {
        quoted.push((lines[index] ?? "").replace(/^>\s?/, ""));
        index += 1;
      }
      html.push(`<blockquote>${quoted.map((entry) => `<p>${inlineText(entry, options)}</p>`).join("")}</blockquote>`);
      continue;
    }
    if (/^\s*([-+*]|\d+[.)])\s+/.test(line)) {
      const list = renderList(lines, index, options);
      html.push(list.html);
      index = list.next;
      continue;
    }
    const paragraph: string[] = [line];
    index += 1;
    while (index < lines.length && (lines[index] ?? "").trim() !== "" && !isBlockStart(lines, index)) {
      paragraph.push(lines[index] ?? "");
      index += 1;
    }
    html.push(`<p>${inlineText(paragraph.join("\n"), options)}</p>`);
  }
  return { html: html.join("\n"), toc };
}
