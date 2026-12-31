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
    favoriteIds: [],
    recentIds: [],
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
      const finish = (value) => {
        if (settled) return;
        settled = true;
        modal.removeEventListener("close", onClose);
        if (modal.open) modal.close();
        resolve(value);
      };
      const onClose = () => finish(false);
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
            <p>人读文档、AI 知识与审核链分开生活。这里没有公开注册，也不提供演示身份快捷入口；只有已配置的本地账户与显式授权的只读 token。</p>
          </div>
          <div class="login-foot">
            凭据只通过运行期环境或 0600 secret 文件配置。<br />
            当前身份和权限均由服务端验证，页面不可选择或伪造。
          </div>
        </section>
        <section class="login-panel">
          <h2>进入你的知识库</h2>
          <p>使用本地 owner 或已由 owner 创建的账户登录。</p>
          <form id="login-form" novalidate>
            <label class="field"><span>用户名</span><input id="login-username" type="text" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required /></label>
            <label class="field"><span>密码</span><input id="login-password" type="password" name="password" autocomplete="current-password" required /></label>
            <div id="login-error" class="notice danger" role="alert" ${message ? "" : "hidden"}>${escapeHtml(message)}</div>
            <button class="button full-width" type="submit" id="login-submit">登录</button>
          </form>
          <p class="login-foot">首次引导：在服务器运行 <code>auth-bootstrap</code>，从环境变量或受限 secret 文件读取密码。没有默认密码。</p>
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
            <p>该账户已启用 TOTP 双因素认证。密码校验通过后仍不会创建会话，必须再提交当前验证器验证码或一个尚未使用的恢复码。</p>
          </div>
          <div class="login-foot">
            验证码每 30 秒更新一次，不能重复使用。<br />
            恢复码独立于验证器，每个只能使用一次。
          </div>
        </section>
        <section class="login-panel">
          <h2>双因素验证</h2>
          <p>输入 6 位 TOTP 验证码；如果验证器不可用，改填一个恢复码。</p>
          <form id="mfa-login-form" novalidate>
            <label class="field"><span>验证码或恢复码</span><input id="mfa-login-factor" type="text" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="6 位验证码 或 XXXX-XXXX-XXXX-XXXX" required /></label>
            <div id="mfa-login-error" class="notice danger" role="alert" hidden></div>
            <button class="button full-width" type="submit" id="mfa-login-submit">验证并登录</button>
          </form>
          <button class="button secondary full-width mt-6" type="button" id="mfa-login-back">返回密码登录</button>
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

  function buildSidebarTree(docs) {
    const root = { name: "", children: new Map(), docs: [] };
    for (const doc of docs) {
      let relative = doc.path.replace(/^vault\//, "");
      if (relative.startsWith("notes/")) relative = relative.slice("notes/".length);
      const parts = relative.split("/");
      parts.pop();
      let node = root;
      for (const part of parts) {
        if (!node.children.has(part)) {
          node.children.set(part, { name: part, children: new Map(), docs: [] });
        }
        node = node.children.get(part);
      }
      node.docs.push(doc);
    }
    return root;
  }

  function renderTreeNode(node, depth, activeDocId) {
    const folders = [...node.children.values()].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    let html = "";
    for (const folder of folders) {
      html += `<details class="tree-group" ${depth < 2 ? "open" : ""}>
        <summary>${escapeHtml(folder.name)}</summary>
        <div class="tree-children">${renderTreeNode(folder, depth + 1, activeDocId)}</div>
      </details>`;
    }
    for (const doc of [...node.docs].sort((a, b) => a.title.localeCompare(b.title, "zh-CN"))) {
      html += `<button type="button" class="tree-doc ${doc.docId === activeDocId ? "active" : ""}" data-doc-id="${escapeHtml(doc.docId)}">${escapeHtml(doc.title)}</button>`;
    }
    return html;
  }

  function docLinkList(ids, emptyText) {
    const docs = ids.map((id) => state.docMap.get(id)).filter(Boolean);
    if (docs.length === 0) return `<div class="hint">${escapeHtml(emptyText)}</div>`;
    return `<div class="mini-doc-list">${docs.map((doc) =>
      `<button type="button" class="tree-doc ${doc.docId === state.currentDoc?.docId ? "active" : ""}" data-doc-id="${escapeHtml(doc.docId)}">${escapeHtml(doc.title)}</button>`
    ).join("")}</div>`;
  }

  function renderSidebar() {
    const tree = $("#sidebar-tree");
    if (!tree) return;
    tree.innerHTML = renderTreeNode(buildSidebarTree(state.docs), 0, state.currentDoc?.docId ?? "");
    const recent = $("#sidebar-recent");
    if (recent) recent.innerHTML = docLinkList(state.recentIds, "还没有阅读记录");
    const favorites = $("#sidebar-favs");
    if (favorites) favorites.innerHTML = docLinkList(state.favoriteIds, "用文档右上角的星标收藏");
    const count = $("#doc-count");
    if (count) count.textContent = String(state.docs.length);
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
      ${state.mode === "demo" ? `<label class="demo-picker">演示身份（仅 loopback + 合成数据）
        <select id="demo-identity">
          ${["alpha-reader", "beta-reader", "gamma-reader", "admin-reviewer"].map((id) => `<option value="${id}" ${id === state.demoPrincipal ? "selected" : ""}>${id}</option>`).join("")}
        </select>
      </label>` : ""}
      <div class="side-actions">
        <button type="button" class="button secondary small" id="side-theme-toggle">切换主题</button>
        <button type="button" class="button secondary small" id="side-logout">退出当前会话</button>
        ${state.mode === "demo" ? `<span class="chip warn">合成演示，不是正式认证</span>` : ""}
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
      link.classList.toggle("active", link.dataset.nav === active);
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
            <input id="global-search-input" type="search" placeholder="搜索文档或 AI 知识…" autocomplete="off" />
            <span class="keycap" aria-hidden="true">/</span>
          </form>
          <button type="button" class="button new-doc-button" id="new-doc-btn" title="新建文档">
            <span class="new-doc-wide">新文档</span><span class="new-doc-compact" aria-hidden="true">＋</span>
          </button>
          <button type="button" class="button secondary context-toggle" id="context-toggle">详情</button>
          <button type="button" class="icon-button theme-toggle" id="theme-toggle" aria-label="切换主题">◐</button>
        </div>
      </header>
      <div class="workspace">
        <aside class="sidebar" id="sidebar" aria-label="知识空间导航">
          <section class="side-section">
            <div class="side-heading">知识空间</div>
            <a class="side-link" data-nav="library" href="#/library"><span>⌂ 全部文档</span><span class="count" id="doc-count">0</span></a>
            <div id="sidebar-tree"></div>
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
            <a class="side-link" data-nav="ai" href="#/ai"><span>✦ AI 知识</span></a>
            <a class="side-link" data-nav="inbox" href="#/inbox"><span>◫ 收件</span></a>
            <a class="side-link" data-nav="maintenance" href="#/maintenance"><span>⌁ 维护中心</span></a>
          </section>
          <div class="side-foot" id="side-user"></div>
        </aside>
        <main class="main" id="main" tabindex="-1"><div class="loading-state">正在打开知识库…</div></main>
        <aside class="context-panel" id="context-panel" aria-label="文档属性与修订"></aside>
      </div>
      <button type="button" class="scrim" id="scrim" aria-label="收起侧栏"></button>
      <nav class="mobile-bottom" aria-label="移动端主导航">
        <a data-nav="library" href="#/library"><span aria-hidden="true">▤</span><span>知识库</span></a>
        <a data-nav="search" href="#/search"><span aria-hidden="true">⌕</span><span>搜索</span></a>
        <a data-nav="inbox" href="#/inbox"><span aria-hidden="true">◫</span><span>收件</span></a>
        <a data-nav="maintenance" href="#/maintenance"><span aria-hidden="true">⌁</span><span>维护</span></a>
      </nav>`;
    setTheme(storeGet("callerwiki.theme", "light"));
    updateUserRegion();
    const newButton = $("#new-doc-btn");
    if (!hasCapability("docs:write")) {
      newButton.hidden = true;
    }
    newButton.addEventListener("click", openNewDocDialog);
    $("#global-search").addEventListener("submit", (event) => {
      event.preventDefault();
      const query = $("#global-search-input").value.trim();
      navigator(`search?q=${encodeURIComponent(query)}`);
    });
    $("#open-nav").addEventListener("click", () => {
      document.body.classList.remove("context-open");
      document.body.classList.toggle("nav-open");
    });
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

  async function refreshDocs() {
    state.docs = await api("/api/docs");
    state.docMap = new Map(state.docs.map((doc) => [doc.docId, doc]));
    state.favoriteIds = storeGet("callerwiki.favorites", []).filter((id) => state.docMap.has(id));
    state.recentIds = storeGet("callerwiki.recent", []).filter((id) => state.docMap.has(id));
    renderSidebar();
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
    const contextDoc = state.currentDocForContext ?? doc;
    const isFavorite = state.favoriteIds.includes(doc.docId);
    const folder = breadcrumbPath(doc.path);
    const attrs = doc.appliesTo ?? {};
    const currentRevision = contextDoc?.revision ?? doc.revision;
    const oldBanner = oldRevision
      ? `<div class="old-banner history-banner"><span>正在阅读历史快照 <strong>r${doc.revision}</strong>；当前版本为 r${currentRevision}。历史不会回退成为当前知识。</span><button type="button" class="button secondary small" id="back-current">回到当前版本</button></div>`
      : "";
    const actions = oldRevision
      ? ""
      : `<div class="article-actions">
          ${hasCapability("docs:write") ? `<button type="button" class="button secondary small" id="edit-doc-btn">编辑</button>` : ""}
          <button type="button" class="button secondary small" id="favorite-doc-btn" aria-pressed="${isFavorite ? "true" : "false"}">${isFavorite ? "★ 已收藏" : "☆ 收藏"}</button>
          <button type="button" class="button secondary small mobile-context-button" id="mobile-context-btn">属性 · 附件</button>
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
      <div><dt>附件（受保护预览）</dt><dd>${attachments.length
        ? attachments.map((file) => `<button type="button" class="attachment-link" data-attachment-sha="${escapeHtml(file.sha256)}" data-attachment-name="${escapeHtml(file.name)}" data-doc-id="${escapeHtml(doc.docId)}">${escapeHtml(file.name)} · ${Math.ceil(file.size / 1024)} KB</button>`).join("<br />")
        : `<span class="hint">当前版本没有附件引用</span>`}</dd></div>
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
        <h2>文档上下文</h2>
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
          : `<div class="hint">${empty}</div>`}</div>`;
      body.innerHTML = `
        ${renderGroup("链接到本文", doc.backlinks ?? [], "没有可读文档链接到本文")}
        ${renderGroup("本文链接到", doc.outlinks ?? [], "本文没有已解析的 Wiki 链接")}
        <p class="context-note">引用只显示当前主体有权读取的文档；未解析、未授权与已删除文档不会出现在这里。</p>`;
    };
    const showHistory = async () => {
      body.innerHTML = `<div class="loading-state">正在读取修订…</div>`;
      try {
        const revisions = await api(`/api/docs/${encodeURIComponent(doc.docId)}/history`);
        body.innerHTML = `<p class="context-note">所有修订只是只读快照；历史发布值不会进入当前搜索、上下文包或 MCP 资源。</p>
          <div class="ref-list">${revisions.map((entry) =>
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
          <div class="eyebrow">编辑 Markdown · 稳定 ID ${escapeHtml(doc.docId)}</div>
          <h1>${escapeHtml(doc.title)}</h1>
        </div>
        <div class="editor-toolbar">
          <button type="button" class="button secondary small" id="editor-cancel">取消</button>
          <button type="button" class="button secondary small" id="editor-preview">预览渲染</button>
          <button type="button" class="button small" id="editor-save">保存到 FNS</button>
        </div>
      </div>
      <div class="notice" id="editor-notice">保存必须经过 FNS revision 条件写；失败或冲突时这份草稿不会被服务器覆盖，仍留在当前文本框。</div>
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
      box.innerHTML = `<div class="eyebrow">安全预览</div><div class="markdown-body">${rendered.html}</div>`;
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
    notice.textContent = "正在写入 FNS 并验证完整快照；请勿关闭页面。";
    try {
      const saved = await api(`/api/docs/${encodeURIComponent(doc.docId)}`, {
        method: "PUT",
        body: { baseRevision: state.currentDoc.revision, content: textarea.value }
      });
      state.currentDoc = saved;
      toast("已保存到 FNS 并更新本地快照。", "success");
      navigateToDoc(doc.docId);
    } catch (error) {
      saveButton.disabled = false;
      saveButton.textContent = "保存到 FNS";
      if (error.status === 409) {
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
        <div><strong>保存被 revision 冲突拒绝，未覆盖远端内容。</strong><br />${escapeHtml(error.message)} 你的草稿仍在编辑框中。</div>
      </div>
      ${server
        ? `<div class="conflict-grid">
            <div class="conflict-pane"><h3>你的未保存草稿</h3><pre>${escapeHtml(draft)}</pre></div>
            <div class="conflict-pane"><h3>服务器当前 r${server.revision}</h3><pre>${escapeHtml(server.content)}</pre></div>
          </div>
          <div class="article-actions">
            <button type="button" class="button secondary small" id="conflict-load-server">载入服务器版本（丢弃我的草稿）</button>
            <button type="button" class="button secondary small" id="conflict-keep-draft">保留草稿并继续手动合并</button>
          </div>`
        : `<p class="hint">当前远端版本不可读取或已被删除；草稿保留在编辑框，不会自动重写。</p>`}`;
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

  function openNewDocDialog() {
    if (!hasCapability("docs:write")) {
      toast("当前身份没有新建文档权限。", "error");
      return;
    }
    const scopes = accessScopeChoices();
    openModal(
      "新建自己的文档",
      `<form id="new-doc-form" novalidate>
        <p class="hint">创建会直接写入 FNS（createOnly），然后验证完整快照。只有你确认属于自己且有权访问的范围才能创建；不会覆盖已有路径。</p>
        <div class="form-grid">
          <label class="field full"><span>FNS 路径</span><input id="new-path" type="text" placeholder="notes/个人/新文档.md" value="notes/个人/新文档.md" autocomplete="off" required /><small>中文普通路径可用；不能遍历、不能绝对路径，必须在保留目录之外。</small></label>
          <label class="field"><span>标题</span><input id="new-title" type="text" required /></label>
          <label class="field"><span>类型</span><select id="new-type"><option value="note">note</option><option value="manual">manual</option><option value="reference">reference</option><option value="meeting">meeting</option></select></label>
          <div class="field"><span class="field-label">访问范围</span><div class="check-row">${scopes.map((scope, index) => `<label><input type="checkbox" name="new-access" value="${escapeHtml(scope)}" ${index === 0 ? "checked" : ""} />${escapeHtml(scope)}</label>`).join("")}</div></div>
          <label class="field"><span>适用范围</span><input id="new-applies" type="text" placeholder="product=aurora,region=north" required /><small>每行/逗号分隔 key=value。</small></label>
          <label class="field full"><span>正文（Markdown，不需写 frontmatter）</span><textarea id="new-content" class="editor-draft new-doc-content"># 新文档

</textarea></label>
        </div>
        <label class="check-row"><input type="checkbox" id="new-confirm" /><span>我确认：这是我自己确认的新文档，且访问范围属于我有权的范围。</span></label>
        <div id="new-doc-error" class="notice danger" role="alert" hidden></div>
        <div class="modal-actions">
          <button type="button" class="button secondary" data-close-modal>取消</button>
          <button type="submit" class="button" id="new-doc-submit">创建并写入 FNS</button>
        </div>
      </form>`,
      { wide: true }
    );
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
            path: $("#new-path").value,
            title: $("#new-title").value,
            type: $("#new-type").value,
            access,
            appliesTo: applies,
            content: $("#new-content").value,
            confirmOwn: $("#new-confirm").checked
          }
        });
        closeModal();
        toast("新文档已写入 FNS，稳定 ID 已随 frontmatter 保存。", "success");
        await refreshDocs();
        navigator(`doc/${encodeURIComponent(created.docId)}`);
      } catch (error) {
        errorBox.hidden = false;
        errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
  }

  function openRenameDialog(doc) {
    openModal(
      "更改文档路径",
      `<form id="rename-form" novalidate>
        <p class="hint">改名会调用 FNS 条件改名接口并带当前 revision。稳定 ID 写在 Markdown frontmatter 中，不随路径或 FNS 内部 ID 改变。</p>
        <label class="field"><span>新的 FNS 相对路径</span><input id="rename-path" type="text" value="${escapeHtml(doc.path.replace(/^vault\//, ""))}" autocomplete="off" required /></label>
        <div id="rename-error" class="notice danger" role="alert" hidden></div>
        <div class="modal-actions">
          <button type="button" class="button secondary" data-close-modal>取消</button>
          <button type="submit" class="button" id="rename-submit">确认改名</button>
        </div>
      </form>`
    );
    $("#rename-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = $("#rename-submit");
      const errorBox = $("#rename-error");
      submit.disabled = true;
      errorBox.hidden = true;
      try {
        const renamed = await api(`/api/docs/${encodeURIComponent(doc.docId)}/rename`, {
          method: "POST",
          body: { baseRevision: doc.revision, path: $("#rename-path").value }
        });
        closeModal();
        toast("文档路径已改名，稳定 ID 保持不变。", "success");
        await refreshDocs();
        navigator(`doc/${encodeURIComponent(renamed.docId)}`);
      } catch (error) {
        errorBox.hidden = false;
        errorBox.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
  }

  async function deleteDocument(doc) {
    const confirmed = await askConfirm(
      "删除这篇文档？",
      `将通过 FNS 条件删除「${doc.title}」，引用它的已发布 AI 知识会立即自动撤回并留下墓碑。历史快照仍保留作审计，但不再可读。`,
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
        <button type="button" class="button secondary small" data-open-item="${escapeHtml(item.itemId)}">精确取项</button>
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
        <div><div class="eyebrow">私人知识站</div><h1>知识库</h1><p>从左侧目录进入阅读；正文、属性、引用、修订与审核各自分开。共有 ${docs.length} 篇当前可读文档。</p></div>
        ${hasCapability("docs:write") ? `<button type="button" class="button" id="library-new-doc">＋ 新建自己的文档</button>` : ""}
      </header>
      ${recent.length ? `<section class="section-block"><div class="section-title-row"><h2>接着读</h2></div><div class="doc-list">${recent.map((doc) => `<article class="result-card"><div class="result-title-row"><h2>${escapeHtml(doc.title)}</h2><span class="chip">r${doc.revision}</span></div><p class="result-statement">${escapeHtml(doc.path.replace(/^vault\//, ""))}</p><div class="result-actions"><button type="button" class="button secondary small" data-doc-id="${escapeHtml(doc.docId)}">继续阅读</button></div></article>`).join("")}</div></section>` : ""}
      <section class="section-block">
        <div class="section-title-row"><h2>全部可读文档</h2><span class="hint">按路径分组</span></div>
        ${docs.length ? `<div class="doc-list">${docs.map((doc) => `<article class="result-card"><div class="result-title-row"><h2>${escapeHtml(doc.title)}</h2><span class="chip">${escapeHtml(doc.type)}</span><span class="chip">r${doc.revision}</span></div><p class="result-statement">${escapeHtml(breadcrumbPath(doc.path))}</p><div class="result-actions"><button type="button" class="button secondary small" data-doc-id="${escapeHtml(doc.docId)}">阅读文档</button></div></article>`).join("")}</div>` : `<div class="empty-state"><h2>还没有可读文档</h2><p>完成 FNS 同步后，具有合法稳定 ID 与 scope 的 Markdown 会出现在这里。</p></div>`}
      </section>`;
    document.title = "知识库 · CallerWiki Wiki";
    $("#library-new-doc")?.addEventListener("click", openNewDocDialog);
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
      <header class="page-heading"><div><div class="eyebrow">只读查询</div><h1>搜索</h1><p>确定性中文短词/别名与精确 appliesTo 过滤。结果只来自已审核当前项；原文链接会带你回到对应 Markdown 快照。</p></div></header>
      <form class="search-form" id="search-form">
        <label class="field search-query"><span>查询</span><input id="search-q" type="search" value="${escapeHtml(current.q)}" placeholder="如：默认端口、发布流程、aurora.gateway.default-port" /></label>
        <label class="field"><span>product</span><input id="search-product" type="text" value="${escapeHtml(current.product)}" placeholder="aurora" /></label>
        <label class="field"><span>region</span><input id="search-region" type="text" value="${escapeHtml(current.region)}" placeholder="north" /></label>
        <button type="submit" class="button search-submit">搜索</button>
        <div class="checks"><label><input type="checkbox" id="search-stale" ${current.stale ? "checked" : ""} /> 显式包含 stale / source-missing</label><span class="hint">空查询将按当前权限列出所有已发布项。</span></div>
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
      $("#search-summary").textContent = `命中 ${response.total} 项；因 stale/source-missing 排除 ${response.excludedStaleCount} 项。`;
      $("#search-actions").hidden = false;
      $("#search-results").innerHTML = response.results.length
        ? `<div class="search-results">${response.results.map(itemCard).join("")}</div>`
        : `<div class="empty-state"><h2>没有匹配的当前知识</h2><p>可以换一个中文短词、精确别名，或调整适用范围。旧版本与已撤回内容不会作为当前结果回退。</p></div>`;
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
      <header class="page-heading"><div><div class="eyebrow">发布状态</div><h1>AI 知识</h1><p>这里只展示已通过审核并发布的当前条目。证据、适用范围、版本与时效状态都来自真实只读 API；stale 条目默认不进入结果。</p></div>
        <a class="button secondary" href="#/ai${stale ? "" : "?stale=1"}">${stale ? "只看 fresh" : "诊断 stale"}</a>
      </header>
      <div id="ai-status" class="result-meta">正在读取发布状态…</div>
      <div id="ai-results"></div>`;
    try {
      const response = await api(`/api/search?includeStale=${stale ? "true" : "false"}${stale ? "&q=" : "&q="}`);
      $("#ai-status").innerHTML = `<span class="chip teal">当前显示 ${response.results.length}</span><span class="chip ${response.excludedStaleCount ? "warn" : ""}">默认排除 stale ${response.excludedStaleCount}</span><span class="chip">只读 · 无写入按钮</span>`;
      $("#ai-results").innerHTML = response.results.length
        ? `<div class="search-results">${response.results.map(itemCard).join("")}</div>`
        : `<div class="empty-state"><h2>还没有已发布知识</h2><p>维护中心完成编译与人工审核后，当前事实、关系和手册会出现在这里。候选、隔离内容与历史发布值不会出现。</p></div>`;
      attachResultButtons(main);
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
      <div class="stat"><span>FNS 状态</span><strong>${escapeHtml(stateLabel)}</strong><small>仅显示内部状态；不展示 URL 或 token</small></div>
      <div class="stat"><span>当前快照笔记</span><strong>${status.notes ?? 0}</strong><small>${status.attachments ?? 0} 个受保护附件</small></div>
      <div class="stat"><span>最近成功</span><strong class="stat-date">${escapeHtml(formatDate(status.lastSuccessAt))}</strong><small>最近尝试 ${escapeHtml(formatDate(status.lastAttemptAt))}</small></div>
      <div class="stat"><span>自动撤回</span><strong>${status.autoWithdrawn ?? 0}</strong><small>删除/降权时立即失效</small></div>
    </div>
    ${status.state === "error" ? `<div class="notice danger"><strong>${escapeHtml(status.lastError?.code ?? "FNS_SYNC_ERROR")}</strong>：${escapeHtml(status.lastError?.message ?? "同步失败")}。旧快照仍是当前可确认的来源，不会把部分页当删除。</div>` : ""}
    ${status.needsRepair?.length ? `<div class="panel-box"><h3>待修复稳定 ID</h3><div class="table-list">${status.needsRepair.map((item) => `<div class="table-row"><div><strong>${escapeHtml(item.path)}</strong><small>${escapeHtml(item.code)}</small></div></div>`).join("")}</div></div>` : ""}`;
  }

  async function renderInbox() {
    hideContext();
    state.currentDoc = null;
    state.currentDocForContext = null;
    state.oldRevision = null;
    updateNav();
    const main = $("#main");
    main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">收件</div><h1>待处理与最近状态</h1><p>这里把需要你关注的审核待办、来源一致性与最近阅读集中在一起；不把编辑、搜索、审核堆到同一个页面。</p></div></header><div id="inbox-body"><div class="loading-state">正在整理收件…</div></div>`;
    try {
      const [status, pending] = await Promise.all([
        api("/api/fns/status").catch((error) => ({ error: error.message })),
        hasCapability("review:write") ? api("/api/candidates?status=pending") : Promise.resolve([])
      ]);
      const recent = state.recentIds.map((id) => state.docMap.get(id)).filter(Boolean);
      $("#inbox-body").innerHTML = `
        <section class="section-block"><div class="section-title-row"><h2>来源状态</h2><a class="button secondary small" href="#/maintenance">进入维护中心</a></div>
          ${status.error ? `<div class="notice warn">${escapeHtml(status.error)}</div>` : fnsStatusMarkup(status)}</section>
        <section class="section-block"><div class="section-title-row"><h2>审核待办</h2>${hasCapability("review:write") ? `<span class="chip ${pending.length ? "warn" : "teal"}">${pending.length} 条 pending</span>` : `<span class="chip">当前身份只看收件</span>`}</div>
          ${hasCapability("review:write")
            ? (pending.length ? `<div class="queue-list">${pending.slice(0, 4).map((candidate) => `<article class="result-card"><div class="result-title-row"><span class="chip ${candidate.quarantined ? "danger" : "accent"}">${candidate.quarantined ? "已隔离" : candidate.operation}</span><h2>${escapeHtml(candidate.title)}</h2></div><p class="result-statement">${escapeHtml(candidate.statement)}</p><div class="result-actions"><a class="button secondary small" href="#/maintenance">去审核</a></div></article>`).join("")}</div>` : `<div class="empty-state"><h2>没有待审候选</h2><p>在维护中心编译来源后，候选会在这里提醒。</p></div>`)
            : `<div class="notice">当前身份没有 review:write 权限；这里只显示来源状态和最近阅读，不提供审核按钮。</div>`}
        </section>
        <section class="section-block"><div class="section-title-row"><h2>最近阅读</h2></div>${recent.length ? `<div class="doc-list">${recent.map((doc) => `<article class="result-card"><div class="result-title-row"><h2>${escapeHtml(doc.title)}</h2><span class="chip">r${doc.revision}</span></div><div class="result-actions"><button class="button secondary small" type="button" data-doc-id="${escapeHtml(doc.docId)}">继续阅读</button></div></article>`).join("")}</div>` : `<div class="hint">还没有阅读记录。</div>`}</section>`;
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
        <div class="queue-reason"><label class="sr-only" for="candidate-reason-${escapeHtml(candidate.id)}">审核原因</label><input id="candidate-reason-${escapeHtml(candidate.id)}" type="text" placeholder="审核原因（建议填写；通过/拒绝前人工复核证据）" /></div>` : `<div class="result-meta"><span>状态：${escapeHtml(candidate.status)}</span>${candidate.reason ? `<span>${escapeHtml(candidate.reason)}</span>` : ""}</div>`}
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
        ? `<p><span class="chip danger">withdrawn</span> v${current.currentVersion} · 旧正文已清空（只保留墓碑）</p>`
        : `<p>${escapeHtml(current.statement)}</p><div class="result-meta"><span class="chip teal">${escapeHtml(current.freshness)}</span><span>v${current.currentVersion}</span><span>${escapeHtml(current.title)}</span></div>`
      : `<p class="hint">${escapeHtml(currentError || "当前没有已发布版本（新知识项）")}</p>`;
    openModal(
      "候选差异与人工审核依据",
      `<div class="diff-grid">
        <div class="diff-box"><h3>当前已发布版本</h3>${currentMarkup}</div>
        <div class="diff-box"><h3>${candidate.operation === "withdraw" ? "建议撤回" : "建议发布"} · v${candidate.proposedVersion}</h3><p>${escapeHtml(candidate.statement)}</p><div class="result-meta"><span class="chip accent">${escapeHtml(candidate.operation)}</span><span>${escapeHtml(candidate.itemKey)}</span></div><ul class="evidence-list">${candidate.evidence.map((evidence) => `<li class="evidence"><code>${escapeHtml(evidence.locator)}</code><br />${escapeHtml(evidence.quote)}</li>`).join("")}</ul></div>
      </div>
      <p class="context-note">通过前服务端会再次核对当前源 revision、证据行/哈希与知识项版本；版本已变化或来源被隔离的候选会被拒绝。</p>`,
      { wide: true }
    );
  }

  function compilerPanelMarkup(status) {
    if (!status) {
      return "";
    }
    if (status.mode === "demo-mock") {
      return `<section class="section-block panel-box"><div class="section-title-row"><h2>真实模型编译</h2><span class="chip">demo · deterministic-mock-v1</span></div>
        <p class="hint">当前为本地合成 demo。编译按钮只运行确定性 mock，不调用模型，也不会向外发送任何来源；真实 AtomicStrata 编译器未配置。</p></section>`;
    }
    if (!status.available) {
      const callerAvailable = status.callerModelWorkflow?.available === true;
      return `<section class="section-block panel-box"><div class="section-title-row"><h2>服务器模型编译（可选）</h2><span class="chip danger">服务器编译器未启用</span></div>
        <p>${escapeHtml(status.message)}</p>
        <div class="chip-row">${(status.unavailableReasons ?? []).map((reason) => `<span class="chip danger">${escapeHtml(reason)}</span>`).join("")}</div>
        ${callerAvailable ? `<div class="notice teal" id="caller-model-available-status" role="status"><strong>调用方模型仍可用，无需服务器模型或 API key。</strong> 任意兼容的 MCP 客户端都可以连接私有 <code>/mcp</code>，使用客户端自己的模型完成查询、条件写源、提案和独立审核；服务器不会调用模型或读取客户端模型凭据。</div>` : ""}
        <p class="hint">服务器编译器未安装或未配置时不会回退到 mock，也没有可用的服务器编译按钮；人工审核队列和调用方 MCP 流程照常可用。</p></section>`;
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
      : `<p class="hint">当前没有可选的已同步来源。</p>`;
    const stateLabels = {
      active: "已同意本次 revision",
      missing: "尚未同意",
      revoked: "已撤销",
      stale: "来源已变化，需要重新确认"
    };
    const consentState = typeof consent.state === "string" ? consent.state : "missing";
    const consentLabel = stateLabels[consentState] ?? consentState;
    const consentDetails = active
      ? `已由 ${escapeHtml(consent.approvedBy)} 于 ${escapeHtml(formatDate(consent.approvedAt))} 同意 ${consent.sourceCount} 篇。`
      : (consent.reasonCodes ?? []).length
        ? `原因：${(consent.reasonCodes ?? []).map((reason) => escapeHtml(reason)).join("、")}`
        : "未给出当前 provider/model 与来源 revision 的出站同意。";
    const run = status.latestRun;
    const runStatusLabels = { running: "运行中", succeeded: "成功", failed: "失败", cancelled: "已取消", "dry-run": "干跑完成" };
    const runStatus = run?.status ? (runStatusLabels[run.status] ?? run.status) : "";
    const runMarkup = run
      ? `<div class="result-meta"><span>最近运行</span><span class="chip">${escapeHtml(runStatus)}</span><span>${escapeHtml(formatDate(run.startedAt))}</span><span>候选 ${Number(run.candidatesCreated ?? 0)} · 隔离 ${Number(run.candidatesQuarantined ?? 0)} · 建议撤回 ${Number(run.withdrawalsProposed ?? 0)}</span>${run.errorCode ? `<span class="chip danger">${escapeHtml(run.errorCode)}</span>` : ""}<span class="mono">${escapeHtml(run.id)}</span></div>`
      : `<p class="hint">还没有真实编译运行记录。</p>`;
    const dryMarkup = state.compilerDryRun
      ? `<div class="notice">干跑计划（未调用模型）：listed ${Number(state.compilerDryRun.counts?.listed ?? 0)} · toExtract ${Number(state.compilerDryRun.counts?.toExtract ?? 0)} · changed ${Number(state.compilerDryRun.counts?.changed ?? 0)}</div>`
      : "";
    return `<section class="section-block panel-box"><div class="section-title-row"><h2>真实模型编译</h2><span class="chip accent">AtomicStrata ${escapeHtml(status.upstreamVersion)}</span></div>
      <p>${escapeHtml(status.message)}</p>
      <div class="result-meta"><span>provider <code>${escapeHtml(status.provider)}</code></span><span>model <code>${escapeHtml(status.model)}</code></span><span>engine <code>${escapeHtml(status.engine)}</code></span></div>
      <p class="hint">出站资格：共 ${Number(status.counts?.total ?? 0)} 篇，可发送 ${Number(status.counts?.eligible ?? 0)} 篇，排除 ${Number(status.counts?.excluded ?? 0)} 篇。只发送下面明确勾选的来源 revision；敏感内容或疑似提示注入的来源不会发送，也不显示其正文。</p>
      ${sourceMarkup}
      <div class="result-meta"><span>同意状态</span><span class="chip ${active ? "teal" : "warn"}">${escapeHtml(consentLabel)}</span><span>${consentDetails}</span></div>
      ${consent.staleSources?.length ? `<div class="notice warn">${consent.staleSources.map((entry) => `<div><code>${escapeHtml(entry.docId)}</code> ${(entry.reasonCodes ?? []).map((reason) => `<span class="chip danger">${escapeHtml(reason)}</span>`).join("")}${entry.currentRevision ? ` <span>当前 r${Number(entry.currentRevision)}</span>` : ""}</div>`).join("")}</div>` : ""}
      <div class="article-actions"><button type="button" class="button small" id="compiler-consent-btn">确认并发送所选 revision</button><button type="button" class="button secondary small" id="compiler-revoke-btn" ${active ? "" : "disabled"}>撤销出站同意</button><button type="button" class="button secondary small" id="compiler-dry-run-btn" ${active ? "" : "disabled"}>干跑检查（不调用模型）</button><button type="button" class="button secondary small" id="compiler-cancel-btn" ${status.running ? "" : "disabled"}>取消当前编译</button></div>
      ${status.running ? `<p class="notice warn">真实编译正在运行。取消会停止子进程并丢弃临时候选；不会改动已发布知识。</p>` : ""}
      ${dryMarkup}${runMarkup}</section>`;
  }

  async function renderMaintenance() {
    hideContext();
    state.currentDoc = null;
    state.currentDocForContext = null;
    state.oldRevision = null;
    updateNav();
    const main = $("#main");
    main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">人机边界</div><h1>维护中心</h1><p>来源同步、编译候选、人工审核与撤回都在这里完成。候选不是已发布知识，审核前不会出现在 AI 页面或 MCP。</p></div></header><div class="loading-state">正在载入维护队列…</div>`;
    if (!hasCapability("review:write")) {
      main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">权限边界</div><h1>维护中心</h1></div></header><div class="notice warn">当前身份缺少 <code>review:write</code>。这里不显示任何可用的审核、编译或撤回按钮；所有者可在设置中显式授予权限。</div>`;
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
      const retryLabel = compilerStatus.latestRun && ["failed", "cancelled"].includes(compilerStatus.latestRun.status) ? "重试真实编译" : "编译并生成候选（真实模型）";
      const compileLabel = legacyMock ? "编译并生成候选（demo mock）" : compilerStatus.available ? retryLabel : "服务器编译不可用（调用方模型可用）";
      main.innerHTML = `
        <header class="page-heading"><div><div class="eyebrow">人机边界</div><h1>维护中心</h1><p>来源同步、编译候选、人工审核与撤回都在这里完成。候选不是已发布知识，审核前不会出现在 AI 页面或 MCP。</p></div></header>
        <section class="section-block">
          <div class="section-title-row"><h2>来源快照</h2><div class="article-actions"><button type="button" class="button secondary small" id="sync-fns-btn">重新同步 FNS</button><button type="button" class="button small" id="compile-btn" ${canCompile ? "" : "disabled"}>${escapeHtml(compileLabel)}</button></div></div>
          <div id="maintenance-status">${status.error ? `<div class="notice warn">${escapeHtml(status.error)}</div>` : fnsStatusMarkup(status)}</div>
        </section>
        ${compilerPanelMarkup(compilerStatus)}
        <section class="section-block">
          <div class="section-title-row"><h2>审核队列</h2><label class="hint">状态 <select id="candidate-status">${["pending", "approved", "rejected", "superseded"].map((name) => `<option value="${name}" ${state.candidateStatus === name ? "selected" : ""}>${name}</option>`).join("")}</select></label></div>
          <div id="candidate-list">${candidates.length ? `<div class="queue-list">${candidates.map(candidateMarkup).join("")}</div>` : `<div class="empty-state"><h2>这个状态没有候选</h2><p>${state.candidateStatus === "pending" ? "同步来源并点击“编译并生成候选”。" : "切换上面的状态查看其他历史候选。"}</p></div>`}</div>
        </section>`;
      $("#candidate-status").addEventListener("change", (event) => {
        state.candidateStatus = event.target.value;
        void renderMaintenance();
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
          toast("请先明确勾选要发送到真实模型的来源 revision。", "error");
          return;
        }
        try {
          await api("/api/compiler/consent", { method: "POST", body: { sources } });
          state.compilerDryRun = null;
          toast("已记录本次 revision 的出站同意；仅这些来源会发给配置的模型端点。", "success");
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
          toast("已撤销出站同意；后续真实编译不会发送来源。", "success");
          await renderMaintenance();
        } catch (error) {
          toast(error.message, "error");
        }
      });
      $("#compiler-dry-run-btn")?.addEventListener("click", async () => {
        try {
          state.compilerDryRun = await api("/api/compiler/dry-run", { method: "POST", body: {} });
          toast("干跑完成：未调用模型，只读取上游计划计数。", "success");
          await renderMaintenance();
        } catch (error) {
          toast(error.message, "error");
          await renderMaintenance();
        }
      });
      $("#compiler-cancel-btn")?.addEventListener("click", async () => {
        try {
          await api("/api/compiler/cancel", { method: "POST", body: {} });
          toast("已请求取消当前编译；临时结果不会发布。", "success");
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
          toast(action === "approve" ? "候选已通过审核；当前只读结果已按新版本更新。" : "候选已拒绝。", "success");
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
        <h2>修改登录密码</h2>
        <p class="hint">需要当前密码；已启用 MFA 时还必须输入当前 6 位验证码或一个未使用的恢复码。成功后所有浏览器会话立即撤销，请用新密码重新登录。独立 API/MCP token 不受影响，除非另行撤销。</p>
        <form id="password-change-form" class="inline-form spaced-form">
          <label class="field"><span>当前密码</span><input id="password-current" type="password" autocomplete="current-password" required /></label>
          <label class="field"><span>新密码（12-128 位，至少三类字符）</span><input id="password-new" type="password" autocomplete="new-password" required /></label>
          <label class="field"><span>确认新密码</span><input id="password-confirm" type="password" autocomplete="new-password" required /></label>
          <label class="field"><span>当前验证码或恢复码（已启用 MFA 时必填）</span><input id="password-factor" type="text" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="6 位验证码 或 XXXX-XXXX-XXXX-XXXX" /></label>
          <button type="submit" class="button small">修改密码并重新登录</button>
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
        <h2>双因素认证（可选 TOTP）</h2>
        <p class="hint">为本地浏览器登录增加 TOTP。密码通过后只会得到 5 分钟的一次性挑战，必须再提交当前验证码或恢复码才会创建会话；API token 不经过浏览器登录，不会被停用。TOTP 密钥与恢复码只在生成时显示一次，服务端仅保存加密 seed 与恢复码哈希。</p>
        <div id="mfa-status" class="hint">正在读取 MFA 状态…</div>
        <div id="mfa-message" class="notice danger" hidden></div>
        <div id="mfa-begin-wrap" hidden>
          <form id="mfa-begin-form" class="inline-form spaced-form">
            <label class="field"><span>当前密码</span><input id="mfa-begin-password" type="password" autocomplete="current-password" required /></label>
            <button type="submit" class="button small">生成 TOTP 密钥</button>
          </form>
        </div>
        <div id="mfa-confirm-wrap" hidden>
          <form id="mfa-confirm-form" class="inline-form spaced-form">
            <label class="field"><span>确认 6 位验证码</span><input id="mfa-confirm-code" type="text" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" required /></label>
            <button type="submit" class="button small">确认并启用 MFA</button>
          </form>
        </div>
        <div id="mfa-enabled-wrap" hidden>
          <form id="mfa-regenerate-form" class="inline-form spaced-form">
            <label class="field"><span>当前密码</span><input id="mfa-regenerate-password" type="password" autocomplete="current-password" required /></label>
            <label class="field"><span>当前 6 位验证码</span><input id="mfa-regenerate-code" type="text" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" required /></label>
            <button type="submit" class="button small">重新生成恢复码</button>
          </form>
          <form id="mfa-disable-form" class="inline-form spaced-form">
            <label class="field"><span>当前密码</span><input id="mfa-disable-password" type="password" autocomplete="current-password" required /></label>
            <label class="field"><span>验证码或恢复码</span><input id="mfa-disable-factor" type="text" autocomplete="one-time-code" spellcheck="false" required /></label>
            <button type="submit" class="button secondary small">停用 MFA</button>
          </form>
        </div>
      </section>`;
  }

  function showRecoveryCodesModal(codes) {
    openModal(
      "MFA 恢复码（仅显示一次）",
      `<div class="token-once">请立刻保存这些独立恢复码。每个恢复码只能使用一次；丢失验证器且没有恢复码时，只能由有服务器文件访问权的运维执行 <code>auth-mfa-reset</code>（仍需账户密码）。<pre class="code-snippet" id="mfa-recovery-codes">${escapeHtml(codes.join("\n"))}</pre></div>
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
            `<div class="token-once">在验证器应用中添加以下密钥，或使用 otpauth URI。密钥只显示一次，不会保存到浏览器。生成后还必须输入当前 6 位验证码确认，MFA 才会启用。<span class="token-value" id="mfa-secret-value">${escapeHtml(result.secret)}</span><pre class="code-snippet">${escapeHtml(result.otpauthUri)}</pre></div>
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
          toast("MFA 已启用；已有其它会话已撤销。", "success");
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
          toast("MFA 已停用；其它会话已撤销，下一次登录仅需密码。", "success");
          await renderMfaSettings(main);
        } catch (error) {
          showError(error);
        }
      });
    }
    try {
      const status = await api("/api/auth/mfa/status");
      statusBox.textContent = status.enabled
        ? `已启用 · 剩余恢复码 ${status.recoveryCodesRemaining} 个`
        : status.pending
          ? "已生成待确认密钥；请输入验证器当前 6 位验证码完成启用。"
          : status.configured
            ? "未启用（opt-in）"
            : "服务端尚未配置 MFA 密钥；当前密码登录仍可用，但无法注册 TOTP。";
      beginWrap.hidden = status.enabled || !status.configured;
      confirmWrap.hidden = !status.pending || status.enabled;
      enabledWrap.hidden = !status.enabled;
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
    main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">owner</div><h1>账户与令牌</h1><p>本地 owner 管理人类账户与独立 API token。token 只在创建时返回一次，存储只保留不可逆哈希；公开注册不存在。</p></div></header><div class="loading-state">正在读取账户与 token…</div>`;
    const ownerSession = hasCapability("owner:manage") && state.session?.kind === "session";
    if (!ownerSession) {
      const canManageMfa = state.session?.kind === "session";
      main.innerHTML = `<header class="page-heading"><div><div class="eyebrow">${canManageMfa ? "个人安全" : "权限边界"}</div><h1>${canManageMfa ? "安全设置" : "账户与令牌"}</h1></div></header>${canManageMfa ? "" : `<div class="notice warn">只有本地登录的 owner 会话可以管理账户和 API token。只读 MCP token 不能进入这个页面或调用这些接口。</div>`}${canManageMfa ? `${passwordSectionHtml()}${mfaSectionHtml()}` : ""}`;
      if (canManageMfa) {
        bindPasswordChange(main);
        await renderMfaSettings(main);
      }
      return;
    }
    try {
      const [users, tokens, mcpInfo] = await Promise.all([api("/api/auth/users"), api("/api/auth/tokens"), api("/api/mcp/info")]);
      const memberCapabilities = ["knowledge:read", "docs:read", "docs:write", "files:read", "review:write"];
      const capabilityOptions = mcpInfo.capabilities.map((entry) => `<label class="capability-option"><input type="checkbox" name="token-cap" value="${escapeHtml(entry.capability)}" ${entry.capability === "knowledge:read" ? "checked" : ""} /><span class="capability-copy"><strong>${escapeHtml(entry.label)}</strong> <code>${escapeHtml(entry.capability)}</code><small>${escapeHtml(entry.summary)}</small><small>工具：${escapeHtml((entry.tools ?? []).map((tool) => tool.name ?? tool).join(", ") || "—")}</small></span></label>`).join("");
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
        <header class="page-heading"><div><div class="eyebrow">owner</div><h1>账户与令牌</h1><p>本地 owner 管理人类账户与独立 API token。token 只在创建时返回一次，存储只保留不可逆哈希；公开注册不存在。</p></div></header>
        <section class="section-block panel-box"><h2>账户</h2>
          <div class="table-list">${users.map((user) => `<div class="table-row"><div><strong>${escapeHtml(user.displayName)}</strong><small>${escapeHtml(user.username)} · ${escapeHtml(user.role)} · ${escapeHtml(user.scopes.join(", "))}</small></div><div>${user.role === "owner" ? `<span class="chip accent">owner</span>` : `<button type="button" class="button secondary small" data-disable-user="${escapeHtml(user.id)}" data-disabled="${user.disabled ? "true" : "false"}">${user.disabled ? "启用" : "停用"}</button>`}</div></div>`).join("")}</div>
          <form id="create-user-form" class="inline-form spaced-form">
            <label class="field"><span>用户名</span><input id="new-user-name" type="text" autocomplete="off" required /></label>
            <label class="field"><span>显示名</span><input id="new-user-display" type="text" /></label>
            <label class="field"><span>初始密码（至少 12 位）</span><input id="new-user-password" type="password" autocomplete="new-password" required /></label>
            <div class="field"><span class="field-label">数据范围</span><div class="check-row">${scopeCheckboxes("new-user-scope")}</div></div>
            <div class="field"><span class="field-label">能力</span><div class="check-row">${memberCapabilities.filter((cap) => cap !== "review:write").map((cap) => `<label><input type="checkbox" name="new-user-cap" value="${cap}" checked />${cap}</label>`).join("")}</div></div>
            <button type="submit" class="button small">创建本地账户</button>
          </form>
          <div id="user-message" class="notice danger" hidden></div>
        </section>
        ${passwordSectionHtml()}
        ${mfaSectionHtml()}
        <section class="section-block panel-box"><h2>API token</h2>
          <p class="hint">独立 token 有显式 capabilities 与数据 scopes。默认只读 <code>knowledge:read</code>；需要作者、提案或独立审核时分别签发最小 token，不要把多种能力默认合并。每个 token 的撤销立即生效，撤销后下一次 MCP 请求即 401。</p>
          <div class="table-list">${tokens.length ? tokens.map((token) => `<div class="table-row"><div><strong>${escapeHtml(token.label)}</strong><small>${escapeHtml(token.capabilities.join(", "))} · ${escapeHtml(token.dataScopes.join(", ") || "无数据范围")} · ${token.revokedAt ? "已撤销" : "有效"}</small></div>${token.revokedAt ? `<span class="chip danger">revoked ${escapeHtml(formatDate(token.revokedAt))}</span>` : `<button type="button" class="button secondary small" data-revoke-token="${escapeHtml(token.id)}">撤销</button>`}</div>`).join("") : `<div class="hint">还没有独立 API token。</div>`}</div>
          <form id="issue-token-form" class="inline-form spaced-form">
            <label class="field"><span>标签</span><input id="token-label" type="text" placeholder="如：MCP 只读客户端" required /></label>
            <div class="field"><span class="field-label">数据范围</span><div class="check-row">${scopeCheckboxes("token-scope", accessScopeChoices().slice(0, 1))}</div></div>
            <div class="field"><span class="field-label">能力（完整权限与工具说明）</span><div class="capability-options">${capabilityOptions}</div></div>
            <button type="submit" class="button small">创建 token</button>
          </form>
          <div id="token-message" class="notice danger" hidden></div>
        </section>
        <section class="section-block panel-box" id="caller-mcp-workflow"><h2>调用方模型维护（无需服务器模型）</h2>
          <p class="hint">远端 MCP 端点：<code>${escapeHtml(location.origin)}/mcp</code>（私有网络/TLS 反代后），HTTP 请求头 <code>Authorization: Bearer &lt;你保存的 callerwiki_pat_ token&gt;</code>。客户端模型自己读取源、写作/提案与审核所需的内容；服务器不调用额外 LLM，不读取你的模型凭据。服务器侧真实编译器仍可选且未配置不影响此流程。</p>
          <ol class="caller-workflow-steps">${workflowSteps}</ol>
          <p class="hint">不要使用 cookie、URL <code>?token=</code>、demo 身份头；不要把 token 粘贴到对话、日志或提交到仓库。本页只在签发时显示一次 token，之后只显示哈希存储记录。</p>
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
          toast("本地账户已创建。请通过自己的登录入口使用，不会公开注册。", "success");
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
            `<div class="token-once">请立刻保存到你的客户端运行环境或 secret 文件管理工具。服务器不保存原始 token，离开后无法再次查看。<span class="token-value" id="token-once-value">${escapeHtml(result.token)}</span></div>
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
        if (!(await askConfirm("撤销 API token？", "撤销后该 token 立即失效；已发出的旧请求结果不会再作为当前授权依据。", "撤销 token", true))) return;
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
          toast("账户状态已更新；已有会话将在下次请求时重新验证。", "success");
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
        ? `<div class="attachment-preview"><p class="result-meta"><span class="chip">${escapeHtml(preview.mime)}</span><span>${preview.size} 字节</span><span class="mono">${escapeHtml(preview.sha256.slice(0, 16))}…</span></p>${preview.notice ? `<div class="notice warn">${escapeHtml(preview.notice)}</div>` : ""}<pre>${escapeHtml(preview.text)}</pre>${preview.truncated ? `<p class="hint">仅显示前 ${64 * 1024} 字符。</p>` : ""}</div>`
        : `<div class="attachment-preview"><p class="result-meta"><span class="chip">${escapeHtml(preview.mime)}</span><span>${preview.size} 字节</span></p><img src="${escapeHtml(preview.dataUrl)}" alt="${escapeHtml(name)}" /></div>`;
      openModal(`附件预览 · ${name}`, body, { wide: true });
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function route() {
    if (!state.session) return;
    const parsed = parseRoute();
    state.route = parsed;
    closeDrawers();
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
    if (state.session) void route();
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
