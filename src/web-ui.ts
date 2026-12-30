export function renderDemoPage(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CallerWiki Wiki P0 演示</title>
  <style>
    :root { color-scheme: light; --bg:#f5f3ee; --card:#fffdf8; --ink:#1f2a2e; --muted:#5d6b70; --line:#d9d4c8; --accent:#1f6f78; --danger:#a4342a; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.6 "Segoe UI", "Microsoft YaHei", sans-serif; }
    main { max-width: 1120px; margin: 0 auto; padding: 24px 18px 64px; }
    h1 { font-size: 24px; margin: 0 0 4px; }
    h2 { font-size: 18px; margin: 0 0 10px; }
    .sub { color: var(--muted); margin: 0 0 18px; }
    .bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; margin-bottom: 16px; }
    .card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 16px; margin: 14px 0; }
    label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted); }
    input, select, textarea, button { font: inherit; }
    input, select, textarea { border: 1px solid var(--line); border-radius: 6px; padding: 7px 9px; background: #fff; color: var(--ink); }
    textarea { width: 100%; min-height: 260px; font-family: ui-monospace, Consolas, monospace; font-size: 13px; line-height: 1.5; resize: vertical; }
    button { border: 1px solid var(--accent); background: var(--accent); color: #fff; border-radius: 6px; padding: 7px 12px; cursor: pointer; }
    button.secondary { background: #fff; color: var(--accent); }
    button.danger { background: var(--danger); border-color: var(--danger); }
    button:disabled { opacity: .5; cursor: not-allowed; }
    .row { display: grid; grid-template-columns: minmax(220px, 320px) 1fr; gap: 16px; }
    @media (max-width: 800px) { .row { grid-template-columns: 1fr; } }
    .list { display: flex; flex-direction: column; gap: 6px; max-height: 440px; overflow: auto; }
    .list button { text-align: left; background: #fff; color: var(--ink); border-color: var(--line); }
    .list button.active { outline: 2px solid var(--accent); }
    .meta { color: var(--muted); font-size: 13px; margin: 6px 0; word-break: break-all; }
    pre { background: #f0eee7; border: 1px solid var(--line); border-radius: 6px; padding: 10px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-size: 12px; }
    .result { border-top: 1px dashed var(--line); padding: 10px 0; }
    .result:first-child { border-top: 0; }
    .badge { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: 12px; background: #e5eef0; color: var(--accent); margin-right: 6px; }
    .badge.warn { background: #f6e6cf; color: #7b4b00; }
    .badge.danger { background: #f6dedb; color: var(--danger); }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; word-break: break-all; }
  </style>
</head>
<body>
<main>
  <h1>CallerWiki Wiki P0 演示</h1>
  <p class="sub">人写 Markdown 源 → 稳定 ID/revision 快照 → 确定性 mock 编译候选 → reviewer 审核 → 原子发布/撤回 → 只读检索。此页仅为本地演示，身份由虚构标签模拟，不是生产认证。</p>
  <div class="bar">
    <label>演示身份（非真实账号/令牌）
      <select id="principal">
        <option value="alpha-reader">alpha-reader（team:alpha）</option>
        <option value="beta-reader">beta-reader（team:beta）</option>
        <option value="gamma-reader">gamma-reader（team:gamma）</option>
        <option value="admin-reviewer">admin-reviewer（reviewer + 全部范围）</option>
      </select>
    </label>
    <button id="refresh-docs" class="secondary">刷新文档列表</button>
    <span id="status" class="meta"></span>
  </div>

  <section class="card">
    <h2>1. 人读文档与网页编辑（带 revision 冲突保护）</h2>
    <div class="row">
      <div>
        <div class="list" id="doc-list"></div>
      </div>
      <div>
        <div class="meta" id="doc-meta">请选择左侧文档</div>
        <textarea id="doc-content" spellcheck="false" placeholder="选择文档后可阅读与编辑合法 Markdown 源"></textarea>
        <div class="bar" style="margin-top:10px">
          <button id="save-doc">按当前 revision 保存</button>
          <button id="reload-doc" class="secondary">重新载入服务器当前版本</button>
        </div>
        <pre id="save-result" hidden></pre>
      </div>
    </div>
  </section>

  <section class="card">
    <h2>2. 只读知识查询（不调用模型）</h2>
    <div class="bar">
      <label>查询词<input id="query" value="晨星网关默认端口" /></label>
      <label>适用范围 product<input id="filter-product" value="" placeholder="aurora" /></label>
      <label>适用范围 region<input id="filter-region" value="" placeholder="north" /></label>
      <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" id="include-stale" style="width:auto" /> 包含 stale/source-missing</label>
      <button id="run-search">查询</button>
    </div>
    <div id="search-results"></div>
    <pre id="detail-result" hidden></pre>
  </section>

  <section class="card">
    <h2>3. 候选审核与撤回（需 reviewer）</h2>
    <div class="bar">
      <button id="run-compile">重新对账并生成候选</button>
      <label>候选状态
        <select id="candidate-status">
          <option value="pending">pending</option>
          <option value="approved">approved</option>
          <option value="rejected">rejected</option>
          <option value="superseded">superseded</option>
        </select>
      </label>
      <button id="load-candidates" class="secondary">读取候选</button>
    </div>
    <div id="candidate-list" class="list"></div>
    <pre id="review-result" hidden></pre>
  </section>

  <section class="card">
    <h2>4. 已撤回项（墓碑）检查</h2>
    <div class="bar">
      <label>知识项 ID<input id="item-id" placeholder="item-..." /></label>
      <button id="load-item" class="secondary">get_item</button>
      <button id="load-related" class="secondary">get_related</button>
      <button id="withdraw-item" class="danger">撤回（需 reviewer + 原因）</button>
    </div>
    <div class="bar"><label style="flex:1">撤回原因<input id="withdraw-reason" value="演示：人工复核后撤回" /></label></div>
    <pre id="item-result" hidden></pre>
  </section>
</main>
<script type="module">
const state = { principal: "alpha-reader", currentDoc: null, docs: [] };
const $ = (id) => document.getElementById(id);
const statusEl = $("status");
function headers(extra) {
  return Object.assign({ "x-demo-principal": state.principal, "content-type": "application/json" }, extra || {});
}
async function api(path, options) {
  const response = await fetch(path, Object.assign({ headers: headers() }, options || {}));
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { error: { code: "NON_JSON", message: text } }; }
  if (!response.ok) {
    const error = new Error((body.error && body.error.message) || ("HTTP " + response.status));
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}
function show(el, value) {
  el.hidden = false;
  el.textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
}
function clear(el) { el.hidden = true; el.textContent = ""; }
function principalChanged() {
  state.principal = $("principal").value;
  state.currentDoc = null;
  $("doc-content").value = "";
  $("doc-meta").textContent = "请选择左侧文档";
  clear($("save-result"));
  clear($("detail-result"));
  clear($("review-result"));
  clear($("item-result"));
  $("candidate-list").replaceChildren();
  $("search-results").replaceChildren();
  refreshDocs();
}
async function refreshDocs() {
  try {
    const docs = await api("/api/docs");
    state.docs = docs;
    const list = $("doc-list");
    list.replaceChildren();
    for (const doc of docs) {
      const button = document.createElement("button");
      button.textContent = doc.title + "  ·  rev " + doc.revision;
      button.addEventListener("click", () => loadDoc(doc.docId));
      button.dataset.docId = doc.docId;
      list.appendChild(button);
    }
    statusEl.textContent = "当前身份 " + state.principal + "，可读文档 " + docs.length + " 篇";
  } catch (error) {
    statusEl.textContent = String(error.message);
  }
}
async function loadDoc(docId) {
  try {
    const doc = await api("/api/docs/" + encodeURIComponent(docId));
    state.currentDoc = doc;
    $("doc-content").value = doc.content;
    $("doc-meta").textContent = doc.docId + " · path " + doc.path + " · revision " + doc.revision + " · scope [" + doc.access.join(", ") + "] · hash " + doc.contentHash.slice(0, 12);
    clear($("save-result"));
    for (const button of $("doc-list").querySelectorAll("button")) {
      button.classList.toggle("active", button.dataset.docId === docId);
    }
  } catch (error) { show($("save-result"), error.body || { message: error.message }); }
}
async function saveDoc() {
  if (!state.currentDoc) { show($("save-result"), { error: "请先选择文档" }); return; }
  try {
    const saved = await api("/api/docs/" + encodeURIComponent(state.currentDoc.docId), {
      method: "PUT",
      body: JSON.stringify({ baseRevision: state.currentDoc.revision, content: $("doc-content").value })
    });
    state.currentDoc = saved;
    $("doc-meta").textContent = saved.docId + " · path " + saved.path + " · revision " + saved.revision + " · scope [" + saved.access.join(", ") + "] · hash " + saved.contentHash.slice(0, 12);
    show($("save-result"), { ok: true, docId: saved.docId, revision: saved.revision, note: "已写入新快照；旧发布知识需重新编译并人工审核后才会更新" });
    refreshDocs();
  } catch (error) {
    show($("save-result"), error.body || { message: error.message });
  }
}
async function reloadDoc() {
  if (state.currentDoc) await loadDoc(state.currentDoc.docId);
}
function renderSearchResults(response) {
  const container = $("search-results");
  container.replaceChildren();
  const info = document.createElement("div");
  info.className = "meta";
  info.textContent = "命中 " + response.total + " 项；因 stale/source-missing 排除 " + response.excludedStaleCount + " 项。";
  container.appendChild(info);
  for (const item of response.results) {
    const row = document.createElement("div");
    row.className = "result";
    const title = document.createElement("div");
    const badge = document.createElement("span");
    badge.className = "badge" + (item.freshness !== "fresh" ? " warn" : "");
    badge.textContent = item.freshness;
    title.appendChild(badge);
    title.appendChild(document.createTextNode(item.kind + " · " + item.title + " · v" + item.currentVersion));
    row.appendChild(title);
    const statement = document.createElement("div");
    statement.textContent = item.statement;
    row.appendChild(statement);
    const meta = document.createElement("div");
    meta.className = "meta mono";
    meta.textContent = item.itemId + " · key=" + item.key + " · appliesTo=" + JSON.stringify(item.appliesTo);
    row.appendChild(meta);
    for (const evidence of item.evidence) {
      const ev = document.createElement("div");
      ev.className = "meta mono";
      ev.textContent = evidence.sourceState + " · " + evidence.locator + " · " + evidence.excerpt;
      row.appendChild(ev);
    }
    const buttons = document.createElement("div");
    buttons.className = "bar";
    const getButton = document.createElement("button");
    getButton.className = "secondary";
    getButton.textContent = "get_item";
    getButton.addEventListener("click", () => loadItem(item.itemId));
    const relatedButton = document.createElement("button");
    relatedButton.className = "secondary";
    relatedButton.textContent = "get_related";
    relatedButton.addEventListener("click", () => loadRelated(item.itemId));
    buttons.appendChild(getButton);
    buttons.appendChild(relatedButton);
    row.appendChild(buttons);
    container.appendChild(row);
  }
}
async function runSearch() {
  const params = new URLSearchParams();
  params.set("q", $("query").value);
  if ($("filter-product").value.trim()) params.set("filter.product", $("filter-product").value.trim());
  if ($("filter-region").value.trim()) params.set("filter.region", $("filter-region").value.trim());
  if ($("include-stale").checked) params.set("includeStale", "true");
  try {
    const response = await api("/api/search?" + params.toString());
    renderSearchResults(response);
  } catch (error) { show($("detail-result"), error.body || { message: error.message }); }
}
async function loadItem(itemId) {
  try { show($("detail-result"), await api("/api/items/" + encodeURIComponent(itemId))); }
  catch (error) { show($("detail-result"), error.body || { message: error.message }); }
}
async function loadRelated(itemId) {
  try { show($("detail-result"), await api("/api/items/" + encodeURIComponent(itemId) + "/related")); }
  catch (error) { show($("detail-result"), error.body || { message: error.message }); }
}
async function runCompile() {
  try { show($("review-result"), await api("/api/compile", { method: "POST", body: "{}" })); loadCandidates(); }
  catch (error) { show($("review-result"), error.body || { message: error.message }); }
}
async function loadCandidates() {
  try {
    const status = $("candidate-status").value;
    const candidates = await api("/api/candidates?status=" + encodeURIComponent(status));
    const list = $("candidate-list");
    list.replaceChildren();
    if (candidates.length === 0) {
      const empty = document.createElement("div");
      empty.className = "meta";
      empty.textContent = "当前没有 " + status + " 候选";
      list.appendChild(empty);
      return;
    }
    for (const candidate of candidates) {
      const block = document.createElement("div");
      block.className = "result";
      const heading = document.createElement("div");
      const badge = document.createElement("span");
      badge.className = "badge" + (candidate.quarantined ? " danger" : "");
      badge.textContent = candidate.quarantined ? "quarantined" : candidate.operation;
      heading.appendChild(badge);
      heading.appendChild(document.createTextNode(candidate.kind + " · " + candidate.title + " · " + candidate.id));
      block.appendChild(heading);
      const stmt = document.createElement("div");
      stmt.textContent = candidate.statement;
      block.appendChild(stmt);
      const meta = document.createElement("div");
      meta.className = "meta mono";
      meta.textContent = "item=" + candidate.itemId + " · key=" + candidate.itemKey + " · v" + candidate.proposedVersion + " · checks=" + JSON.stringify(candidate.checks) + (candidate.quarantineReasons.length ? " · reasons=" + candidate.quarantineReasons.join(",") : "");
      block.appendChild(meta);
      if (candidate.status === "pending") {
        const actions = document.createElement("div");
        actions.className = "bar";
        const approve = document.createElement("button");
        approve.textContent = "审核通过并发布/撤回";
        approve.addEventListener("click", async () => {
          try {
            const result = await api("/api/candidates/" + encodeURIComponent(candidate.id) + "/approve", { method: "POST", body: JSON.stringify({ reason: "网页演示审核通过" }) });
            show($("review-result"), result);
            loadCandidates();
          } catch (error) { show($("review-result"), error.body || { message: error.message }); }
        });
        const reject = document.createElement("button");
        reject.className = "secondary";
        reject.textContent = "拒绝";
        reject.addEventListener("click", async () => {
          try {
            const result = await api("/api/candidates/" + encodeURIComponent(candidate.id) + "/reject", { method: "POST", body: JSON.stringify({ reason: "网页演示拒绝" }) });
            show($("review-result"), result);
            loadCandidates();
          } catch (error) { show($("review-result"), error.body || { message: error.message }); }
        });
        actions.appendChild(approve);
        actions.appendChild(reject);
        block.appendChild(actions);
      }
      list.appendChild(block);
    }
  } catch (error) { show($("review-result"), error.body || { message: error.message }); }
}
async function loadItemById() {
  const id = $("item-id").value.trim();
  if (!id) { show($("item-result"), { error: "请输入知识项 ID" }); return; }
  try { show($("item-result"), await api("/api/items/" + encodeURIComponent(id))); }
  catch (error) { show($("item-result"), error.body || { message: error.message }); }
}
async function loadRelatedById() {
  const id = $("item-id").value.trim();
  if (!id) { show($("item-result"), { error: "请输入知识项 ID" }); return; }
  try { show($("item-result"), await api("/api/items/" + encodeURIComponent(id) + "/related")); }
  catch (error) { show($("item-result"), error.body || { message: error.message }); }
}
async function withdrawById() {
  const id = $("item-id").value.trim();
  if (!id) { show($("item-result"), { error: "请输入知识项 ID" }); return; }
  try {
    show($("item-result"), await api("/api/items/" + encodeURIComponent(id) + "/withdraw", {
      method: "POST", body: JSON.stringify({ reason: $("withdraw-reason").value })
    }));
    runSearch();
  } catch (error) { show($("item-result"), error.body || { message: error.message }); }
}
$("principal").addEventListener("change", principalChanged);
$("refresh-docs").addEventListener("click", refreshDocs);
$("save-doc").addEventListener("click", saveDoc);
$("reload-doc").addEventListener("click", reloadDoc);
$("run-search").addEventListener("click", runSearch);
$("run-compile").addEventListener("click", runCompile);
$("load-candidates").addEventListener("click", loadCandidates);
$("load-item").addEventListener("click", loadItemById);
$("load-related").addEventListener("click", loadRelatedById);
$("withdraw-item").addEventListener("click", withdrawById);
refreshDocs();
</script>
</body>
</html>`;
}
