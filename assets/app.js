(() => {
  "use strict";

  const app = document.getElementById("app");
  const modal = document.getElementById("modal-dialog");
  const toastRegion = document.getElementById("toasts");
  const AUTH_CAPABILITIES = new Set([
    "knowledge:read",
    "docs:read",
    "docs:write",
    "files:read",
    "review:write",
    "sources:read",
    "sources:write",
    "proposals:write",
    "proposals:review",
    "owner:manage"
  ]);

  const state = {
    mode: "production",
    demoPrincipal: "admin-reviewer",
    session: null,
    docs: [],
    docMap: new Map(),
    currentDoc: null,
    currentDocForContext: null,
    oldRevision: null,
    route: null,
    routeToken: 0,
    graphHandle: null,
    graphToken: 0,
    favoriteIds: [],
    recentIds: [],
    folderTree: null,
    explorerExpanded: new Set(),
    explorerExpandedLoaded: false,
    explorerSearch: "",
    explorerSort: "name-asc",
    folderRecoveryBusy: false,
    candidateStatus: "pending",
    compilerDryRun: null
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  const ICONS = {
    folder: '<path d="M2.5 5.5h5l1.6 2.1h8.4v7.4a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z"/>',
    file: '<path d="M5 2.5h6l4 4v11H5z"/><path d="M11 2.5v4h4"/><path d="M7.5 11h5M7.5 14h4"/>',
    chevron: '<path d="m7.5 4.5 5 5.5-5 5.5"/>',
    plus: '<path d="M10 4v12M4 10h12"/>',
    more: '<circle cx="5" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.2" fill="currentColor" stroke="none"/>',
    search: '<circle cx="8.5" cy="8.5" r="5.2"/><path d="m12.5 12.5 4 4"/>',
    folderPlus: '<path d="M2.5 5.5h5l1.6 2.1h8.4v7.4a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M10 9.5v5M7.5 12h5"/>',
    edit: '<path d="m4 13.5-.7 3.2 3.2-.7L15.8 6.7l-2.5-2.5z"/><path d="m11.8 5.7 2.5 2.5"/>',
    trash: '<path d="M4 6h12M7 6V3.8h6V6M5.5 6l.8 11h7.4l.8-11M8.2 9v5M11.8 9v5"/>',
    arrow: '<path d="M4 10h12M12 6l4 4-4 4"/>',
    warning: '<path d="M10 3.5 18 17H2z"/><path d="M10 8v4.5M10 14.6v.2"/>'
  };
  const icon = (name, className = "explorer-icon") =>
    `<svg class="${className}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] ?? ""}</svg>`;
  const safeDecode = (value) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  };
  const formatDate = (iso) => {
    if (!iso) return "—";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso);
    return new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(date);
  };

  function storeGet(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "null");
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }

  function storeSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage may be disabled; the product remains usable without favorites/recent history.
    }
  }

  function toast(message, kind = "") {
    const item = document.createElement("div");
    item.className = `toast ${kind}`.trim();
    item.textContent = message;
    toastRegion.appendChild(item);
    window.setTimeout(() => item.remove(), kind === "error" ? 7000 : 4200);
  }

  function navigator(hash) {
    const target = `#/${hash.replace(/^#\/?/, "")}`;
    if (location.hash === target) {
      void route();
    } else {
      location.hash = target;
    }
  }

  function disposeGraph() {
    state.graphToken += 1;
    const handle = state.graphHandle;
    state.graphHandle = null;
    if (handle) {
      try {
        handle.dispose();
      } catch {
        // Route cleanup must continue even if a renderer is already gone.
      }
    }
    document.body.classList.remove("graph-mode");
  }

  async function api(path, options = {}) {
    const method = (options.method ?? "GET").toUpperCase();
    const headers = new Headers(options.headers ?? {});
    headers.set("Accept", "application/json");
    if (state.mode === "demo") {
      headers.set("x-demo-principal", state.demoPrincipal);
    }
    if (method !== "GET" && state.session?.csrfToken) {
      headers.set("x-csrf-token", state.session.csrfToken);
    }
    let body = options.body;
    if (body !== undefined && typeof body !== "string") {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(body);
    }
    const response = await fetch(path, {
      method,
      headers,
      body,
      credentials: "same-origin"
    });
    const text = await response.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const error = new Error(payload?.error?.message ?? `请求失败（HTTP ${response.status}）`);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }
    return payload;
  }

  function hasCapability(capability) {
    return Boolean(state.session?.capabilities?.includes(capability));
  }

  function parseRoute() {
    let raw = location.hash.replace(/^#\/?/, "");
    if (!raw) raw = "library";
    const separator = raw.indexOf("?");
    const pathPart = separator >= 0 ? raw.slice(0, separator) : raw;
    const query = new URLSearchParams(separator >= 0 ? raw.slice(separator + 1) : "");
    let segments;
    try {
      segments = pathPart.split("/").filter(Boolean).map(safeDecode);
    } catch {
      segments = ["library"];
    }
    return { segments, query };
  }

  function setTheme(themeName) {
    const normalized = themeName === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = normalized;
    storeSet("callerwiki.theme", normalized);
    const toggle = document.getElementById("theme-toggle");
    if (toggle) {
      toggle.textContent = normalized === "dark" ? "☀" : "◐";
      toggle.setAttribute("aria-label", normalized === "dark" ? "切换到浅色主题" : "切换到暗色主题");
      toggle.title = toggle.getAttribute("aria-label");
    }
  }

  function closeDrawers() {
    document.body.classList.remove("nav-open", "context-open");
  }

  function hideContext() {
    document.body.classList.remove("has-context", "context-open");
    document.getElementById("context-panel")?.classList.remove("available");
    const toggle = document.getElementById("context-toggle");
    if (toggle) toggle.hidden = true;
  }

  function openModal(title, bodyHtml, options = {}) {
    modal.classList.toggle("wide", options.wide === true);
    modal.innerHTML = `
      <div class="modal-head">
        <h2 id="modal-title">${escapeHtml(title)}</h2>
        <button type="button" class="icon-button" data-close-modal aria-label="关闭">×</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
    `;
    if (!modal.open) modal.showModal();
    return modal;
  }

  function closeModal() {
    if (modal.open) modal.close();
  }

  function showJsonDialog(title, payload) {
    openModal(title, `<pre class="json-view">${escapeHtml(JSON.stringify(payload, null, 2))}</pre>`, { wide: true });
  }

  function askConfirm(title, message, confirmLabel = "确认", danger = false) {
    return new Promise((resolve) => {
      let settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        modal.removeEventListener("close", onClose);
        modal.removeEventListener("cancel", onCancel);
        if (modal.open) modal.close();
        resolve(value);
      }
      function onCancel(event) {
        event.preventDefault();
        finish(false);
      }
      function onClose() {
        // close events are queued; a stale event must not settle a dialog
        // that is still open. A real close flips modal.open first.
        if (!modal.open) finish(false);
      }
      openModal(
        title,
        `<p>${escapeHtml(message)}</p>
         <div class="modal-actions">
           <button type="button" class="button secondary" id="confirm-cancel">取消</button>
           <button type="button" class="button ${danger ? "danger" : ""}" id="confirm-ok">${escapeHtml(confirmLabel)}</button>
         </div>`
      );
      $("#confirm-ok", modal).addEventListener("click", () => finish(true));
      $("#confirm-cancel", modal).addEventListener("click", () => finish(false));
      modal.addEventListener("cancel", onCancel);
      modal.addEventListener("close", onClose);
    });
  }

  function showLogin(message = "") {
    document.title = "登录 · CallerWiki Wiki";
    app.innerHTML = `
      <main class="login-shell">
        <section class="login-intro">
          <div>
            <div class="login-caption"><span class="login-mark">私</span> CallerWiki · 私人知识站</div>
            <h1>把读过的，<br />留成自己的。</h1>
          </div>
        </section>
        <section class="login-panel">
          <h2>登录</h2>
          <form id="login-form" novalidate>
            <label class="field"><span>用户名</span><input id="login-username" type="text" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required /></label>
            <label class="field"><span>密码</span><input id="login-password" type="password" name="password" autocomplete="current-password" required /></label>
            <div id="login-error" class="notice danger" role="alert" ${message ? "" : "hidden"}>${escapeHtml(message)}</div>
            <button class="button full-width" type="submit" id="login-submit">登录</button>
          </form>
        </section>
      </main>`;
    const form = $("#login-form");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = $("#login-submit");
      const errorBox = $("#login-error");
      submit.disabled = true;
      errorBox.hidden = true;
      try {
        const data = await api("/api/auth/login", {
          method: "POST",
          body: { username: $("#login-username").value, password: $("#login-password").value }
        });
        if (data.mfaRequired) {
          showMfaChallenge();
          return;
        }
        await enterApp(data);
      } catch (error) {
        errorBox.hidden = false;
        errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
  }

  function mfaFactorBody(value) {
    const raw = String(value ?? "").trim();
    return /^\d{6}$/.test(raw) ? { code: raw } : { recoveryCode: raw };
  }

  function showMfaChallenge() {
    document.title = "双因素验证 · CallerWiki Wiki";
    app.innerHTML = `
      <main class="login-shell">
        <section class="login-intro">
          <div>
            <div class="login-caption"><span class="login-mark">私</span> CallerWiki · 私人知识站</div>
            <h1>还差一步，<br />确认是你。</h1>
          </div>
        </section>
        <section class="login-panel">
          <h2>双因素验证</h2>
          <form id="mfa-login-form" novalidate>
            <label class="field"><span>验证码或恢复码</span><input id="mfa-login-factor" type="text" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="6 位验证码 / 恢复码" required /></label>
            <div id="mfa-login-error" class="notice danger" role="alert" hidden></div>
            <button class="button full-width" type="submit" id="mfa-login-submit">验证并登录</button>
          </form>
          <button class="button secondary full-width mt-6" type="button" id="mfa-login-back">返回密码登录</button>
          <details class="help-details">
            <summary>无法使用验证器？</summary>
            <p>使用 1 个未使用的恢复码；每个恢复码仅限一次。</p>
          </details>
        </section>
      </main>`;
    $("#mfa-login-back").addEventListener("click", () => showLogin());
    $("#mfa-login-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = $("#mfa-login-submit");
      const errorBox = $("#mfa-login-error");
      submit.disabled = true;
      errorBox.hidden = true;
      try {
        const data = await api("/api/auth/mfa/verify", {
          method: "POST",
          body: mfaFactorBody($("#mfa-login-factor").value)
        });
        await enterApp(data);
      } catch (error) {
        errorBox.hidden = false;
        errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
  }

  function relativeDocPath(mirrorPath) {
    return String(mirrorPath ?? "").replace(/^vault\//, "");
  }

  function folderOfPath(filePath) {
    const separator = String(filePath).lastIndexOf("/");
    return separator < 0 ? "" : String(filePath).slice(0, separator);
  }

  function baseName(filePath) {
    return String(filePath).split("/").pop() ?? String(filePath);
  }

  function explorerDocFromSummary(doc) {
    return {
      docId: doc.docId,
      title: doc.title,
      path: relativeDocPath(doc.path),
      revision: doc.revision,
      type: doc.type,
      access: [...(doc.access ?? [])],
      updatedAt: doc.createdAt ?? null
    };
  }

  function buildFallbackExplorer() {
    const nodes = new Map();
    const rootDocuments = [];
    const ensure = (folderPath) => {
      if (!folderPath) return null;
      const parts = folderPath.split("/");
      for (let index = 1; index <= parts.length; index += 1) {
        const current = parts.slice(0, index).join("/");
        if (!nodes.has(current)) {
          nodes.set(current, {
            path: current,
            name: parts[index - 1],
            access: null,
            owner: false,
            canManage: false,
            canCreateDocument: false,
            updatedAt: null,
            documents: [],
            children: []
          });
        }
      }
      return nodes.get(folderPath);
    };
    for (const doc of state.docs) {
      const explorerDoc = explorerDocFromSummary(doc);
      const node = ensure(folderOfPath(explorerDoc.path));
      if (node) node.documents.push(explorerDoc);
      else rootDocuments.push(explorerDoc);
    }
    const roots = [];
    for (const node of [...nodes.values()].sort((left, right) => left.path.localeCompare(right.path, "zh-CN"))) {
      const parent = folderOfPath(node.path);
      if (parent && nodes.has(parent)) nodes.get(parent).children.push(node);
      else roots.push(node);
    }
    return { folders: roots, rootDocuments, pendingOperations: [] };
  }

  function persistExplorerExpanded() {
    storeSet("callerwiki.explorer.expanded", [...state.explorerExpanded]);
  }

  function initializeExplorerExpansion(explorer) {
    if (state.explorerExpandedLoaded) return;
    const initial = new Set();
    const visit = (nodes, depth) => {
      for (const node of nodes) {
        if (depth <= 2) initial.add(node.path);
        visit(node.children, depth + 1);
      }
    };
    visit(explorer.folders, 1);
    state.explorerExpanded = initial;
    state.explorerExpandedLoaded = true;
    persistExplorerExpanded();
  }

  function expandExplorerForPath(filePath) {
    const parts = relativeDocPath(filePath).split("/");
    parts.pop();
    let changed = false;
    for (let index = 1; index <= parts.length; index += 1) {
      const folderPath = parts.slice(0, index).join("/");
      if (!state.explorerExpanded.has(folderPath)) {
        state.explorerExpanded.add(folderPath);
        changed = true;
      }
    }
    if (changed) persistExplorerExpanded();
    return changed;
  }

  function toggleExplorerFolder(folderPath) {
    if (state.explorerExpanded.has(folderPath)) state.explorerExpanded.delete(folderPath);
    else state.explorerExpanded.add(folderPath);
    persistExplorerExpanded();
    renderSidebar({ focusFolderPath: folderPath });
  }

  function findFolderNode(folderPath, explorer = state.folderTree) {
    const visit = (nodes) => {
      for (const node of nodes) {
        if (node.path === folderPath) return node;
        const found = visit(node.children);
        if (found) return found;
      }
      return null;
    };
    return visit(explorer?.folders ?? []);
  }

  function collectFolderNodes(explorer = state.folderTree) {
    const result = [];
    const visit = (nodes, depth) => {
      for (const node of nodes) {
        result.push({ node, depth });
        visit(node.children, depth + 1);
      }
    };
    visit(explorer?.folders ?? [], 0);
    return result;
  }

  function folderIsWithin(candidate, parent) {
    if (!parent) return false;
    const left = candidate.toLowerCase();
    const right = parent.toLowerCase();
    return left === right || left.startsWith(`${right}/`);
  }

  function explorerSortCompare(left, right, nameKey, sort) {
    const nameCompare = String(left[nameKey]).localeCompare(String(right[nameKey]), "zh-CN");
    if (sort === "name-desc") return -nameCompare;
    if (sort === "updated") {
      const leftDate = left.updatedAt ?? "";
      const rightDate = right.updatedAt ?? "";
      if (leftDate !== rightDate) return rightDate.localeCompare(leftDate);
    }
    return nameCompare;
  }

  function sortExplorerDocuments(documents, sort) {
    return [...documents].sort((left, right) => explorerSortCompare(left, right, "title", sort));
  }

  function sortExplorerFolders(nodes, sort) {
    return [...nodes]
      .sort((left, right) => explorerSortCompare(left, right, "name", sort))
      .map((node) => ({
        ...node,
        documents: sortExplorerDocuments(node.documents, sort),
        children: sortExplorerFolders(node.children, sort)
      }));
  }

  function filterExplorerFolder(node, query) {
    if (!query) return node;
    const folderMatches = node.name.toLowerCase().includes(query) || node.path.toLowerCase().includes(query);
    if (folderMatches) return node;
    const documents = node.documents.filter((doc) =>
      doc.title.toLowerCase().includes(query) || doc.path.toLowerCase().includes(query)
    );
    const children = node.children.map((child) => filterExplorerFolder(child, query)).filter(Boolean);
    if (documents.length === 0 && children.length === 0) return null;
    return { ...node, documents, children };
  }

  function renderExplorerDocument(doc, canWrite) {
    const active = doc.docId === state.currentDoc?.docId;
    return `<li class="explorer-item">
      <div class="explorer-row explorer-doc-row ${active ? "active" : ""}">
        <button type="button" class="explorer-doc ${active ? "active" : ""}" data-doc-id="${escapeHtml(doc.docId)}" title="${escapeHtml(doc.path)}"${active ? ' aria-current="page"' : ""}>
          ${icon("file")}<span class="explorer-label">${escapeHtml(doc.title)}</span>
        </button>
        ${canWrite ? `<span class="explorer-row-actions"><button type="button" class="explorer-icon-button" data-explorer-action="doc-menu" data-doc-id="${escapeHtml(doc.docId)}" aria-label="文档操作：${escapeHtml(doc.title)}" title="文档操作">${icon("more")}</button></span>` : ""}
      </div>
    </li>`;
  }

  function renderExplorerFolder(node, queryActive) {
    const open = queryActive || state.explorerExpanded.has(node.path);
    const canWrite = hasCapability("docs:write");
    const canAddDocument = canWrite && node.canCreateDocument;
    const canOpenMenu = canWrite && (node.canManage || node.owner);
    const childrenMarkup = node.children.map((child) => renderExplorerFolder(child, queryActive)).join("");
    const documentsMarkup = node.documents.map((doc) => renderExplorerDocument(doc, canWrite)).join("");
    return `<li class="explorer-item explorer-folder" data-folder-item="${escapeHtml(node.path)}">
      <div class="explorer-row explorer-folder-row">
        <button type="button" class="explorer-folder-toggle" data-folder-toggle="${escapeHtml(node.path)}" aria-expanded="${open ? "true" : "false"}" title="${escapeHtml(node.path)}">
          <span class="explorer-chevron ${open ? "open" : ""}">${icon("chevron")}</span>${icon("folder")}<span class="explorer-label">${escapeHtml(node.name)}</span>
        </button>
        ${canAddDocument || canOpenMenu ? `<span class="explorer-row-actions">
          ${canAddDocument ? `<button type="button" class="explorer-icon-button" data-explorer-action="folder-new-doc" data-folder-path="${escapeHtml(node.path)}" aria-label="在 ${escapeHtml(node.name)} 新建文档" title="新建文档">${icon("plus")}</button>` : ""}
          ${canOpenMenu ? `<button type="button" class="explorer-icon-button" data-explorer-action="folder-menu" data-folder-path="${escapeHtml(node.path)}" aria-label="${escapeHtml(node.name)} 文件夹操作" title="文件夹操作">${icon("more")}</button>` : ""}
        </span>` : ""}
      </div>
      ${open && (childrenMarkup || documentsMarkup) ? `<ul class="explorer-children">${childrenMarkup}${documentsMarkup}</ul>` : ""}
    </li>`;
  }

  function renderExplorerRecovery() {
    const region = $("#explorer-recovery");
    if (!region) return;
    const operations = state.folderTree?.pendingOperations ?? [];
    region.innerHTML = operations.map((entry) => `<div class="explorer-recovery" role="status">
      <div class="explorer-recovery-title">${icon("warning")}<span>${escapeHtml(entry.fromPath)} → ${escapeHtml(entry.toPath)}</span></div>
      <div class="explorer-recovery-actions">
        <button type="button" class="button secondary small" data-explorer-action="folder-resume" data-operation-id="${escapeHtml(entry.id)}"${state.folderRecoveryBusy ? " disabled" : ""}>继续</button>
        <button type="button" class="button secondary small danger" data-explorer-action="folder-rollback" data-operation-id="${escapeHtml(entry.id)}"${state.folderRecoveryBusy ? " disabled" : ""}>回滚</button>
      </div>
    </div>`).join("");
  }

  function docLinkList(ids, emptyText) {
    const docs = ids.map((id) => state.docMap.get(id)).filter(Boolean);
    if (docs.length === 0) return `<div class="empty-inline">${escapeHtml(emptyText)}</div>`;
    return `<div class="mini-doc-list">${docs.map((doc) =>
      `<button type="button" class="tree-doc ${doc.docId === state.currentDoc?.docId ? "active" : ""}" data-doc-id="${escapeHtml(doc.docId)}">${escapeHtml(doc.title)}</button>`
    ).join("")}</div>`;
  }

  function renderSidebar(options = {}) {
    const tree = $("#sidebar-tree");
    if (!tree) return;
    const explorer = state.folderTree ?? buildFallbackExplorer();
    if (state.folderTree) initializeExplorerExpansion(state.folderTree);
    const query = state.explorerSearch.trim().toLowerCase();
    const queryActive = query.length > 0;
    const filteredRoots = explorer.folders
      .map((node) => filterExplorerFolder(node, query))
      .filter(Boolean);
    const filteredRootDocuments = explorer.rootDocuments.filter((doc) =>
      !query || doc.title.toLowerCase().includes(query) || doc.path.toLowerCase().includes(query)
    );
    const sortedFolders = sortExplorerFolders(filteredRoots, state.explorerSort);
    const sortedRootDocuments = sortExplorerDocuments(filteredRootDocuments, state.explorerSort);
    const canWrite = hasCapability("docs:write");
    const foldersMarkup = sortedFolders.map((node) => renderExplorerFolder(node, queryActive)).join("");
    const documentsMarkup = sortedRootDocuments.map((doc) => renderExplorerDocument(doc, canWrite)).join("");
    tree.innerHTML = foldersMarkup || documentsMarkup
      ? `<ul class="explorer-root-list">${foldersMarkup}${documentsMarkup}</ul>`
      : `<div class="explorer-empty">${queryActive ? "无匹配" : ""}</div>`;
    renderExplorerRecovery();
    if (options.focusFolderPath) {
      [...tree.querySelectorAll("[data-folder-toggle]")]
        .find((button) => button.dataset.folderToggle === options.focusFolderPath)
        ?.focus({ preventScroll: true });
    }
    const recent = $("#sidebar-recent");
    if (recent) recent.innerHTML = docLinkList(state.recentIds, "暂无阅读记录");
    const favorites = $("#sidebar-favs");
    if (favorites) favorites.innerHTML = docLinkList(state.favoriteIds, "暂无收藏");
    const count = $("#doc-count");
    if (count) count.textContent = String(state.docs.length);
    const newFolder = $("#explorer-new-folder");
    if (newFolder) newFolder.hidden = !state.folderTree;
  }

  function updateUserRegion() {
    const region = $("#side-user");
    if (!region || !state.session) return;
    const user = state.session.user;
    const dataScopes = (state.session.principal?.scopes ?? []).filter((scope) => scope.includes(":") && !AUTH_CAPABILITIES.has(scope));
    region.innerHTML = `
      <div class="side-user">
        <span class="side-heading">当前身份</span>
        <strong>${escapeHtml(user?.displayName ?? state.session.principal?.id ?? "API token")}</strong>
        <span>${escapeHtml(user?.username ?? state.session.kind)}</span>
        ${dataScopes.length ? `<div class="chip-row mt-6">${dataScopes.map((scope) => `<span class="chip">${escapeHtml(scope)}</span>`).join("")}</div>` : ""}
      </div>
      ${state.mode === "demo" ? `<label class="demo-picker">演示身份
        <select id="demo-identity">
          ${["alpha-reader", "beta-reader", "gamma-reader", "admin-reviewer"].map((id) => `<option value="${id}" ${id === state.demoPrincipal ? "selected" : ""}>${id}</option>`).join("")}
        </select>
      </label>` : ""}
      <div class="side-actions">
        <button type="button" class="button secondary small" id="side-theme-toggle">主题</button>
        <button type="button" class="button secondary small" id="side-logout">退出</button>
        ${state.mode === "demo" ? `<span class="chip warn">合成演示 · 非正式认证</span>` : ""}
      </div>`;
    $("#demo-identity", region)?.addEventListener("change", (event) => {
      state.demoPrincipal = event.target.value;
      storeSet("callerwiki.demoPrincipal", state.demoPrincipal);
      location.reload();
    });
    $("#side-logout", region)?.addEventListener("click", logout);
    $("#side-theme-toggle", region)?.addEventListener("click", () => {
      setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    });
  }

  function navigateToDoc(docId) {
    navigator(`doc/${encodeURIComponent(docId)}`);
  }

  async function logout() {
    if (state.mode !== "demo") {
      try {
        await api("/api/auth/logout", { method: "POST", body: {} });
      } catch (error) {
        toast(error.message, "error");
      }
    }
    location.hash = "";
    location.reload();
  }

  function updateNav() {
    const name = state.route?.segments?.[0] ?? "library";
    const active = name === "doc" ? "library" : name;
    $$("[data-nav]").forEach((link) => {
      const isActive = link.dataset.nav === active;
      link.classList.toggle("active", isActive);
      if (isActive) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function buildShell() {
    app.innerHTML = `
      <header class="topbar">
        <div class="topbar-inner">
          <button type="button" class="icon-button mobile-menu-button" id="open-nav" aria-label="打开知识库导航">☰</button>
          <a class="brand" href="#/library" aria-label="CallerWiki Wiki 知识库">
            <span class="brand-mark">私</span>
            <span class="brand-copy desktop-brand-copy"><strong>CallerWiki Wiki</strong><span>私人知识站</span></span>
            <span class="brand-short">CallerWiki</span>
          </a>
          <form class="global-search" id="global-search" role="search">
            <label class="sr-only" for="global-search-input">搜索知识库</label>
            <input id="global-search-input" type="search" placeholder="搜索…" autocomplete="off" />
            <span class="keycap" aria-hidden="true">/</span>
          </form>
          <button type="button" class="button new-doc-button" id="new-doc-btn" title="新建文档" aria-label="新建文档">
            <span class="new-doc-wide">新文档</span><span class="new-doc-compact" aria-hidden="true">＋</span>
          </button>
          <button type="button" class="button secondary context-toggle" id="context-toggle">详情</button>
          <button type="button" class="icon-button theme-toggle" id="theme-toggle" aria-label="切换主题">◐</button>
        </div>
      </header>
      <div class="workspace">
        <aside class="sidebar" id="sidebar" aria-label="知识空间导航">
          <nav class="primary-nav" aria-label="知识空间一级入口">
            <div class="side-heading">知识空间</div>
            <a class="side-link" data-nav="library" href="#/library"><span>⌂ 文档</span><span class="count" id="doc-count">0</span></a>
            <a class="side-link" data-nav="ai" href="#/ai"><span>✦ AI知识</span></a>
            <a class="side-link" data-nav="graph" href="#/graph"><span>◈ 图谱</span></a>
          </nav>
          <div class="sidebar-scroll" id="sidebar-scroll">
          <section class="side-section explorer-section">
            <div class="side-heading-row">
              <div class="side-heading">文档树</div>
              <div class="side-heading-actions">
                ${hasCapability("docs:write") ? `<button type="button" class="explorer-icon-button" id="explorer-new-folder" aria-label="新建文件夹" title="新建文件夹">${icon("folderPlus")}</button>` : ""}
              </div>
            </div>
            <div class="explorer-tools">
              <label class="explorer-search-box">${icon("search")}<span class="sr-only">筛选文件夹与文档</span><input id="explorer-search" type="search" placeholder="筛选" autocomplete="off" spellcheck="false" /></label>
              <label class="explorer-sort-box"><span class="sr-only">排序方式</span><select id="explorer-sort" aria-label="排序方式"><option value="name-asc">名称 A–Z</option><option value="name-desc">名称 Z–A</option><option value="updated">最近更新</option></select></label>
            </div>
            <div id="explorer-recovery" class="explorer-recovery-list"></div>
            <div id="sidebar-tree" class="explorer-tree" aria-label="文件夹与文档"></div>
          </section>
          <section class="side-section">
            <div class="side-heading">收藏</div>
            <div id="sidebar-favs"></div>
          </section>
          <section class="side-section">
            <div class="side-heading">最近</div>
            <div id="sidebar-recent"></div>
          </section>
            <section class="side-section">
              <div class="side-heading">工作台</div>
              <a class="side-link" data-nav="search" href="#/search"><span>⌕ 搜索</span></a>
              <a class="side-link" data-nav="inbox" href="#/inbox"><span>◫ 收件</span></a>
              <a class="side-link" data-nav="maintenance" href="#/maintenance"><span>⌁ 维护</span></a>
            </section>
          </div>
          <div class="side-foot" id="side-user"></div>
        </aside>
        <main class="main" id="main" tabindex="-1"><div class="loading-state">正在打开知识库…</div></main>
        <aside class="context-panel" id="context-panel" aria-label="文档属性与修订"></aside>
      </div>
      <button type="button" class="scrim" id="scrim" aria-label="收起侧栏"></button>
      <nav class="mobile-bottom" aria-label="移动端主导航">
        <a data-nav="library" href="#/library"><span aria-hidden="true">▤</span><span>文档</span></a>
        <a data-nav="search" href="#/search"><span aria-hidden="true">⌕</span><span>搜索</span></a>
        <a data-nav="ai" href="#/ai"><span aria-hidden="true">✦</span><span>AI知识</span></a>
        <a data-nav="graph" href="#/graph"><span aria-hidden="true">◈</span><span>图谱</span></a>
      </nav>`;
    setTheme(storeGet("callerwiki.theme", "light"));
    $("#explorer-sort").value = state.explorerSort;
    $("#explorer-search").value = state.explorerSearch;
    updateUserRegion();
    const newButton = $("#new-doc-btn");
    if (!hasCapability("docs:write")) {
      newButton.hidden = true;
    }
    newButton.addEventListener("click", () => openNewDocDialog());
    $("#global-search").addEventListener("submit", (event) => {
      event.preventDefault();
      const query = $("#global-search-input").value.trim();
      navigator(`search?q=${encodeURIComponent(query)}`);
    });
    $("#open-nav").addEventListener("click", () => {
      document.body.classList.remove("context-open");
      document.body.classList.toggle("nav-open");
    });
    $("#explorer-search").addEventListener("input", (event) => {
      state.explorerSearch = event.target.value;
      renderSidebar();
    });
    $("#explorer-sort").addEventListener("change", (event) => {
      state.explorerSort = event.target.value;
      storeSet("callerwiki.explorer.sort", state.explorerSort);
      renderSidebar();
    });
    $("#explorer-new-folder")?.addEventListener("click", () => openNewFolderDialog(""));
    $("#main").addEventListener("click", (event) => {
      if (!(event.target instanceof Element) || !state.graphHandle) return;
      const tab = event.target.closest("[data-graph-tab]");
      if (!tab || tab.disabled || !$(".graph-shell", $("#main"))?.contains(tab)) return;
      const scope = tab.dataset.graphTab;
      if (!scope) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const query = new URLSearchParams(parseRoute().query);
      query.set("scope", scope);
      for (const key of ["focus", "depth", "folder", "type", "q", "large"]) query.delete(key);
      const nextHash = `#/graph?${query.toString()}`;
      disposeGraph();
      if (location.hash === nextHash) void route();
      else location.hash = nextHash;
    }, true);
    $("#scrim").addEventListener("click", closeDrawers);
    $("#theme-toggle").addEventListener("click", () => {
      setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    });
    $("#context-toggle").addEventListener("click", () => {
      if (!state.currentDocForContext) return;
      if (document.body.classList.contains("context-open")) {
        closeDrawers();
      } else {
        document.body.classList.remove("nav-open");
        document.body.classList.add("context-open");
      }
    });
    $$("[data-nav]").forEach((link) => link.addEventListener("click", () => closeDrawers()));
  }

  async function refreshDocs(options = {}) {
    const [docs, folderResult] = await Promise.all([
      api("/api/docs"),
      api("/api/folders").then((value) => ({ value })).catch((error) => ({ error }))
    ]);
    state.docs = docs;
    state.docMap = new Map(state.docs.map((doc) => [doc.docId, doc]));
    state.favoriteIds = storeGet("callerwiki.favorites", []).filter((id) => state.docMap.has(id));
    state.recentIds = storeGet("callerwiki.recent", []).filter((id) => state.docMap.has(id));
    if (folderResult.value) {
      state.folderTree = folderResult.value;
      initializeExplorerExpansion(state.folderTree);
    } else {
      state.folderTree = null;
    }
    renderSidebar();
    if (options.remountGraph !== false && state.graphHandle && state.route?.segments?.[0] === "graph") {
      const parsed = parseRoute();
      disposeGraph();
      void renderGraph(parsed);
    }
  }

  function rememberDoc(docId) {
    state.recentIds = [docId, ...state.recentIds.filter((id) => id !== docId)].slice(0, 5);
    storeSet("callerwiki.recent", state.recentIds);
    renderSidebar();
  }

  function toggleFavorite(docId) {
    if (state.favoriteIds.includes(docId)) {
      state.favoriteIds = state.favoriteIds.filter((id) => id !== docId);
    } else {
      state.favoriteIds = [...state.favoriteIds, docId];
    }
    storeSet("callerwiki.favorites", state.favoriteIds);
    renderSidebar();
    return state.favoriteIds.includes(docId);
  }

  function renderLoading(text = "正在载入…") {
    const main = $("#main");
    if (main) main.innerHTML = `<div class="loading-state" role="status"><p>${escapeHtml(text)}</p></div>`;
  }

  function renderError(error, retry) {
    const main = $("#main");
    if (!main) return;
    main.innerHTML = `<div class="error-state" role="alert">
      <h2>这一页暂时无法打开</h2>
      <p>${escapeHtml(error?.message ?? String(error))}</p>
      <div class="article-actions center-actions mt-14">
        <button class="button secondary" id="retry-page">重试</button>
        <a class="button ghost" href="#/library">回到知识库</a>
      </div>
    </div>`;
    $("#retry-page")?.addEventListener("click", retry);
  }

  function tocMarkup(toc, mobile = false) {
    if (!toc?.length) return "";
    const buttons = toc.map((entry) =>
      `<button type="button" class="toc-button depth-${Math.min(entry.level, 3)}" data-toc-target="${escapeHtml(entry.id)}">${escapeHtml(entry.text)}</button>`
    ).join("");
    return mobile
      ? `<details class="mobile-toc"><summary>本文目录（${toc.length}）</summary><div class="toc-list">${buttons}</div></details>`
      : `<nav class="toc" aria-label="本文目录"><div class="toc-title">本文目录</div><div class="toc-list">${buttons}</div></nav>`;
  }

  function breadcrumbPath(path) {
    return path.replace(/^vault\//, "").replace(/^notes\//, "");
  }

  async function renderReader(doc, oldRevision = null) {
    state.currentDoc = doc;
    state.oldRevision = oldRevision;
    if (!oldRevision && expandExplorerForPath(doc.path)) {
      renderSidebar();
    }
    const contextDoc = state.currentDocForContext ?? doc;
    const isFavorite = state.favoriteIds.includes(doc.docId);
    const folder = breadcrumbPath(doc.path);
    const attrs = doc.appliesTo ?? {};
    const currentRevision = contextDoc?.revision ?? doc.revision;
    const oldBanner = oldRevision
      ? `<div class="old-banner history-banner"><span>历史快照 <strong>r${doc.revision}</strong> · 当前 r${currentRevision}</span><button type="button" class="button secondary small" id="back-current">回到当前版本</button></div>`
      : "";
    const actions = oldRevision
      ? ""
      : `<div class="article-actions">
          ${hasCapability("docs:write") ? `<button type="button" class="button secondary small" id="edit-doc-btn">编辑</button>` : ""}
          <button type="button" class="button secondary small" id="favorite-doc-btn" aria-pressed="${isFavorite ? "true" : "false"}">${isFavorite ? "★ 已收藏" : "☆ 收藏"}</button>
          <button type="button" class="button secondary small mobile-context-button" id="mobile-context-btn">详情</button>
          ${hasCapability("docs:write") ? `<button type="button" class="button ghost small" id="rename-doc-btn">改名</button>` : ""}
          ${hasCapability("docs:write") ? `<button type="button" class="button ghost small danger" id="delete-doc-btn">删除</button>` : ""}
        </div>`;
    const main = $("#main");
    main.innerHTML = `
      <header class="article-head">
        <div class="eyebrow">${escapeHtml(folder)}</div>
        <h1>${escapeHtml(doc.title)}</h1>
        <div class="article-meta">
          <span class="chip teal">${escapeHtml(doc.type)}</span>
          <span class="chip">r${doc.revision}</span>
          ${Object.entries(attrs).map(([key, value]) => `<span class="chip accent">${escapeHtml(key)}=${escapeHtml(value)}</span>`).join("")}
          ${doc.access?.map((scope) => `<span class="chip">${escapeHtml(scope)}</span>`).join("") ?? ""}
        </div>
        ${actions}
      </header>
      ${oldBanner}
      ${tocMarkup(doc.toc, true)}
      <div class="article-grid">
        <article class="article-body markdown-body" id="article-body">${doc.html}</article>
        ${tocMarkup(doc.toc)}
      </div>`;
    document.title = `${doc.title} · CallerWiki Wiki`;
    updateNav();
    if (!oldRevision) {
      rememberDoc(doc.docId);
      state.currentDocForContext = doc;
    }
    await renderContextDoc(contextDoc);

    $("#back-current")?.addEventListener("click", () => navigateToDoc(doc.docId));
    $("#edit-doc-btn")?.addEventListener("click", () => navigator(`doc/${encodeURIComponent(doc.docId)}/edit`));
    $("#favorite-doc-btn")?.addEventListener("click", (event) => {
      const added = toggleFavorite(doc.docId);
      event.currentTarget.textContent = added ? "★ 已收藏" : "☆ 收藏";
      event.currentTarget.setAttribute("aria-pressed", added ? "true" : "false");
    });
    $("#mobile-context-btn")?.addEventListener("click", () => {
      document.body.classList.remove("nav-open");
      document.body.classList.add("context-open");
    });
    $("#rename-doc-btn")?.addEventListener("click", () => openRenameDialog(doc));
    $("#delete-doc-btn")?.addEventListener("click", () => deleteDocument(doc));
    main.focus({ preventScroll: true });
  }

  function propertyHtml(doc) {
    const attachments = doc.attachments ?? [];
    return `<dl class="prop-list">
      <div><dt>稳定 ID</dt><dd class="mono">${escapeHtml(doc.docId)}</dd></div>
      <div><dt>源路径</dt><dd>${escapeHtml(breadcrumbPath(doc.path))}</dd></div>
      <div><dt>当前修订</dt><dd>r${doc.revision} · ${escapeHtml(formatDate(doc.createdAt ?? ""))}</dd></div>
      <div><dt>类型</dt><dd>${escapeHtml(doc.type)}</dd></div>
      <div><dt>访问范围</dt><dd><div class="chip-row">${(doc.access ?? []).map((scope) => `<span class="chip">${escapeHtml(scope)}</span>`).join("")}</div></dd></div>
      <div><dt>适用范围</dt><dd><div class="chip-row">${Object.entries(doc.appliesTo ?? {}).map(([key, value]) => `<span class="chip accent">${escapeHtml(key)}=${escapeHtml(value)}</span>`).join("")}</div></dd></div>
      <div><dt>附件</dt><dd>${attachments.length
        ? attachments.map((file) => `<button type="button" class="attachment-link" data-attachment-sha="${escapeHtml(file.sha256)}" data-attachment-name="${escapeHtml(file.name)}" data-doc-id="${escapeHtml(doc.docId)}">${escapeHtml(file.name)} · ${Math.ceil(file.size / 1024)} KB</button>`).join("<br />")
        : `<span class="empty-inline">无附件</span>`}</dd></div>
    </dl>`;
  }

  async function renderContextDoc(doc) {
    const panel = $("#context-panel");
    if (!panel || !doc) return;
    const toggle = $("#context-toggle");
    if (toggle) toggle.hidden = false;
    state.currentDocForContext = doc;
    panel.classList.add("available");
    document.body.classList.add("has-context");
    const tabButtons = `
      <div class="context-tabs" role="tablist" aria-label="文档详情">
        <button type="button" role="tab" class="active" data-context-tab="props" aria-selected="true">属性</button>
        <button type="button" role="tab" data-context-tab="refs" aria-selected="false">引用</button>
        <button type="button" role="tab" data-context-tab="history" aria-selected="false">修订</button>
      </div>
      <div id="context-body"></div>`;
    panel.innerHTML = `
      <div class="context-head">
        <h2>文档详情</h2>
        <button type="button" class="icon-button" id="close-context" aria-label="关闭文档上下文">×</button>
      </div>
      ${tabButtons}`;
    $("#close-context", panel).addEventListener("click", () => {
      document.body.classList.remove("has-context", "context-open");
      panel.classList.remove("available");
    });
    const body = $("#context-body", panel);
    const tabs = $$("[data-context-tab]", panel);
    const showProps = () => {
      body.innerHTML = propertyHtml(doc);
    };
    const showRefs = () => {
      const renderGroup = (heading, items, empty) => `<div class="side-heading">${heading}</div>
        <div class="ref-list">${items.length
          ? items.map((entry) => `<button type="button" class="ref-link" data-doc-id="${escapeHtml(entry.docId)}">${escapeHtml(entry.title)}</button>`).join("")
          : `<div class="empty-inline">${empty}</div>`}</div>`;
      body.innerHTML = `
        ${renderGroup("链接到本文", doc.backlinks ?? [], "暂无反向链接")}
        ${renderGroup("本文链接到", doc.outlinks ?? [], "暂无链接")}`;
    };
    const showHistory = async () => {
      body.innerHTML = `<div class="loading-state">正在读取修订…</div>`;
      try {
        const revisions = await api(`/api/docs/${encodeURIComponent(doc.docId)}/history`);
        body.innerHTML = `<div class="ref-list">${revisions.map((entry) =>
            `<button type="button" class="history-link ${entry.revision === state.currentDocForContext?.revision ? "current" : ""}" data-history-revision="${entry.revision}">
              <strong>r${entry.revision}${entry.present ? "" : " · 已删除"}</strong>
              <span>${escapeHtml(entry.title)} · ${escapeHtml(formatDate(entry.createdAt))}${entry.change ? ` · ${escapeHtml(entry.change)}` : ""}</span>
            </button>`
          ).join("")}</div>`;
        $$("[data-history-revision]", body).forEach((button) => button.addEventListener("click", () => {
          const revision = Number(button.dataset.historyRevision);
          closeDrawers();
          navigator(`doc/${encodeURIComponent(doc.docId)}/rev/${revision}`);
        }));
      } catch (error) {
        body.innerHTML = `<div class="notice danger">${escapeHtml(error.message)}</div>`;
      }
    };
    const selectTab = async (name) => {
      for (const button of tabs) {
        const active = button.dataset.contextTab === name;
        button.classList.toggle("active", active);
        button.setAttribute("aria-selected", active ? "true" : "false");
      }
      if (name === "props") showProps();
      else if (name === "refs") showRefs();
      else await showHistory();
    };
    for (const button of tabs) button.addEventListener("click", () => void selectTab(button.dataset.contextTab));
    showProps();
  }

  async function loadDoc(docId, options = {}) {
    const token = ++state.routeToken;
    renderLoading(options.edit ? "正在载入编辑器…" : "正在阅读文档…");
    try {
      const revision = options.revision;
      let doc;
      let current = null;
      if (revision) {
        [doc, current] = await Promise.all([
          api(`/api/docs/${encodeURIComponent(docId)}/revision/${revision}`),
          api(`/api/docs/${encodeURIComponent(docId)}`).catch(() => null)
        ]);
        doc = { ...doc, oldRevision: true };
      } else {
        doc = await api(`/api/docs/${encodeURIComponent(docId)}`);
        current = doc;
      }
      if (token !== state.routeToken) return;
      state.currentDocForContext = current ?? doc;
      if (options.edit) {
        await renderEditor(doc);
      } else {
        await renderReader(doc, revision ?? null);
      }
    } catch (error) {
      if (token !== state.routeToken) return;
      renderError(error, () => void loadDoc(docId, options));
    }
  }

  async function renderEditor(doc) {
    state.currentDoc = { ...doc };
    state.currentDocForContext = doc;
    state.editorInitial = doc.content;
    const main = $("#main");
    main.innerHTML = `
      <div class="editor-head">
        <div>
          <div class="eyebrow">编辑 · ${escapeHtml(doc.docId)}</div>
          <h1>${escapeHtml(doc.title)}</h1>
        </div>
        <div class="editor-toolbar">
          <button type="button" class="button secondary small" id="editor-cancel">取消</button>
          <button type="button" class="button secondary small" id="editor-preview">预览</button>
          <button type="button" class="button small" id="editor-save">保存</button>
        </div>
      </div>
      <div class="notice" id="editor-notice" role="status" hidden></div>
      <textarea class="editor-draft" id="editor-text" spellcheck="false" aria-label="Markdown 正文编辑器"></textarea>
      <div id="editor-preview-box" class="editor-preview" hidden></div>
      <div id="conflict-zone" hidden></div>`;
    const textarea = $("#editor-text");
    textarea.value = doc.content;
    document.title = `编辑 ${doc.title} · CallerWiki Wiki`;
    updateNav();
    hideContext();
    $("#editor-cancel").addEventListener("click", () => void cancelEditor(doc));
    $("#editor-save").addEventListener("click", () => void saveEditor(doc));
    $("#editor-preview").addEventListener("click", () => void previewEditor(doc));
    textarea.focus();
  }

  async function previewEditor(doc) {
    const box = $("#editor-preview-box");
    try {
      const rendered = await api("/api/docs/preview", {
        method: "POST",
        body: { docId: doc.docId, content: $("#editor-text").value }
      });
      box.hidden = false;
      box.innerHTML = `<div class="eyebrow">预览</div><div class="markdown-body">${rendered.html}</div>`;
      box.scrollIntoView({ block: "start", behavior: "smooth" });
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function cancelEditor(doc) {
    const draft = $("#editor-text")?.value ?? "";
    if (draft !== state.editorInitial) {
      const confirmed = await askConfirm("放弃未保存的修改？", "草稿仍只存在于浏览器中，离开后会丢失。", "放弃修改", true);
      if (!confirmed) return;
    }
    navigateToDoc(doc.docId);
  }

  async function saveEditor(doc) {
    const textarea = $("#editor-text");
    const saveButton = $("#editor-save");
    const notice = $("#editor-notice");
    saveButton.disabled = true;
    saveButton.textContent = "保存中…";
    notice.className = "notice";
    notice.hidden = false;
    notice.textContent = "正在保存…";
    try {
      const saved = await api(`/api/docs/${encodeURIComponent(doc.docId)}`, {
        method: "PUT",
        body: { baseRevision: state.currentDoc.revision, content: textarea.value }
      });
      state.currentDoc = saved;
      toast("已保存。", "success");
      navigateToDoc(doc.docId);
    } catch (error) {
      saveButton.disabled = false;
      saveButton.textContent = "保存";
      if (error.status === 409) {
        notice.hidden = true;
        await showEditorConflict(doc, error, textarea.value);
      } else {
        notice.className = "notice danger";
        notice.textContent = error.message;
        toast(error.message, "error");
      }
    }
  }

  async function showEditorConflict(doc, error, draft) {
    const details = error.payload?.error?.details ?? {};
    let server = null;
    if (typeof details.currentContent === "string") {
      server = {
        ...doc,
        revision: typeof details.currentRevision === "number" ? details.currentRevision : doc.revision + 1,
        content: details.currentContent,
        title: doc.title
      };
    } else {
      try {
        server = await api(`/api/docs/${encodeURIComponent(doc.docId)}`);
      } catch {
        server = null;
      }
    }
    if (server) state.currentDoc = { ...server };
    const zone = $("#conflict-zone");
    zone.hidden = false;
    zone.innerHTML = `
      <div class="conflict-banner">
        <div><strong>保存冲突，未覆盖远端。</strong> ${escapeHtml(error.message)} 草稿已保留。</div>
      </div>
      ${server
        ? `<div class="conflict-grid">
            <div class="conflict-pane"><h3>你的未保存草稿</h3><pre>${escapeHtml(draft)}</pre></div>
            <div class="conflict-pane"><h3>服务器当前 r${server.revision}</h3><pre>${escapeHtml(server.content)}</pre></div>
          </div>
          <div class="article-actions">
            <button type="button" class="button secondary small" id="conflict-load-server">丢弃草稿并载入</button>
            <button type="button" class="button secondary small" id="conflict-keep-draft">保留草稿</button>
          </div>`
        : `<p>远端版本不可读，草稿已保留。</p>`}`;
    zone.scrollIntoView({ block: "start", behavior: "smooth" });
    $("#conflict-load-server")?.addEventListener("click", () => {
      $("#editor-text").value = server.content;
      state.editorInitial = server.content;
      zone.hidden = true;
      toast(`已载入服务器 r${server.revision}，尚未保存。`);
    });
    $("#conflict-keep-draft")?.addEventListener("click", () => {
      zone.hidden = true;
      toast("草稿保留，base revision 已更新为服务器最新；请手动合并后再保存。");
    });
  }

  function accessScopeChoices() {
    return [...new Set(
      (state.session?.principal?.scopes ?? []).filter((scope) => scope.includes(":") && !AUTH_CAPABILITIES.has(scope))
    )].sort();
  }

  function scopeCheckboxes(name, selectedScopes) {
    return accessScopeChoices().map((scope) => `<label><input type="checkbox" name="${escapeHtml(name)}" value="${escapeHtml(scope)}" ${selectedScopes.includes(scope) ? "checked" : ""} />${escapeHtml(scope)}</label>`).join("");
  }

  function explorerFolderOptions(selectedPath = "", excludedPrefix = "") {
    const entries = collectFolderNodes().filter(({ node }) => !folderIsWithin(node.path, excludedPrefix));
    return [
      `<option value="" ${selectedPath === "" ? "selected" : ""}>根目录</option>`,
      ...entries.map(({ node, depth }) =>
        `<option value="${escapeHtml(node.path)}" ${selectedPath === node.path ? "selected" : ""}>${"　".repeat(depth)}${escapeHtml(node.name)}</option>`
      )
    ].join("");
  }

  function countFolderDocuments(node) {
    return node.documents.length + node.children.reduce((total, child) => total + countFolderDocuments(child), 0);
  }

  function openMoveResultDialog(title, result, prefix) {
    const repair = result.linkRepair ?? {};
    const counts = [];
    if (typeof result.movedDocuments === "number") counts.push(`${result.movedDocuments} 篇文档`);
    if (typeof result.movedFolders === "number") counts.push(`${result.movedFolders} 个文件夹`);
    let html = `<p class="sheet-result">${escapeHtml(prefix)}${counts.length ? ` ${escapeHtml(counts.join("，"))}` : ""}。</p>`;
    if (repair.updated?.length) {
      html += `<div class="side-heading">已更新链接</div><ul class="sheet-list">${repair.updated.map((entry) => `<li>${escapeHtml(entry.title)}</li>`).join("")}</ul>`;
    }
    if (repair.conflicts?.length) {
      html += `<div class="side-heading">需处理的链接</div><div class="sheet-conflicts">${repair.conflicts.map((entry) =>
        `<div><strong>${escapeHtml(entry.title)}</strong><ul class="sheet-list">${entry.details.map((detail) => `<li>${escapeHtml(detail)}</li>`).join("")}</ul></div>`
      ).join("")}</div>`;
    }
    if (repair.hiddenConflicts) {
      html += `<div class="notice warn">当前不可见文档中的引用未自动改写。</div>`;
    }
    if (repair.error) {
      html += `<div class="notice warn">${escapeHtml(repair.error)}</div>`;
    }
    html += `<div class="modal-actions"><button type="button" class="button" data-close-modal>完成</button></div>`;
    openModal(title, html, { wide: Boolean(repair.conflicts?.length) });
  }

  function openNewDocDialog(options = {}) {
    if (!hasCapability("docs:write")) {
      toast("当前身份没有新建文档权限。", "error");
      return;
    }
    const folderPath = typeof options?.folderPath === "string" ? options.folderPath : "";
    const scopes = accessScopeChoices();
    const storedFolder = storeGet("callerwiki.newDocFolder", "");
    const currentFolder = state.currentDoc ? folderOfPath(relativeDocPath(state.currentDoc.path)) : "";
    const defaultFolder = folderPath ||
      [currentFolder, typeof storedFolder === "string" ? storedFolder : ""].find((candidate) => {
        const node = candidate ? findFolderNode(candidate) : null;
        return candidate === "" || Boolean(node?.canCreateDocument);
      }) || "";
    const folderNode = defaultFolder ? findFolderNode(defaultFolder) : null;
    let selectedScopes = folderNode?.access?.filter((scope) => scopes.includes(scope)) ?? [];
    if (folderNode?.access?.length && selectedScopes.length !== folderNode.access.length) {
      toast("当前身份缺少该文件夹的访问范围，不能在此新建文档。", "error");
      return;
    }
    const lastScope = storeGet("callerwiki.folderScope", []);
    if (selectedScopes.length === 0) {
      selectedScopes = Array.isArray(lastScope) && lastScope.length > 0 && lastScope.every((scope) => scopes.includes(scope))
        ? lastScope
        : scopes.length ? [scopes[0]] : [];
    }
    openModal(
      "新建文档",
      `<form id="new-doc-form" novalidate>
        <div class="form-grid">
          <label class="field"><span>位置</span><select id="new-doc-folder">${explorerFolderOptions(defaultFolder)}</select></label>
          <label class="field"><span>文件名</span><input id="new-filename" type="text" value="新文档.md" autocomplete="off" required /></label>
          <label class="field full"><span>标题</span><input id="new-title" type="text" required /></label>
          <label class="field"><span>类型</span><select id="new-type"><option value="note">note</option><option value="manual">manual</option><option value="reference">reference</option><option value="meeting">meeting</option></select></label>
          <div class="field"><span class="field-label">访问范围</span><div class="check-row">${scopeCheckboxes("new-access", selectedScopes)}</div></div>
          <label class="field"><span>适用范围</span><input id="new-applies" type="text" placeholder="product=aurora,region=north" required /></label>
          <label class="field full"><span>路径</span><input id="new-path" type="text" value="${escapeHtml(defaultFolder ? `${defaultFolder}/新文档.md` : "新文档.md")}" readonly /></label>
          <label class="field full"><span>正文（Markdown）</span><textarea id="new-content" class="editor-draft new-doc-content"># 新文档

</textarea></label>
        </div>
        <label class="check-row"><input type="checkbox" id="new-confirm" /><span>这是我的新文档，且访问范围在授权内。</span></label>
        <div id="new-doc-error" class="notice danger" role="alert" hidden></div>
        <div class="modal-actions">
          <button type="button" class="button secondary" data-close-modal>取消</button>
          <button type="submit" class="button" id="new-doc-submit">创建</button>
        </div>
      </form>`,
      { wide: true }
    );
    const folderSelect = $("#new-doc-folder");
    const filenameInput = $("#new-filename");
    const titleInput = $("#new-title");
    const pathInput = $("#new-path");
    let filenameTouched = false;
    const sanitizeFilename = (value) => String(value ?? "").trim()
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, "-")
      .replace(/[. ]+$/g, "")
      .slice(0, 100);
    const computePath = () => {
      let name = sanitizeFilename(filenameInput.value) || "新文档";
      if (!name.toLowerCase().endsWith(".md")) name += ".md";
      const parent = folderSelect.value;
      return parent ? `${parent}/${name}` : name;
    };
    const refreshPath = () => {
      pathInput.value = computePath();
    };
    titleInput.addEventListener("input", () => {
      if (filenameTouched) return;
      const base = sanitizeFilename(titleInput.value).replace(/\.md$/i, "") || "新文档";
      filenameInput.value = `${base}.md`;
      refreshPath();
    });
    filenameInput.addEventListener("input", () => {
      filenameTouched = true;
      refreshPath();
    });
    folderSelect.addEventListener("change", () => {
      const node = folderSelect.value ? findFolderNode(folderSelect.value) : null;
      if (node?.access?.length && node.access.every((scope) => scopes.includes(scope))) {
        for (const checkbox of $$('input[name="new-access"]', modal)) {
          checkbox.checked = node.access.includes(checkbox.value);
        }
      }
      refreshPath();
    });
    titleInput.focus();
    $("#new-doc-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const errorBox = $("#new-doc-error");
      errorBox.hidden = true;
      const access = $$('input[name="new-access"]:checked', modal).map((input) => input.value);
      const applies = {};
      for (const part of $("#new-applies").value.split(/[\n,，]+/)) {
        const separator = part.indexOf("=");
        if (separator > 0 && part.slice(separator + 1).trim()) {
          applies[part.slice(0, separator).trim()] = part.slice(separator + 1).trim();
        }
      }
      const submit = $("#new-doc-submit");
      submit.disabled = true;
      try {
        const created = await api("/api/docs", {
          method: "POST",
          body: {
            path: computePath(),
            title: titleInput.value,
            type: $("#new-type").value,
            access,
            appliesTo: applies,
            content: $("#new-content").value,
            confirmOwn: $("#new-confirm").checked
          }
        });
        storeSet("callerwiki.newDocFolder", folderSelect.value);
        closeModal();
        toast("已创建。", "success");
        await refreshDocs();
        if (created.path) {
          expandExplorerForPath(created.path);
          renderSidebar();
        }
        navigator(`doc/${encodeURIComponent(created.docId)}`);
      } catch (error) {
        errorBox.hidden = false;
        errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
  }

  function openNewFolderDialog(parentPath = "") {
    if (!hasCapability("docs:write")) {
      toast("当前身份没有新建文件夹权限。", "error");
      return;
    }
    const scopes = accessScopeChoices();
    if (scopes.length === 0) {
      toast("当前身份没有可用的数据范围。", "error");
      return;
    }
    const parentNode = findFolderNode(parentPath);
    const parentAccess = parentNode?.access?.every((scope) => scopes.includes(scope)) ? parentNode.access : null;
    const lastScope = storeGet("callerwiki.folderScope", []);
    const selectedScopes = parentAccess ?? (Array.isArray(lastScope) && lastScope.length > 0 && lastScope.every((scope) => scopes.includes(scope)) ? lastScope : [scopes[0]]);
    openModal(
      "新建文件夹",
      `<form id="new-folder-form" novalidate>
        <div class="form-grid">
          <label class="field"><span>位置</span><select id="new-folder-parent">${explorerFolderOptions(parentPath)}</select></label>
          <label class="field"><span>名称</span><input id="new-folder-name" type="text" autocomplete="off" required /></label>
          <div class="field full"><span class="field-label">访问范围</span><div class="check-row">${scopeCheckboxes("new-folder-access", selectedScopes)}</div></div>
        </div>
        <label class="check-row"><input type="checkbox" id="new-folder-confirm" /><span>由我管理此文件夹。</span></label>
        <div id="new-folder-error" class="notice danger" role="alert" hidden></div>
        <div class="modal-actions">
          <button type="button" class="button secondary" data-close-modal>取消</button>
          <button type="submit" class="button" id="new-folder-submit">新建文件夹</button>
        </div>
      </form>`
    );
    $("#new-folder-parent")?.focus();
    $("#new-folder-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = $("#new-folder-submit");
      const errorBox = $("#new-folder-error");
      submit.disabled = true;
      errorBox.hidden = true;
      try {
        const access = $$('input[name="new-folder-access"]:checked', modal).map((input) => input.value);
        const parent = $("#new-folder-parent").value;
        const name = $("#new-folder-name").value.trim();
        const path = parent ? `${parent}/${name}` : name;
        const result = await api("/api/folders", {
          method: "POST",
          body: { path, access, confirmOwn: $("#new-folder-confirm").checked }
        });
        storeSet("callerwiki.folderScope", access);
        closeModal();
        toast("已新建文件夹。", "success");
        expandExplorerForPath(`${result.folder.path}/_`);
        await refreshDocs();
        renderSidebar({ focusFolderPath: result.folder.path });
      } catch (error) {
        errorBox.hidden = false;
        errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
  }

  function openFolderMoveDialog(folderPath) {
    const node = findFolderNode(folderPath);
    if (!node) {
      toast("文件夹已不存在，请刷新。", "error");
      return;
    }
    const parentPath = folderOfPath(folderPath);
    const documentCount = countFolderDocuments(node);
    openModal(
      "重命名 / 移动文件夹",
      `<form id="move-folder-form" novalidate>
        <div class="form-grid">
          <label class="field"><span>位置</span><select id="move-folder-parent">${explorerFolderOptions(parentPath, folderPath)}</select></label>
          <label class="field"><span>名称</span><input id="move-folder-name" type="text" value="${escapeHtml(node.name)}" autocomplete="off" required /></label>
          <div class="field full"><span class="field-label">新路径</span><div class="folder-target-preview mono" id="move-folder-target"></div></div>
          <div id="move-folder-hint" class="folder-target-status" role="status"></div>
        </div>
        ${documentCount > 0 ? `<div class="folder-move-count">${documentCount} 篇文档</div>` : ""}
        <div id="move-folder-error" class="notice danger" role="alert" hidden></div>
        <div class="modal-actions">
          <button type="button" class="button secondary" data-close-modal>取消</button>
          <button type="submit" class="button" id="move-folder-submit">移动文件夹</button>
        </div>
      </form>`
    );
    const targetPreview = $("#move-folder-target");
    const hint = $("#move-folder-hint");
    const submitButton = $("#move-folder-submit");
    let submitting = false;
    const computeTarget = () => {
      const parent = $("#move-folder-parent").value;
      const name = $("#move-folder-name").value.trim();
      return parent ? `${parent}/${name}` : name;
    };
    const refreshTarget = () => {
      if (!targetPreview.isConnected) return;
      const target = computeTarget();
      const unchanged = !target || target === folderPath;
      targetPreview.textContent = target || "—";
      hint.textContent = unchanged ? "位置和名称未变化" : "";
      submitButton.disabled = submitting || unchanged;
    };
    $("#move-folder-parent").addEventListener("change", refreshTarget);
    $("#move-folder-name").addEventListener("input", refreshTarget);
    refreshTarget();
    $("#move-folder-name").focus();
    $("#move-folder-name").select();
    $("#move-folder-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const errorBox = $("#move-folder-error");
      errorBox.hidden = true;
      const newPath = computeTarget();
      if (!newPath || newPath === folderPath) {
        refreshTarget();
        return;
      }
      submitting = true;
      refreshTarget();
      try {
        const result = await api("/api/folders/rename", {
          method: "POST",
          body: { path: folderPath, newPath }
        });
        closeModal();
        expandExplorerForPath(`${newPath}/_`);
        await refreshDocs();
        renderSidebar();
        const outcome = result.result ?? {};
        const needsReport = Boolean(outcome.linkRepair?.conflicts?.length || outcome.linkRepair?.hiddenConflicts || outcome.linkRepair?.error);
        if (needsReport) openMoveResultDialog("文件夹已移动", outcome, "已移动");
        else toast(`已移动 ${outcome.movedDocuments ?? 0} 篇文档。`, "success");
      } catch (error) {
        if (error.payload?.error?.code === "FOLDER_OPERATION_RECOVERY_REQUIRED") {
          closeModal();
          await refreshDocs();
          toast(error.message, "error");
        } else {
          errorBox.hidden = false;
          errorBox.textContent = error.message;
        }
      } finally {
        submitting = false;
        refreshTarget();
      }
    });
  }

  async function openMoveDocDialog(docId) {
    if (!hasCapability("docs:write")) {
      toast("当前身份没有移动文档权限。", "error");
      return;
    }
    let doc;
    try {
      doc = await api(`/api/docs/${encodeURIComponent(docId)}`);
    } catch (error) {
      toast(error.message, "error");
      return;
    }
    const relative = relativeDocPath(doc.path);
    const parentPath = folderOfPath(relative);
    const fileName = baseName(relative);
    openModal(
      "重命名 / 移动文档",
      `<form id="move-doc-form" novalidate>
        <div class="form-grid">
          <label class="field"><span>位置</span><select id="move-doc-parent">${explorerFolderOptions(parentPath)}</select></label>
          <label class="field"><span>文件名</span><input id="move-doc-name" type="text" value="${escapeHtml(fileName)}" autocomplete="off" required /></label>
          <div class="field full"><span class="field-label">新路径</span><div class="folder-target-preview mono" id="move-doc-target"></div></div>
          <div id="move-doc-hint" class="folder-target-status" role="status"></div>
        </div>
        <div id="move-doc-error" class="notice danger" role="alert" hidden></div>
        <div class="modal-actions">
          <button type="button" class="button secondary" data-close-modal>取消</button>
          <button type="submit" class="button" id="move-doc-submit">移动文档</button>
        </div>
      </form>`
    );
    const targetPreview = $("#move-doc-target");
    const hint = $("#move-doc-hint");
    const submitButton = $("#move-doc-submit");
    let submitting = false;
    const computeTarget = () => {
      const parent = $("#move-doc-parent").value;
      let name = $("#move-doc-name").value.trim();
      if (name && !name.toLowerCase().endsWith(".md")) name += ".md";
      return parent ? `${parent}/${name}` : name;
    };
    const refreshTarget = () => {
      if (!targetPreview.isConnected) return;
      const target = computeTarget();
      const unchanged = !target || target === relative;
      targetPreview.textContent = target || "—";
      hint.textContent = unchanged ? "位置和文件名未变化" : "";
      submitButton.disabled = submitting || unchanged;
    };
    $("#move-doc-parent").addEventListener("change", refreshTarget);
    $("#move-doc-name").addEventListener("input", refreshTarget);
    refreshTarget();
    $("#move-doc-name").focus();
    $("#move-doc-name").select();
    $("#move-doc-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const errorBox = $("#move-doc-error");
      errorBox.hidden = true;
      const newPath = computeTarget();
      if (!newPath || newPath === relative) {
        refreshTarget();
        return;
      }
      submitting = true;
      refreshTarget();
      try {
        const renamed = await api(`/api/docs/${encodeURIComponent(doc.docId)}/rename`, {
          method: "POST",
          body: { baseRevision: doc.revision, path: newPath }
        });
        closeModal();
        expandExplorerForPath(newPath);
        await refreshDocs({ remountGraph: false });
        renderSidebar();
        const repair = renamed.linkRepair;
        if (repair?.conflicts?.length || repair?.hiddenConflicts || repair?.error) {
          openMoveResultDialog("文档已移动", { linkRepair: repair }, "已移动并保留稳定 ID");
        } else {
          toast("已移动，稳定 ID 不变。", "success");
        }
        navigator(`doc/${encodeURIComponent(renamed.docId)}`);
      } catch (error) {
        errorBox.hidden = false;
        errorBox.textContent = error.message;
      } finally {
        submitting = false;
        refreshTarget();
      }
    });
  }

  function openRenameDialog(doc) {
    void openMoveDocDialog(doc.docId);
  }

  function openFolderMenu(folderPath) {
    const node = findFolderNode(folderPath);
    if (!node) {
      toast("文件夹已不存在，请刷新。", "error");
      return;
    }
    openModal(
      `文件夹 · ${node.name}`,
      `<div class="explorer-menu">
        <button type="button" data-folder-menu-action="new-doc">${icon("file")}<span>新建文档</span></button>
        <button type="button" data-folder-menu-action="new-folder">${icon("folderPlus")}<span>新建子文件夹</span></button>
        <button type="button" data-folder-menu-action="move-folder">${icon("edit")}<span>重命名 / 移动</span></button>
        ${node.owner ? `<button type="button" class="danger" data-folder-menu-action="delete-folder">${icon("trash")}<span>删除空文件夹</span></button>` : ""}
      </div>`
    );
    $$("[data-folder-menu-action]", modal).forEach((button) => {
      button.addEventListener("click", () => {
        const action = button.dataset.folderMenuAction;
        closeModal();
        if (action === "new-doc") openNewDocDialog({ folderPath });
        else if (action === "new-folder") openNewFolderDialog(folderPath);
        else if (action === "move-folder") openFolderMoveDialog(folderPath);
        else if (action === "delete-folder") void deleteEmptyFolder(node);
      });
    });
    $(".explorer-menu button", modal)?.focus();
  }

  function openDocMenu(docId) {
    const summary = state.docMap.get(docId);
    if (!summary) {
      toast("文档已不存在，请刷新。", "error");
      return;
    }
    openModal(
      `文档 · ${summary.title}`,
      `<div class="explorer-menu">
        <button type="button" data-doc-menu-action="move-doc">${icon("edit")}<span>重命名 / 移动</span></button>
        <button type="button" class="danger" data-doc-menu-action="delete-doc">${icon("trash")}<span>删除文档</span></button>
      </div>`
    );
    $$("[data-doc-menu-action]", modal).forEach((button) => {
      button.addEventListener("click", () => {
        const action = button.dataset.docMenuAction;
        closeModal();
        if (action === "move-doc") void openMoveDocDialog(docId);
        else if (action === "delete-doc") void deleteDocument(summary);
      });
    });
    $(".explorer-menu button", modal)?.focus();
  }

  async function deleteEmptyFolder(node) {
    const confirmed = await askConfirm(
      "删除空文件夹？",
      `仅当「${node.name}」为空时才会删除；不会递归删除文档或子文件夹。`,
      "删除空文件夹",
      true
    );
    if (!confirmed) return;
    try {
      await api("/api/folders", { method: "DELETE", body: { path: node.path } });
      state.explorerExpanded.delete(node.path);
      persistExplorerExpanded();
      toast("已删除空文件夹。", "success");
      await refreshDocs();
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function runFolderRecovery(operationId, action) {
    if (state.folderRecoveryBusy) return;
    state.folderRecoveryBusy = true;
    renderExplorerRecovery();
    try {
      await api(`/api/folders/operations/${encodeURIComponent(operationId)}/${action}`, { method: "POST", body: {} });
      toast(action === "resume" ? "恢复操作已完成。" : "文件夹操作已回滚。", "success");
    } catch (error) {
      toast(error.message, "error");
    } finally {
      state.folderRecoveryBusy = false;
      await refreshDocs().catch((error) => toast(error.message, "error"));
    }
  }

  async function handleExplorerAction(button) {
    const action = button.dataset.explorerAction;
    const folderPath = button.dataset.folderPath ?? "";
    const docId = button.dataset.docId ?? "";
    if (action === "folder-new-doc") openNewDocDialog({ folderPath });
    else if (action === "folder-menu") openFolderMenu(folderPath);
    else if (action === "doc-menu") openDocMenu(docId);
    else if (action === "folder-resume") await runFolderRecovery(button.dataset.operationId ?? "", "resume");
    else if (action === "folder-rollback") await runFolderRecovery(button.dataset.operationId ?? "", "rollback");
  }

  async function deleteDocument(doc) {
    const confirmed = await askConfirm(
      "删除这篇文档？",
      `删除「${doc.title}」？引用它的已发布 AI 知识会立即撤回，历史快照不再可读。`,
      "删除并立即撤回",
      true
    );
    if (!confirmed) return;
    try {
      const result = await api(`/api/docs/${encodeURIComponent(doc.docId)}`, {
        method: "DELETE",
        body: { baseRevision: doc.revision }
      });
      toast(`已删除；自动撤回 ${result.revokedItemIds?.length ?? 0} 条已发布知识。`, "success");
      await refreshDocs();
      navigator("library");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function itemCard(item) {
    const freshnessClass = item.freshness === "fresh" ? "" : " warn";
    return `<article class="result-card">
      <div class="result-title-row">
        <span class="chip ${item.freshness === "fresh" ? "teal" : "warn"}">${escapeHtml(item.freshness)}</span>
        <h2>${escapeHtml(item.title)}</h2>
        <span class="chip">${escapeHtml(item.kind)}</span>
      </div>
      <p class="result-statement">${escapeHtml(item.statement)}</p>
      <div class="chip-row">
        <span class="chip">v${item.currentVersion}</span>
        <span class="chip">${escapeHtml(item.key)}</span>
        ${Object.entries(item.appliesTo ?? {}).map(([key, value]) => `<span class="chip accent">${escapeHtml(key)}=${escapeHtml(value)}</span>`).join("")}
      </div>
      <ul class="evidence-list">
        ${(item.evidence ?? []).map((evidence) => `<li class="evidence ${evidence.sourceState === "current" ? "current" : "warn"}">
          <span class="chip ${evidence.sourceState === "current" ? "teal" : "warn"}">${escapeHtml(evidence.sourceState)}</span>
          r${evidence.revision} · ${escapeHtml(evidence.excerpt)}
          <br /><code>${escapeHtml(evidence.locator)}</code>
          <button type="button" class="attachment-link" data-source-locator="${escapeHtml(evidence.locator)}">查看原文 r${evidence.revision}</button>
        </li>`).join("")}
      </ul>
      <div class="result-actions">
        <button type="button" class="button secondary small" data-open-item="${escapeHtml(item.itemId)}">查看详情</button>
      </div>
    </article>`;
  }

  function attachResultButtons(container = document) {
    $$("[data-open-item]", container).forEach((button) => {
      if (button.dataset.bound === "1") return;
      button.dataset.bound = "1";
      button.addEventListener("click", async () => {
        try {
          showJsonDialog(`知识项 · ${button.dataset.openItem}`, await api(`/api/items/${encodeURIComponent(button.dataset.openItem)}`));
        } catch (error) {
          toast(error.message, "error");
        }
      });
    });
    $$("[data-source-locator]", container).forEach((button) => {
      if (button.dataset.bound === "1") return;
      button.dataset.bound = "1";
      button.addEventListener("click", async () => {
        try {
          const locator = await api(`/api/source-locator?locator=${encodeURIComponent(button.dataset.sourceLocator)}`);
          toast(`原文：${locator.path} · 第 ${locator.lineStart}-${locator.lineEnd} 行`);
          navigator(`doc/${encodeURIComponent(locator.docId)}/rev/${locator.revision}`);
        } catch (error) {
          toast(error.message, "error");
        }
      });
    });
  }

  function renderLibraryHome() {
    hideContext();
    state.currentDoc = null;
    state.currentDocForContext = null;
    state.oldRevision = null;
    updateNav();
    const docs = [...state.docs].sort((a, b) => a.path.localeCompare(b.path, "zh-CN"));
    const recent = state.recentIds.map((id) => state.docMap.get(id)).filter(Boolean);
    const main = $("#main");
    main.innerHTML = `
      <header class="page-heading">
        <div><div class="eyebrow">私人知识站</div><h1>知识库</h1></div>
      </header>
      ${recent.length ? `<section class="section-block"><div class="section-title-row"><h2>接着读</h2></div><div class="doc-list">${recent.map((doc) => `<article class="result-card"><div class="result-title-row"><h2>${escapeHtml(doc.title)}</h2><span class="chip">r${doc.revision}</span></div><p class="result-statement">${escapeHtml(doc.path.replace(/^vault\//, ""))}</p><div class="result-actions"><button type="button" class="button secondary small" data-doc-id="${escapeHtml(doc.docId)}">继续阅读</button></div></article>`).join("")}</div></section>` : ""}
      <section class="section-block">
        <div class="section-title-row"><h2>全部可读文档</h2><span class="chip">${docs.length}</span></div>
        ${docs.length ? `<div class="doc-list">${docs.map((doc) => `<article class="result-card"><div class="result-title-row"><h2>${escapeHtml(doc.title)}</h2><span class="chip">${escapeHtml(doc.type)}</span><span class="chip">r${doc.revision}</span></div><p class="result-statement">${escapeHtml(breadcrumbPath(doc.path))}</p><div class="result-actions"><button type="button" class="button secondary small" data-doc-id="${escapeHtml(doc.docId)}">阅读文档</button></div></article>`).join("")}</div>` : `<div class="empty-state"><h2>还没有可读文档</h2>${hasCapability("review:write") ? `<button type="button" class="button secondary small" id="library-sync-btn">同步 FNS</button>` : `<button type="button" class="button secondary small" id="library-refresh-btn">刷新</button>`}</div>`}
        </section>`;
    document.title = "知识库 · CallerWiki Wiki";
    $("#library-sync-btn")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await api("/api/fns/sync", { method: "POST", body: {} });
        await refreshDocs();
        renderLibraryHome();
      } catch (error) {
        button.disabled = false;
        toast(error.message, "error");
      }
    });
    $("#library-refresh-btn")?.addEventListener("click", async () => {
      await refreshDocs();
      renderLibraryHome();
    });
  }

  async function renderSearch(params) {
    hideContext();
    state.currentDoc = null;
    state.currentDocForContext = null;
    state.oldRevision = null;
    updateNav();
    const current = {
      q: params.get("q") ?? "",
      product: params.get("product") ?? "",
      region: params.get("region") ?? "",
      stale: params.get("stale") === "1"
    };
    $("#global-search-input").value = current.q;
    const main = $("#main");
    main.innerHTML = `
      <header class="page-heading"><div><div class="eyebrow">只读查询</div><h1>搜索</h1></div></header>
      <form class="search-form" id="search-form">
        <label class="field search-query"><span>查询</span><input id="search-q" type="search" value="${escapeHtml(current.q)}" placeholder="关键词或别名" /></label>
        <label class="field"><span>product</span><input id="search-product" type="text" value="${escapeHtml(current.product)}" placeholder="aurora" /></label>
        <label class="field"><span>region</span><input id="search-region" type="text" value="${escapeHtml(current.region)}" placeholder="north" /></label>
        <button type="submit" class="button search-submit">搜索</button>
        <div class="checks"><label title="包含 stale / source-missing"><input type="checkbox" id="search-stale" ${current.stale ? "checked" : ""} /> 包含过期项</label></div>
      </form>
      <div class="result-meta" id="search-summary">正在搜索…</div>
      <div class="article-actions" id="search-actions" hidden><button type="button" class="button secondary small" id="context-pack-btn">生成上下文包</button></div>
      <div id="search-results"></div>`;
    $("#search-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const next = new URLSearchParams();
      if ($("#search-q").value.trim()) next.set("q", $("#search-q").value.trim());
      if ($("#search-product").value.trim()) next.set("product", $("#search-product").value.trim());
      if ($("#search-region").value.trim()) next.set("region", $("#search-region").value.trim());
      if ($("#search-stale").checked) next.set("stale", "1");
      navigator(`search${next.toString() ? `?${next}` : ""}`);
    });
    const query = new URLSearchParams();
    if (current.q) query.set("q", current.q);
    if (current.product) query.set("filter.product", current.product);
    if (current.region) query.set("filter.region", current.region);
    if (current.stale) query.set("includeStale", "true");
    try {
      const response = await api(`/api/search?${query}`);
      $("#search-summary").textContent = `命中 ${response.total} · 排除过期 ${response.excludedStaleCount}`;
      $("#search-actions").hidden = false;
      $("#search-results").innerHTML = response.results.length
        ? `<div class="search-results">${response.results.map(itemCard).join("")}</div>`
        : `<div class="empty-state"><h2>没有匹配的当前知识</h2><a class="button secondary small" href="#/search">清空筛选</a></div>`;
      attachResultButtons(main);
      $("#context-pack-btn").addEventListener("click", async () => {
        try {
          showJsonDialog("只读上下文包", await api(`/api/context-pack?${query}`));
        } catch (error) {
          toast(error.message, "error");
        }
      });
    } catch (error) {
      $("#search-summary").textContent = "";
      renderError(error, () => void renderSearch(params));
    }
    document.title = "搜索 · CallerWiki Wiki";
  }

  async function renderAI(params) {
    hideContext();
    state.currentDoc = null;
    state.currentDocForContext = null;
    state.oldRevision = null;
    updateNav();
    const stale = params.get("stale") === "1";
    const main = $("#main");
    main.innerHTML = `
      <header class="page-heading"><div><div class="eyebrow">发布状态</div><h1>AI 知识</h1></div>
        <a class="button secondary" href="#/ai${stale ? "" : "?stale=1"}">${stale ? "只看当前" : "包含过期"}</a>
      </header>
      <div id="ai-status" class="result-meta">正在读取发布状态…</div>
      <div id="ai-results"></div>`;
    try {
      const response = await api(`/api/search?includeStale=${stale ? "true" : "false"}${stale ? "&q=" : "&q="}`);
      const emptyAction = hasCapability("review:write")
        ? `<a class="button secondary small" href="#/maintenance">去维护中心</a>`
        : `<button type="button" class="button secondary small" id="ai-refresh-btn">刷新</button>`;
      $("#ai-status").innerHTML = `<span class="chip teal">当前 ${response.results.length}</span><span class="chip ${response.excludedStaleCount ? "warn" : ""}">排除过期 ${response.excludedStaleCount}</span>`;
      $("#ai-results").innerHTML = response.results.length
        ? `<div class="search-results">${response.results.map(itemCard).join("")}</div>`
        : `<div class="empty-state"><h2>还没有已发布知识</h2>${emptyAction}</div>`;
      attachResultButtons(main);
      $("#ai-refresh-btn")?.addEventListener("click", () => void renderAI(params));
    } catch (error) {
      renderError(error, () => void renderAI(params));
    }
    document.title = "AI 知识 · CallerWiki Wiki";
  }

  function fnsStatusMarkup(status) {
    if (!status) return `<div class="notice warn">FNS 状态不可用。</div>`;
    const stateLabel = {
      ok: "最近一次成功",
      error: "最近一次失败，已保留上一完整快照",
      syncing: "同步中",
      never: "尚未同步"
    }[status.state] ?? status.state;
    return `<div class="stat-grid">
      <div class="stat"><span>FNS 状态</span><strong>${escapeHtml(stateLabel)}</strong></div>
      <div class="stat"><span>笔记</span><strong>${status.notes ?? 0}</strong><small>附件 ${status.attachments ?? 0}</small></div>
      <div class="stat"><span>最近成功</span><strong class="stat-date">${escapeHtml(formatDate(status.lastSuccessAt))}</strong><small>最近尝试 ${escapeHtml(formatDate(status.lastAttemptAt))}</small></div>
      <div class="stat"><span>自动撤回</span><strong>${status.autoWithdrawn ?? 0}</strong></div>
    </div>
    ${status.state === "error" ? `<div class="notice danger"><strong>${escapeHtml(status.lastError?.code ?? "FNS_SYNC_ERROR")}</strong>：${escapeHtml(status.lastError?.message ?? "同步失败")}。已保留上一完整快照。</div>` : ""}
    ${status.needsRepair?.length ? `<div class="panel-box"><h3>待修复稳定 ID</h3><div class="table-list">${status.needsRepair.map((item) => `<div class="table-row"><div><strong>${escapeHtml(item.path)}</strong><small>${escapeHtml(item.code)}</small></div></div>`).join("")}</div></div>` : ""}`;
  }

  async function renderInbox() {
    hideContext();
    state.currentDoc = null;
    state.currentDocForContext = null;
    state.oldRevision = null;
    updateNav();
    const main = $("#main");
    main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">待处理</div><h1>收件</h1></div></header><div id="inbox-body"><div class="loading-state">正在载入…</div></div>`;
    try {
      const [status, pending] = await Promise.all([
        api("/api/fns/status").catch((error) => ({ error: error.message })),
        hasCapability("review:write") ? api("/api/candidates?status=pending") : Promise.resolve([])
      ]);
      const recent = state.recentIds.map((id) => state.docMap.get(id)).filter(Boolean);
      $("#inbox-body").innerHTML = `
        <section class="section-block"><div class="section-title-row"><h2>来源状态</h2><a class="button secondary small" href="#/maintenance">维护中心</a></div>
          ${status.error ? `<div class="notice warn">${escapeHtml(status.error)}</div>` : fnsStatusMarkup(status)}</section>
        <section class="section-block"><div class="section-title-row"><h2>审核待办</h2>${hasCapability("review:write") ? `<span class="chip ${pending.length ? "warn" : "teal"}">${pending.length} 条待审</span>` : `<span class="chip">只读</span>`}</div>
          ${hasCapability("review:write")
            ? (pending.length ? `<div class="queue-list">${pending.slice(0, 4).map((candidate) => `<article class="result-card"><div class="result-title-row"><span class="chip ${candidate.quarantined ? "danger" : "accent"}">${candidate.quarantined ? "已隔离" : candidate.operation}</span><h2>${escapeHtml(candidate.title)}</h2></div><p class="result-statement">${escapeHtml(candidate.statement)}</p><div class="result-actions"><a class="button secondary small" href="#/maintenance">去审核</a></div></article>`).join("")}</div>` : `<div class="empty-state"><h2>暂无待审候选</h2><a class="button secondary small" href="#/maintenance">编译来源</a></div>`)
            : `<div class="notice">当前身份无审核权限。</div>`}
        </section>
        <section class="section-block"><div class="section-title-row"><h2>最近阅读</h2></div>${recent.length ? `<div class="doc-list">${recent.map((doc) => `<article class="result-card"><div class="result-title-row"><h2>${escapeHtml(doc.title)}</h2><span class="chip">r${doc.revision}</span></div><div class="result-actions"><button class="button secondary small" type="button" data-doc-id="${escapeHtml(doc.docId)}">继续阅读</button></div></article>`).join("")}</div>` : `<div class="empty-inline">暂无阅读记录</div>`}</section>`;
    } catch (error) {
      renderError(error, () => void renderInbox());
      return;
    }
    document.title = "收件 · CallerWiki Wiki";
  }

  function candidateMarkup(candidate) {
    return `<article class="queue-card ${candidate.quarantined ? "quarantined" : ""}">
      <div class="queue-title-row">
        <span class="chip ${candidate.quarantined ? "danger" : candidate.operation === "withdraw" ? "warn" : "accent"}">${candidate.quarantined ? "quarantined" : escapeHtml(candidate.operation)}</span>
        <h3>${escapeHtml(candidate.title)}</h3>
        <span class="chip">${escapeHtml(candidate.kind)}</span>
        <span class="chip">${candidate.engine === "deterministic-mock-v1" ? "mock" : candidate.engine === "caller-mcp-evidence-v1" ? "调用方 MCP" : "AtomicStrata"}</span>
        ${candidate.callerProvenance ? `<span class="chip" title="调用方模型名称不可信，仅作说明">调用方模型（未受信）：${escapeHtml(candidate.callerProvenance.modelName ?? "未声明")}</span>` : ""}
        <span class="chip">v${candidate.proposedVersion}</span>
      </div>
      <p class="result-statement">${escapeHtml(candidate.statement)}</p>
      <div class="result-meta"><span class="mono">itemId=${escapeHtml(candidate.itemId)}</span><span class="mono">key=${escapeHtml(candidate.itemKey)}</span><span>base source ${escapeHtml(JSON.stringify(candidate.baseSourceRevisions))}</span></div>
      <div class="chip-row">${Object.entries(candidate.appliesTo ?? {}).map(([key, value]) => `<span class="chip">${escapeHtml(key)}=${escapeHtml(value)}</span>`).join("")}${candidate.quarantineReasons.map((reason) => `<span class="chip danger">${escapeHtml(reason)}</span>`).join("")}</div>
      ${candidate.evidence?.length ? `<ul class="evidence-list">${candidate.evidence.map((evidence) => `<li class="evidence"><code>${escapeHtml(evidence.locator)}</code><br />${escapeHtml(evidence.quote)}</li>`).join("")}</ul>` : ""}
      ${candidate.status === "pending" ? `<div class="result-actions"><button type="button" class="button secondary small" data-candidate-diff="${escapeHtml(candidate.id)}">查看差异</button><button type="button" class="button secondary small" data-candidate-reject="${escapeHtml(candidate.id)}">拒绝</button><button type="button" class="button small" data-candidate-approve="${escapeHtml(candidate.id)}" ${candidate.quarantined ? "disabled" : ""}>通过并${candidate.operation === "withdraw" ? "撤回" : "发布"}</button></div>
        <div class="queue-reason"><label class="sr-only" for="candidate-reason-${escapeHtml(candidate.id)}">审核原因</label><input id="candidate-reason-${escapeHtml(candidate.id)}" type="text" placeholder="审核原因（可选）" /></div>` : `<div class="result-meta"><span>状态：${escapeHtml(candidate.status)}</span>${candidate.reason ? `<span>${escapeHtml(candidate.reason)}</span>` : ""}</div>`}
    </article>`;
  }

  async function showCandidateDiff(candidate) {
    let current = null;
    let currentError = "";
    try {
      current = await api(`/api/items/${encodeURIComponent(candidate.itemId)}`);
    } catch (error) {
      currentError = error.message;
    }
    const currentMarkup = current
      ? current.status === "withdrawn"
        ? `<p><span class="chip danger">已撤回</span> v${current.currentVersion} · 旧正文已清空</p>`
        : `<p>${escapeHtml(current.statement)}</p><div class="result-meta"><span class="chip teal">${escapeHtml(current.freshness)}</span><span>v${current.currentVersion}</span><span>${escapeHtml(current.title)}</span></div>`
      : `<p class="empty-inline">${escapeHtml(currentError || "暂无已发布版本")}</p>`;
    openModal(
      "候选差异",
      `<div class="diff-grid">
        <div class="diff-box"><h3>当前已发布版本</h3>${currentMarkup}</div>
        <div class="diff-box"><h3>${candidate.operation === "withdraw" ? "建议撤回" : "建议发布"} · v${candidate.proposedVersion}</h3><p>${escapeHtml(candidate.statement)}</p><div class="result-meta"><span class="chip accent">${escapeHtml(candidate.operation)}</span><span>${escapeHtml(candidate.itemKey)}</span></div><ul class="evidence-list">${candidate.evidence.map((evidence) => `<li class="evidence"><code>${escapeHtml(evidence.locator)}</code><br />${escapeHtml(evidence.quote)}</li>`).join("")}</ul></div>
      </div>
      <details class="help-details"><summary>审核校验</summary><p>通过时会再次校验来源 revision、证据与知识项版本；失效候选会被拒绝。</p></details>`,
      { wide: true }
    );
  }

  function compilerPanelMarkup(status) {
    if (!status) {
      return "";
    }
    if (status.mode === "demo-mock") {
      return `<section class="section-block panel-box"><div class="section-title-row"><h2>真实模型编译</h2><span class="chip">demo · deterministic-mock-v1</span></div>
        <div class="chip-row"><span class="chip">仅 mock</span><span class="chip">不发送来源</span></div></section>`;
    }
    if (!status.available) {
      const callerAvailable = status.callerModelWorkflow?.available === true;
      return `<section class="section-block panel-box"><div class="section-title-row"><h2>真实模型编译</h2><span class="chip danger">服务器编译器未启用</span></div>
        ${callerAvailable ? `<div class="notice teal" id="caller-model-available-status" role="status"><span><strong>调用方模型仍可用，无需服务器模型或 API key</strong> · <code>/mcp</code></span></div>` : ""}
        <details class="help-details"><summary>诊断详情</summary><p>${escapeHtml(status.message)}</p><div class="chip-row">${(status.unavailableReasons ?? []).map((reason) => `<span class="chip danger">${escapeHtml(reason)}</span>`).join("")}</div></details></section>`;
    }
    const consent = status.consent ?? {};
    const active = consent.active === true;
    const approvedKeys = new Set((consent.sources ?? []).map((entry) => `${entry.docId}@${entry.revision}`));
    const eligible = status.eligibleSources ?? [];
    const excluded = (status.excludedSources ?? []).map((entry) => ({ ...entry, reasons: entry.reasons ?? [] }));
    const rows = [
      ...eligible.map((entry) => ({ ...entry, reasons: [] })),
      ...excluded
    ].sort((left, right) => left.docId.localeCompare(right.docId));
    const sourceMarkup = rows.length
      ? `<div class="check-row compiler-source-list">${rows.map((entry) => {
          const usable = entry.reasons.length === 0;
          const key = `${entry.docId}@${entry.revision}`;
          const checked = active && approvedKeys.has(key);
          return `<label class="compiler-source-item"><input type="checkbox" data-compiler-doc="${escapeHtml(entry.docId)}" data-compiler-revision="${entry.revision}" ${checked ? "checked" : ""} ${usable ? "" : "disabled"} />
            <span>${escapeHtml(entry.title)}</span><span class="chip">${escapeHtml(entry.docId)} · r${entry.revision}</span>
            ${entry.reasons.map((reason) => `<span class="chip danger">${escapeHtml(reason)}</span>`).join("")}</label>`;
        }).join("")}</div>`
      : `<div class="empty-inline">暂无可选来源</div>`;
    const stateLabels = {
      active: "已同意本次 revision",
      missing: "尚未同意",
      revoked: "已撤销",
      stale: "来源已变化"
    };
    const consentState = typeof consent.state === "string" ? consent.state : "missing";
    const consentLabel = stateLabels[consentState] ?? consentState;
    const consentDetails = active
      ? `已由 ${escapeHtml(consent.approvedBy)} 于 ${escapeHtml(formatDate(consent.approvedAt))} 同意 ${consent.sourceCount} 篇。`
      : (consent.reasonCodes ?? []).length
        ? `原因：${(consent.reasonCodes ?? []).map((reason) => escapeHtml(reason)).join("、")}`
        : "尚未同意当前来源版本。";
    const run = status.latestRun;
    const runStatusLabels = { running: "运行中", succeeded: "成功", failed: "失败", cancelled: "已取消", "dry-run": "干跑完成" };
    const runStatus = run?.status ? (runStatusLabels[run.status] ?? run.status) : "";
    const runMarkup = run
      ? `<div class="result-meta"><span>最近运行</span><span class="chip">${escapeHtml(runStatus)}</span><span>${escapeHtml(formatDate(run.startedAt))}</span><span>候选 ${Number(run.candidatesCreated ?? 0)} · 隔离 ${Number(run.candidatesQuarantined ?? 0)} · 建议撤回 ${Number(run.withdrawalsProposed ?? 0)}</span>${run.errorCode ? `<span class="chip danger">${escapeHtml(run.errorCode)}</span>` : ""}<span class="mono">${escapeHtml(run.id)}</span></div>`
      : `<div class="empty-inline">暂无运行记录</div>`;
    const dryMarkup = state.compilerDryRun
      ? `<div class="notice">试运行（未调用模型）· 列出 ${Number(state.compilerDryRun.counts?.listed ?? 0)} · 提取 ${Number(state.compilerDryRun.counts?.toExtract ?? 0)} · 变化 ${Number(state.compilerDryRun.counts?.changed ?? 0)}</div>`
      : "";
    return `<section class="section-block panel-box"><div class="section-title-row"><h2>真实模型编译</h2><span class="chip accent">AtomicStrata ${escapeHtml(status.upstreamVersion)}</span></div>
      <div class="result-meta"><span>provider <code>${escapeHtml(status.provider)}</code></span><span>model <code>${escapeHtml(status.model)}</code></span><span>engine <code>${escapeHtml(status.engine)}</code></span></div>
      <div class="result-meta"><span class="chip">全部 ${Number(status.counts?.total ?? 0)}</span><span class="chip teal">可发送 ${Number(status.counts?.eligible ?? 0)}</span><span class="chip warn">排除 ${Number(status.counts?.excluded ?? 0)}</span></div>
      <div class="notice warn">仅发送已勾选的来源 revision；敏感或疑似提示注入来源不会发送。</div>
      ${sourceMarkup}
      <div class="result-meta"><span>同意状态</span><span class="chip ${active ? "teal" : "warn"}">${escapeHtml(consentLabel)}</span><span>${consentDetails}</span></div>
      ${consent.staleSources?.length ? `<div class="notice warn">${consent.staleSources.map((entry) => `<div><code>${escapeHtml(entry.docId)}</code> ${(entry.reasonCodes ?? []).map((reason) => `<span class="chip danger">${escapeHtml(reason)}</span>`).join("")}${entry.currentRevision ? ` <span>当前 r${Number(entry.currentRevision)}</span>` : ""}</div>`).join("")}</div>` : ""}
      <div class="article-actions"><button type="button" class="button small" id="compiler-consent-btn">同意发送所选来源</button><button type="button" class="button secondary small" id="compiler-revoke-btn" ${active ? "" : "disabled"}>撤销出站同意</button><button type="button" class="button secondary small" id="compiler-dry-run-btn" title="不调用模型" ${active ? "" : "disabled"}>试运行</button><button type="button" class="button secondary small" id="compiler-cancel-btn" ${status.running ? "" : "disabled"}>取消编译</button></div>
      ${status.running ? `<p class="notice warn">编译运行中。取消会丢弃临时候选，不会改动已发布知识。</p>` : ""}
      ${dryMarkup}${runMarkup}</section>`;
  }

  async function renderMaintenance() {
    hideContext();
    state.currentDoc = null;
    state.currentDocForContext = null;
    state.oldRevision = null;
    updateNav();
    const main = $("#main");
    main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">审核与同步</div><h1>维护中心</h1></div></header><div class="loading-state">正在载入…</div>`;
    if (!hasCapability("review:write")) {
      main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">权限边界</div><h1>维护中心</h1></div></header><div class="notice warn">当前身份缺少 <code>review:write</code> 权限，请联系所有者授权。</div>`;
      return;
    }
    try {
      const [status, candidates, compilerStatus] = await Promise.all([
        api("/api/fns/status").catch((error) => ({ error: error.message })),
        api(`/api/candidates?status=${encodeURIComponent(state.candidateStatus)}`),
        api("/api/compiler/status")
      ]);
      const legacyMock = compilerStatus.mode === "demo-mock";
      const canCompile = legacyMock || compilerStatus.readyForCompile === true;
      const retryLabel = compilerStatus.latestRun && ["failed", "cancelled"].includes(compilerStatus.latestRun.status) ? "重试编译" : "编译";
      const compileLabel = legacyMock ? "编译（mock）" : compilerStatus.available ? retryLabel : "编译不可用";
      const emptyCompileLabel = legacyMock ? "编译（mock）" : canCompile ? "编译" : "编译不可用";
      const statusOptions = [["pending", "待审"], ["approved", "已通过"], ["rejected", "已拒绝"], ["superseded", "已替代"]];
      main.innerHTML = `
        <header class="page-heading"><div><div class="eyebrow">审核与同步</div><h1>维护中心</h1></div></header>
        <section class="section-block">
          <div class="section-title-row"><h2>来源快照</h2><div class="article-actions"><button type="button" class="button secondary small" id="sync-fns-btn">同步 FNS</button><button type="button" class="button small" id="compile-btn" ${canCompile ? "" : "disabled"}>${escapeHtml(compileLabel)}</button></div></div>
          <div id="maintenance-status">${status.error ? `<div class="notice warn">${escapeHtml(status.error)}</div>` : fnsStatusMarkup(status)}</div>
        </section>
        ${compilerPanelMarkup(compilerStatus)}
        <section class="section-block">
          <div class="section-title-row"><h2>审核队列</h2><label class="inline-select"><span>状态</span><select id="candidate-status" aria-label="候选状态">${statusOptions.map(([name, label]) => `<option value="${name}" ${state.candidateStatus === name ? "selected" : ""}>${label}</option>`).join("")}</select></label></div>
          <div id="candidate-list">${candidates.length ? `<div class="queue-list">${candidates.map(candidateMarkup).join("")}</div>` : `<div class="empty-state"><h2>暂无候选</h2>${state.candidateStatus === "pending" ? `<button type="button" class="button secondary small" id="queue-empty-action" ${canCompile ? "" : "disabled"}>${emptyCompileLabel}</button>` : `<button type="button" class="button secondary small" id="queue-empty-action">查看待审</button>`}</div>`}</div>
        </section>`;
      $("#candidate-status").addEventListener("change", (event) => {
        state.candidateStatus = event.target.value;
        void renderMaintenance();
      });
      $("#queue-empty-action")?.addEventListener("click", () => {
        if (state.candidateStatus === "pending") {
          const compileButton = $("#compile-btn");
          if (compileButton && !compileButton.disabled) compileButton.click();
        } else {
          state.candidateStatus = "pending";
          void renderMaintenance();
        }
      });
      $("#sync-fns-btn").addEventListener("click", async () => {
        try {
          const report = await api("/api/fns/sync", { method: "POST", body: {} });
          toast(`FNS 同步完成：${report.status.notes} 篇，自动撤回 ${report.status.autoWithdrawn} 条。`, "success");
          await refreshDocs();
          await renderMaintenance();
        } catch (error) {
          toast(error.message, "error");
          await renderMaintenance();
        }
      });
      $("#compile-btn").addEventListener("click", async () => {
        const compileButton = $("#compile-btn");
        compileButton.disabled = true;
        compileButton.textContent = "正在编译…";
        const cancelButton = $("#compiler-cancel-btn");
        if (cancelButton) cancelButton.disabled = false;
        try {
          const report = await api("/api/compile", { method: "POST", body: {} });
          const detail = report.candidatesQuarantined !== undefined
            ? `；隔离 ${report.candidatesQuarantined} 个，建议撤回 ${report.withdrawalsProposed ?? 0} 个`
            : "";
          toast(`编译完成：扫描 ${report.scannedSources} 篇，生成 ${report.candidatesCreated} 个候选${detail}。`, "success");
          await refreshDocs();
          state.candidateStatus = "pending";
          state.compilerDryRun = null;
          await renderMaintenance();
        } catch (error) {
          toast(error.message, "error");
          await renderMaintenance();
        }
      });
      $("#compiler-consent-btn")?.addEventListener("click", async () => {
        const sources = $$("[data-compiler-doc]:checked").map((input) => ({
          docId: input.dataset.compilerDoc,
          revision: Number(input.dataset.compilerRevision)
        }));
        if (sources.length === 0) {
          toast("请至少选择一个来源 revision。", "error");
          return;
        }
        try {
          await api("/api/compiler/consent", { method: "POST", body: { sources } });
          state.compilerDryRun = null;
          toast("已同意发送所选来源。", "success");
          await renderMaintenance();
        } catch (error) {
          toast(error.message, "error");
          await renderMaintenance();
        }
      });
      $("#compiler-revoke-btn")?.addEventListener("click", async () => {
        try {
          await api("/api/compiler/consent/revoke", { method: "POST", body: { reason: "reviewer 在维护中心撤销出站同意" } });
          state.compilerDryRun = null;
          toast("已撤销出站同意。", "success");
          await renderMaintenance();
        } catch (error) {
          toast(error.message, "error");
        }
      });
      $("#compiler-dry-run-btn")?.addEventListener("click", async () => {
        try {
          state.compilerDryRun = await api("/api/compiler/dry-run", { method: "POST", body: {} });
          toast("试运行完成（未调用模型）。", "success");
          await renderMaintenance();
        } catch (error) {
          toast(error.message, "error");
          await renderMaintenance();
        }
      });
      $("#compiler-cancel-btn")?.addEventListener("click", async () => {
        try {
          await api("/api/compiler/cancel", { method: "POST", body: {} });
          toast("已请求取消编译。", "success");
        } catch (error) {
          toast(error.message, "error");
        }
      });
      $$("[data-candidate-diff]").forEach((button) => button.addEventListener("click", () => {
        const candidate = candidates.find((entry) => entry.id === button.dataset.candidateDiff);
        if (candidate) void showCandidateDiff(candidate);
      }));
      $$("[data-candidate-approve], [data-candidate-reject]").forEach((button) => button.addEventListener("click", async () => {
        const id = button.dataset.candidateApprove ?? button.dataset.candidateReject;
        const action = button.dataset.candidateApprove ? "approve" : "reject";
        const reason = $(`#candidate-reason-${CSS.escape(id)}`)?.value ?? "";
        button.disabled = true;
        try {
          await api(`/api/candidates/${encodeURIComponent(id)}/${action}`, {
            method: "POST",
            body: { reason }
          });
          toast(action === "approve" ? "候选已通过审核。" : "候选已拒绝。", "success");
          await renderMaintenance();
        } catch (error) {
          toast(error.message, "error");
          button.disabled = false;
        }
      }));
    } catch (error) {
      renderError(error, () => void renderMaintenance());
    }
    document.title = "维护中心 · CallerWiki Wiki";
  }

  function scopeCheckboxes(name, selected = []) {
    return accessScopeChoices().map((scope) => `<label><input type="checkbox" name="${name}" value="${escapeHtml(scope)}" ${selected.includes(scope) ? "checked" : ""} />${escapeHtml(scope)}</label>`).join("");
  }

  function passwordSectionHtml() {
    return `
      <section class="section-block panel-box" id="password-section">
        <h2>修改密码</h2>
        <details class="help-details"><summary>密码要求与会话</summary><p>12–128 位，至少包含三类字符。修改后所有浏览器会话将退出；API/MCP token 不受影响。</p></details>
        <form id="password-change-form" class="inline-form spaced-form">
          <label class="field"><span>当前密码</span><input id="password-current" type="password" autocomplete="current-password" required /></label>
          <label class="field"><span>新密码</span><input id="password-new" type="password" autocomplete="new-password" required /></label>
          <label class="field"><span>确认新密码</span><input id="password-confirm" type="password" autocomplete="new-password" required /></label>
          <label class="field" id="password-factor-field"><span>验证码或恢复码</span><input id="password-factor" type="text" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="6 位验证码 / 恢复码" /></label>
          <button type="submit" class="button small">修改并重新登录</button>
        </form>
        <div id="password-message" class="notice danger" hidden></div>
      </section>`;
  }

  function bindPasswordChange(main) {
    const section = $("#password-section", main);
    if (!section || section.dataset.passwordBound) return;
    section.dataset.passwordBound = "1";
    const message = $("#password-message", section);
    const showError = (error) => {
      message.hidden = false;
      message.textContent = error?.message ?? String(error);
    };
    $("#password-change-form", section).addEventListener("submit", async (event) => {
      event.preventDefault();
      message.hidden = true;
      message.textContent = "";
      const currentPassword = $("#password-current", section).value;
      const newPassword = $("#password-new", section).value;
      const confirmPassword = $("#password-confirm", section).value;
      const factor = $("#password-factor", section).value.trim();
      if (newPassword !== confirmPassword) {
        showError(new Error("两次输入的新密码不一致。"));
        return;
      }
      const submit = $("#password-change-form button[type=submit]", section);
      submit.disabled = true;
      try {
        await api("/api/auth/password/change", {
          method: "POST",
          body: {
            currentPassword,
            newPassword,
            ...(factor ? mfaFactorBody(factor) : {})
          }
        });
        $("#password-current", section).value = "";
        $("#password-new", section).value = "";
        $("#password-confirm", section).value = "";
        $("#password-factor", section).value = "";
        state.session = null;
        state.docs = [];
        state.docMap = new Map();
        state.currentDoc = null;
        state.currentDocForContext = null;
        state.oldRevision = null;
        state.routeToken += 1;
        location.hash = "";
        showLogin("密码已修改。所有浏览器会话已撤销，请使用新密码重新登录。");
      } catch (error) {
        showError(error);
      } finally {
        submit.disabled = false;
      }
    });
  }

  function mfaSectionHtml() {
    return `
      <section class="section-block panel-box" id="mfa-section">
        <h2>双因素认证</h2>
        <details class="help-details"><summary>MFA 与恢复码</summary><p>密钥与恢复码仅显示一次；每个恢复码仅可使用一次。全部丢失需运维执行 <code>auth-mfa-reset</code>。</p><p>启用或停用会退出其他浏览器会话；API/MCP token 不受影响。</p></details>
        <div id="mfa-status" class="chip-row mfa-status" role="status">正在读取…</div>
        <div id="mfa-message" class="notice danger" hidden></div>
        <div id="mfa-begin-wrap" hidden>
          <form id="mfa-begin-form" class="inline-form spaced-form">
            <label class="field"><span>当前密码</span><input id="mfa-begin-password" type="password" autocomplete="current-password" required /></label>
            <button type="submit" class="button small">生成 TOTP 密钥</button>
          </form>
        </div>
        <div id="mfa-confirm-wrap" hidden>
          <form id="mfa-confirm-form" class="inline-form spaced-form">
            <label class="field"><span>验证码</span><input id="mfa-confirm-code" type="text" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" placeholder="6 位验证码" required /></label>
            <button type="submit" class="button small">启用 MFA</button>
          </form>
        </div>
        <div id="mfa-enabled-wrap" hidden>
          <div class="subform-block">
            <h3>重新生成恢复码</h3>
            <form id="mfa-regenerate-form" class="inline-form">
              <label class="field"><span>当前密码</span><input id="mfa-regenerate-password" type="password" autocomplete="current-password" required /></label>
              <label class="field"><span>验证码</span><input id="mfa-regenerate-code" type="text" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" placeholder="6 位验证码" required /></label>
              <button type="submit" class="button small">重新生成</button>
            </form>
          </div>
          <div class="subform-block">
            <h3>停用 MFA</h3>
            <form id="mfa-disable-form" class="inline-form">
              <label class="field"><span>当前密码</span><input id="mfa-disable-password" type="password" autocomplete="current-password" required /></label>
              <label class="field"><span>验证码或恢复码</span><input id="mfa-disable-factor" type="text" autocomplete="one-time-code" spellcheck="false" required /></label>
              <button type="submit" class="button secondary small">停用 MFA</button>
            </form>
          </div>
        </div>
      </section>`;
  }

  function showRecoveryCodesModal(codes) {
    openModal(
      "MFA 恢复码（仅显示一次）",
      `<div class="token-once"><strong>仅显示一次，请立即保存。</strong><br />每个恢复码仅可使用一次；全部丢失需运维执行 <code>auth-mfa-reset</code>。<pre class="code-snippet" id="mfa-recovery-codes">${escapeHtml(codes.join("\n"))}</pre></div>
       <div class="modal-actions"><button type="button" class="button" id="mfa-recovery-copy">复制</button><button type="button" class="button secondary" data-close-modal>我已保存</button></div>`
    );
    $("#mfa-recovery-copy")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(codes.join("\n"));
        toast("恢复码已复制。");
      } catch {
        toast("浏览器不允许自动复制，请手动选中复制。", "error");
      }
    });
  }

  async function renderMfaSettings(main) {
    const section = $("#mfa-section", main);
    if (!section) return;
    const statusBox = $("#mfa-status", section);
    const message = $("#mfa-message", section);
    const beginWrap = $("#mfa-begin-wrap", section);
    const confirmWrap = $("#mfa-confirm-wrap", section);
    const enabledWrap = $("#mfa-enabled-wrap", section);
    const showError = (error) => {
      message.hidden = false;
      message.textContent = error.message;
    };
    const clearError = () => {
      message.hidden = true;
      message.textContent = "";
    };
    if (!section.dataset.mfaBound) {
      section.dataset.mfaBound = "1";
      $("#mfa-begin-form", section).addEventListener("submit", async (event) => {
        event.preventDefault();
        clearError();
        try {
          const result = await api("/api/auth/mfa/totp/begin", {
            method: "POST",
            body: { password: $("#mfa-begin-password", section).value }
          });
          $("#mfa-begin-password", section).value = "";
          openModal(
            "TOTP 密钥（仅显示一次）",
            `<div class="token-once"><strong>仅显示一次。</strong> 添加到验证器后，输入当前 6 位验证码确认。<span class="token-value" id="mfa-secret-value">${escapeHtml(result.secret)}</span><pre class="code-snippet">${escapeHtml(result.otpauthUri)}</pre></div>
             <div class="modal-actions"><button type="button" class="button" id="mfa-secret-copy">复制密钥</button><button type="button" class="button secondary" data-close-modal>我已添加</button></div>`
          );
          $("#mfa-secret-copy")?.addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(result.secret);
              toast("TOTP 密钥已复制。");
            } catch {
              toast("浏览器不允许自动复制，请手动选中复制。", "error");
            }
          });
          await renderMfaSettings(main);
        } catch (error) {
          showError(error);
        }
      });
      $("#mfa-confirm-form", section).addEventListener("submit", async (event) => {
        event.preventDefault();
        clearError();
        try {
          const result = await api("/api/auth/mfa/totp/confirm", {
            method: "POST",
            body: { code: $("#mfa-confirm-code", section).value }
          });
          $("#mfa-confirm-code", section).value = "";
          showRecoveryCodesModal(result.recoveryCodes);
          toast("MFA 已启用。", "success");
          await renderMfaSettings(main);
        } catch (error) {
          showError(error);
        }
      });
      $("#mfa-regenerate-form", section).addEventListener("submit", async (event) => {
        event.preventDefault();
        clearError();
        try {
          const result = await api("/api/auth/mfa/recovery/regenerate", {
            method: "POST",
            body: {
              password: $("#mfa-regenerate-password", section).value,
              code: $("#mfa-regenerate-code", section).value
            }
          });
          $("#mfa-regenerate-password", section).value = "";
          $("#mfa-regenerate-code", section).value = "";
          showRecoveryCodesModal(result.recoveryCodes);
          toast("旧恢复码已全部失效。", "success");
          await renderMfaSettings(main);
        } catch (error) {
          showError(error);
        }
      });
      $("#mfa-disable-form", section).addEventListener("submit", async (event) => {
        event.preventDefault();
        clearError();
        try {
          await api("/api/auth/mfa/disable", {
            method: "POST",
            body: {
              password: $("#mfa-disable-password", section).value,
              ...mfaFactorBody($("#mfa-disable-factor", section).value)
            }
          });
          $("#mfa-disable-password", section).value = "";
          $("#mfa-disable-factor", section).value = "";
          toast("MFA 已停用。", "success");
          await renderMfaSettings(main);
        } catch (error) {
          showError(error);
        }
      });
    }
    try {
      const status = await api("/api/auth/mfa/status");
      statusBox.innerHTML = status.enabled
        ? `<span class="chip teal">已启用</span><span class="chip">恢复码 ${status.recoveryCodesRemaining}</span>`
        : status.pending
          ? `<span class="chip warn">待确认</span>`
          : status.configured
            ? `<span class="chip">未启用</span>`
            : `<span class="chip warn">服务端未配置 MFA 密钥</span>`;
      beginWrap.hidden = status.enabled || !status.configured;
      confirmWrap.hidden = !status.pending || status.enabled;
      enabledWrap.hidden = !status.enabled;
      const factorField = $("#password-factor-field", main);
      if (factorField) factorField.hidden = !status.enabled;
    } catch (error) {
      statusBox.textContent = "无法读取 MFA 状态。";
      showError(error);
    }
  }

  async function renderSettings() {
    hideContext();
    state.currentDoc = null;
    state.currentDocForContext = null;
    state.oldRevision = null;
    updateNav();
    const main = $("#main");
    main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">owner</div><h1>账户与令牌</h1></div></header><div class="loading-state">正在载入…</div>`;
    const ownerSession = hasCapability("owner:manage") && state.session?.kind === "session";
    if (!ownerSession) {
      const canManageMfa = state.session?.kind === "session";
      main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">${canManageMfa ? "个人安全" : "权限边界"}</div><h1>${canManageMfa ? "安全设置" : "账户与令牌"}</h1></div></header>${canManageMfa ? "" : `<div class="notice warn">仅本地登录的 owner 可管理账户与 API token。</div>`}${canManageMfa ? `${passwordSectionHtml()}${mfaSectionHtml()}` : ""}`;
      if (canManageMfa) {
        bindPasswordChange(main);
        await renderMfaSettings(main);
      }
      return;
    }
    try {
      const [users, tokens, mcpInfo] = await Promise.all([api("/api/auth/users"), api("/api/auth/tokens"), api("/api/mcp/info")]);
      const memberCapabilities = ["knowledge:read", "docs:read", "docs:write", "files:read", "review:write"];
      const capabilityOptions = mcpInfo.capabilities.map((entry) => `<label class="capability-option"><input type="checkbox" name="token-cap" value="${escapeHtml(entry.capability)}" ${entry.capability === "knowledge:read" ? "checked" : ""} /><span class="capability-copy"><strong>${escapeHtml(entry.label)}</strong><code>${escapeHtml(entry.capability)}</code></span></label>`).join("");
      const capabilityHelp = mcpInfo.capabilities.map((entry) => `<div><dt><strong>${escapeHtml(entry.label)}</strong> <code>${escapeHtml(entry.capability)}</code></dt><dd>${escapeHtml(entry.summary)}<span class="permission-tools">工具：${escapeHtml((entry.tools ?? []).map((tool) => tool.name ?? tool).join(", ") || "—")}</span></dd></div>`).join("");
      const workflowSteps = (mcpInfo.writerExample?.workflow ?? []).map((step) => `<li>${escapeHtml(step)}</li>`).join("");
      const mcpClientExample = [
        "# Generic Streamable HTTP MCP client example; adapt field names to your client.",
        "{",
        '  "mcpServers": {',
        '    "callerwiki": {',
        '      "type": "http",',
        '      "url": "https://<your-host>/mcp",',
        '      "headers": { "Authorization": "Bearer ${CALLERWIKI_MCP_TOKEN}" }',
        "    }",
        "  }",
        "}",
        "# Keep CALLERWIKI_MCP_TOKEN in the client environment or secret store."
      ].join("\n");
      main.innerHTML = `
        <header class="page-heading"><div><div class="eyebrow">owner</div><h1>账户与令牌</h1></div></header>
        <section class="section-block panel-box"><h2>账户</h2>
          <div class="table-list">${users.map((user) => `<div class="table-row"><div><strong>${escapeHtml(user.displayName)}</strong><small>${escapeHtml(user.username)} · ${escapeHtml(user.role)} · ${escapeHtml(user.scopes.join(", "))}</small></div><div>${user.role === "owner" ? `<span class="chip accent">owner</span>` : `<button type="button" class="button secondary small" data-disable-user="${escapeHtml(user.id)}" data-disabled="${user.disabled ? "true" : "false"}">${user.disabled ? "启用" : "停用"}</button>`}</div></div>`).join("")}</div>
          <form id="create-user-form" class="inline-form spaced-form">
            <label class="field"><span>用户名</span><input id="new-user-name" type="text" autocomplete="off" required /></label>
            <label class="field"><span>显示名</span><input id="new-user-display" type="text" /></label>
            <label class="field"><span>初始密码</span><input id="new-user-password" type="password" autocomplete="new-password" placeholder="至少 12 位" required /></label>
            <div class="field"><span class="field-label">数据范围</span><div class="check-row">${scopeCheckboxes("new-user-scope")}</div></div>
            <div class="field"><span class="field-label">能力</span><div class="check-row">${memberCapabilities.filter((cap) => cap !== "review:write").map((cap) => `<label><input type="checkbox" name="new-user-cap" value="${cap}" checked />${cap}</label>`).join("")}</div></div>
            <button type="submit" class="button small">创建账户</button>
          </form>
          <div id="user-message" class="notice danger" hidden></div>
        </section>
        ${passwordSectionHtml()}
        ${mfaSectionHtml()}
        <section class="section-block panel-box"><h2>API token</h2>
          <div class="table-list">${tokens.length ? tokens.map((token) => `<div class="table-row"><div><strong>${escapeHtml(token.label)}</strong><small>${escapeHtml(token.capabilities.join(", "))} · ${escapeHtml(token.dataScopes.join(", ") || "无数据范围")} · ${token.revokedAt ? "已撤销" : "有效"}</small></div>${token.revokedAt ? `<span class="chip danger">revoked ${escapeHtml(formatDate(token.revokedAt))}</span>` : `<button type="button" class="button secondary small" data-revoke-token="${escapeHtml(token.id)}">撤销</button>`}</div>`).join("") : `<div class="empty-inline">暂无 API token</div>`}</div>
          <form id="issue-token-form" class="inline-form spaced-form">
            <label class="field"><span>标签</span><input id="token-label" type="text" placeholder="MCP 只读客户端" required /></label>
            <div class="field"><span class="field-label">数据范围</span><div class="check-row">${scopeCheckboxes("token-scope", accessScopeChoices().slice(0, 1))}</div></div>
            <div class="field"><span class="field-label">能力</span><div class="capability-options">${capabilityOptions}</div><details class="help-details"><summary>能力与工具说明</summary><dl class="permission-help">${capabilityHelp}</dl></details></div>
            <button type="submit" class="button small">创建 token</button>
          </form>
          <div id="token-message" class="notice danger" hidden></div>
        </section>
        <section class="section-block panel-box" id="caller-mcp-workflow"><h2>调用方 MCP</h2>
          <div class="endpoint-line"><span>端点</span><code>${escapeHtml(location.origin)}/mcp</code></div>
          <div class="notice warn">不要把 token 粘贴到对话、日志或仓库。</div>
          <details class="help-details"><summary>接入步骤</summary><ol class="caller-workflow-steps">${workflowSteps}</ol></details>
          <details><summary>通用 MCP 客户端示例（token 留在外部环境）</summary><pre class="code-snippet">${escapeHtml(mcpClientExample)}</pre></details>
        </section>`;
      $("#create-user-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const box = $("#user-message");
        box.hidden = true;
        try {
          await api("/api/auth/users", {
            method: "POST",
            body: {
              username: $("#new-user-name").value,
              displayName: $("#new-user-display").value,
              password: $("#new-user-password").value,
              dataScopes: $$('input[name="new-user-scope"]:checked', main).map((input) => input.value),
              capabilities: $$('input[name="new-user-cap"]:checked', main).map((input) => input.value)
            }
          });
          toast("账户已创建。", "success");
          await renderSettings();
        } catch (error) {
          box.hidden = false;
          box.textContent = error.message;
        }
      });
      $("#issue-token-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        const box = $("#token-message");
        box.hidden = true;
        try {
          const result = await api("/api/auth/tokens", {
            method: "POST",
            body: {
              label: $("#token-label").value,
              capabilities: $$('input[name="token-cap"]:checked', main).map((input) => input.value),
              dataScopes: $$('input[name="token-scope"]:checked', main).map((input) => input.value)
            }
          });
          await renderSettings();
          openModal(
            "token 已创建（仅显示一次）",
            `<div class="token-once"><strong>仅显示一次，请立即保存。</strong><span class="token-value" id="token-once-value">${escapeHtml(result.token)}</span></div>
             <div class="modal-actions"><button type="button" class="button" id="token-once-copy">复制</button><button type="button" class="button secondary" data-close-modal>我已保存</button></div>`
          );
          $("#token-once-copy").addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(result.token);
              toast("已复制 token。");
            } catch {
              toast("浏览器不允许自动复制，请手动选中并复制。", "error");
            }
          });
        } catch (error) {
          box.hidden = false;
          box.textContent = error.message;
        }
      });
      $$("[data-revoke-token]", main).forEach((button) => button.addEventListener("click", async () => {
        if (!(await askConfirm("撤销 API token？", "撤销后该 token 立即失效。", "撤销 token", true))) return;
        try {
          await api("/api/auth/tokens/revoke", { method: "POST", body: { id: button.dataset.revokeToken } });
          toast("token 已撤销。", "success");
          await renderSettings();
        } catch (error) {
          toast(error.message, "error");
        }
      }));
      $$("[data-disable-user]", main).forEach((button) => button.addEventListener("click", async () => {
        try {
          await api(`/api/auth/users/${encodeURIComponent(button.dataset.disableUser)}/disable`, {
            method: "POST",
            body: { disabled: button.dataset.disabled !== "true" }
          });
          toast("账户状态已更新。", "success");
          await renderSettings();
        } catch (error) {
          toast(error.message, "error");
        }
      }));
      bindPasswordChange(main);
      await renderMfaSettings(main);
    } catch (error) {
      renderError(error, () => void renderSettings());
    }
    document.title = "账户与令牌 · CallerWiki Wiki";
  }

  async function attachmentPreview(button) {
    const docId = button.dataset.docId || state.currentDoc?.docId;
    const sha = button.dataset.attachmentSha;
    const name = button.dataset.attachmentName || "附件";
    if (!docId || !sha) return;
    try {
      const preview = await api(`/api/file?docId=${encodeURIComponent(docId)}&sha=${encodeURIComponent(sha)}`);
      const body = preview.kind === "text"
        ? `<div class="attachment-preview"><p class="result-meta"><span class="chip">${escapeHtml(preview.mime)}</span><span>${preview.size} 字节</span><span class="mono">${escapeHtml(preview.sha256.slice(0, 16))}…</span></p>${preview.notice ? `<div class="notice warn">${escapeHtml(preview.notice)}</div>` : ""}<pre>${escapeHtml(preview.text)}</pre>${preview.truncated ? `<p class="empty-inline">已截断：仅显示前 ${64 * 1024} 字符。</p>` : ""}</div>`
        : `<div class="attachment-preview"><p class="result-meta"><span class="chip">${escapeHtml(preview.mime)}</span><span>${preview.size} 字节</span></p><img src="${escapeHtml(preview.dataUrl)}" alt="${escapeHtml(name)}" /></div>`;
      openModal(`附件预览 · ${name}`, body, { wide: true });
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function renderGraph(parsed) {
    hideContext();
    state.oldRevision = null;
    const currentDocId = state.currentDoc?.docId ?? null;
    state.currentDoc = null;
    state.currentDocForContext = null;
    updateNav();
    document.title = "图谱 · CallerWiki Wiki";
    const main = $("#main");
    main.innerHTML = `<div class="loading-state">正在载入图谱…</div>`;
    const routeToken = ++state.routeToken;
    const token = ++state.graphToken;
    try {
      const module = await import("./graph.js");
      if (token !== state.graphToken || routeToken !== state.routeToken) return;
      const handle = await module.mountGraph({
        container: main,
        query: parsed.query,
        currentDocId,
        capabilities: state.session?.capabilities ?? [],
        docs: state.docs,
        request: (path, options = {}) => api(path, options),
        openDoc: (docId, revision) => {
          if (!docId) return;
          if (revision) navigator(`doc/${encodeURIComponent(docId)}/rev/${encodeURIComponent(String(revision))}`);
          else navigator(`doc/${encodeURIComponent(docId)}`);
        },
        openKnowledge: async (itemId) => {
          try {
            showJsonDialog(`知识项 · ${itemId}`, await api(`/api/items/${encodeURIComponent(itemId)}`));
          } catch (error) {
            toast(error.message, "error");
          }
        }
      });
      if (token !== state.graphToken || routeToken !== state.routeToken) {
        handle.dispose();
        return;
      }
      state.graphHandle = handle;
    } catch (error) {
      if (token !== state.graphToken || routeToken !== state.routeToken) return;
      renderError(error, () => void renderGraph(parsed));
    }
  }

  async function route() {
    if (!state.session) return;
    const parsed = parseRoute();
    state.route = parsed;
    closeDrawers();
    disposeGraph();
    const segments = parsed.segments;
    const name = segments[0] ?? "library";
    if (name === "library") {
      renderLibraryHome();
      return;
    }
    if (name === "doc" && segments.length >= 2) {
      if (segments[2] === "edit") {
        await loadDoc(segments[1], { edit: true });
        return;
      }
      if (segments[2] === "rev" && segments.length >= 4) {
        await loadDoc(segments[1], { revision: Number(segments[3]) });
        return;
      }
      await loadDoc(segments[1]);
      return;
    }
    if (name === "search") {
      await renderSearch(parsed.query);
      return;
    }
    if (name === "ai") {
      await renderAI(parsed.query);
      return;
    }
    if (name === "graph") {
      await renderGraph(parsed);
      return;
    }
    if (name === "inbox") {
      await renderInbox();
      return;
    }
    if (name === "maintenance") {
      await renderMaintenance();
      return;
    }
    if (name === "settings") {
      await renderSettings();
      return;
    }
    renderError(new Error("没有这个页面"), () => navigator("library"));
  }

  async function enterApp(session) {
    state.session = session;
    buildShell();
    try {
      await refreshDocs();
    } catch (error) {
      renderError(error, () => void refreshDocs());
      return;
    }
    if (!location.hash || location.hash === "#/" || location.hash === "#") {
      const first = [...state.docs].sort((a, b) => a.path.localeCompare(b.path, "zh-CN"))[0];
      if (first) {
        location.replace(`#/doc/${encodeURIComponent(first.docId)}`);
      }
    }
    await route();
  }

  async function boot() {
    state.mode = document.body.dataset.mode === "demo" ? "demo" : "production";
    state.demoPrincipal = storeGet("callerwiki.demoPrincipal", document.body.dataset.demoPrincipal || "admin-reviewer");
    setTheme(storeGet("callerwiki.theme", "light"));
    const storedSort = storeGet("callerwiki.explorer.sort", "name-asc");
    state.explorerSort = ["name-asc", "name-desc", "updated"].includes(storedSort) ? storedSort : "name-asc";
    const storedExpanded = storeGet("callerwiki.explorer.expanded", null);
    if (Array.isArray(storedExpanded)) {
      state.explorerExpanded = new Set(storedExpanded.filter((entry) => typeof entry === "string"));
      state.explorerExpandedLoaded = true;
    }
    try {
      const options = state.mode === "demo" ? { headers: { "x-demo-principal": state.demoPrincipal } } : {};
      let response = await fetch("/api/auth/session", options);
      let session = await response.json();
      if (!session.authenticated && state.mode === "demo") {
        state.demoPrincipal = "admin-reviewer";
        storeSet("callerwiki.demoPrincipal", state.demoPrincipal);
        response = await fetch("/api/auth/session", { headers: { "x-demo-principal": state.demoPrincipal } });
        session = await response.json();
      }
      if (!session.authenticated) {
        showLogin();
        return;
      }
      await enterApp(session);
    } catch (error) {
      app.innerHTML = `<div class="error-state"><h2>无法连接 CallerWiki Wiki</h2><p>${escapeHtml(error?.message ?? String(error))}</p><button class="button" type="button" id="boot-reload-button">重新加载</button></div>`;
      document.getElementById("boot-reload-button")?.addEventListener("click", () => location.reload());
    }
  }

  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest("[data-close-modal]")) {
      closeModal();
      return;
    }
    const explorerAction = target.closest("[data-explorer-action]");
    if (explorerAction) {
      void handleExplorerAction(explorerAction);
      return;
    }
    const folderToggle = target.closest("[data-folder-toggle]");
    if (folderToggle) {
      toggleExplorerFolder(folderToggle.dataset.folderToggle ?? "");
      return;
    }
    const docButton = target.closest("[data-doc-id]");
    if (docButton) {
      closeDrawers();
      navigateToDoc(docButton.dataset.docId);
      return;
    }
    const tocButton = target.closest("[data-toc-target]");
    if (tocButton) {
      const heading = document.getElementById(tocButton.dataset.tocTarget);
      if (heading) {
        heading.scrollIntoView({ behavior: "smooth", block: "start" });
        history.replaceState(null, "", location.hash);
      }
      return;
    }
    const attachment = target.closest(".attachment-link");
    if (attachment) {
      void attachmentPreview(attachment);
    }
  });

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const editing = target instanceof HTMLElement &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
    if (event.key === "/" && !editing && !modal.open) {
      event.preventDefault();
      document.getElementById("global-search-input")?.focus();
    }
    if (event.key === "Escape" && !modal.open) {
      closeDrawers();
    }
  });

  window.addEventListener("hashchange", () => {
    if (!state.session) return;
    // Graph view history (focus, depth, filters) is owned by the mounted graph
    // controller; remounting here would discard its camera and worker state.
    if (state.graphHandle && location.hash.startsWith("#/graph")) return;
    void route();
  });
  window.addEventListener("beforeunload", (event) => {
    const textarea = document.getElementById("editor-text");
    if (textarea && textarea.value !== state.editorInitial) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  void boot();
})();
