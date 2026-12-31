const FALLBACK_PALETTE = {
  note: "#4f756b",
  manual: "#a26a2c",
  reference: "#3f6b92",
  meeting: "#7d5a8a",
  fact: "#8b2d4b",
  relation: "#205f56",
  source: "#8a7757",
  edge: "#b8ad9c",
  edgeStrong: "#7a5d45",
  edgeEvidence: "#9aa58f",
  label: "#242c28",
  labelSoft: "#5f6a64",
  muted: "#9aa39d",
  surface: "#fbf8f1",
  surfaceStrong: "#fffdf8",
  backdrop: "#fbf8f1e6",
  selection: "#8b2d4b"
};

export function getPalette() {
  const style = getComputedStyle(document.documentElement);
  const palette = { ...FALLBACK_PALETTE };
  for (const key of Object.keys(palette)) {
    const value = style.getPropertyValue(`--graph-${key}`).trim();
    if (value) palette[key] = value;
  }
  return palette;
}

export function nodeColorKey(node) {
  if (node.kind === "document") return node.docType || "note";
  return node.kind;
}

export function nodeColor(node, palette) {
  return palette[nodeColorKey(node)] || palette.note;
}

export function edgeColor(edge, palette) {
  if (edge.kind === "evidence") return palette.edgeEvidence;
  if (edge.kind === "relation") return palette.relation;
  return palette.edge;
}

export const NODE_LABELS = {
  note: "笔记",
  manual: "手册",
  reference: "参考",
  meeting: "会议",
  fact: "事实",
  relation: "关系",
  source: "来源"
};

export const EDGE_LABELS = {
  wiki: "Wiki 链接",
  markdown: "Markdown 链接",
  relative: "相对链接",
  relation: "显式关系",
  evidence: "来源证据"
};
