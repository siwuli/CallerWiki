export function renderAppShell(mode: "production" | "demo"): string {
  return `<!doctype html>
<html lang="zh-CN" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="color-scheme" content="light dark" />
  <meta name="theme-color" content="#f4f0e7" />
  <title>CallerWiki Wiki · 私人知识站</title>
  <link rel="stylesheet" href="/assets/app.css" />
</head>
<body data-mode="${mode}" data-demo-principal="admin-reviewer">
  <a class="skip-link" href="#main">跳到正文</a>
  <div id="app"><div class="boot-screen">正在打开 CallerWiki Wiki…</div></div>
  <div id="toasts" class="toast-region" aria-live="polite" aria-atomic="false"></div>
  <dialog id="modal-dialog" class="modal" aria-labelledby="modal-title"></dialog>
  <script type="module" src="/assets/app.js"></script>
</body>
</html>`;
}

export function renderViewportProofShell(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CallerWiki Wiki · viewport proof</title>
  <link rel="stylesheet" href="/assets/verify.css" />
</head>
<body>
  <iframe id="proof-frame" title="CallerWiki Wiki 响应式验收画框"></iframe>
  <main id="proof-panel">
    <h1>P1 响应式视口证明</h1>
    <p>左侧是真实同源 CallerWiki Wiki。脚本只在合成 demo 中运行，读取该画框内文档的 CSS viewport 与 390/360/320 布局宽度，并验证移动抽屉、上下文抽屉或暗色切换的真实交互。</p>
    <p id="proof-summary" role="status">正在读取视口与布局…</p>
    <pre id="proof-results">正在等待画框里的 CallerWiki Wiki 完成加载…</pre>
  </main>
  <script src="/assets/verify.js"></script>
</body>
</html>`;
}
