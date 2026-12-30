(() => {
  "use strict";
  const params = new URLSearchParams(location.search);
  const width = Math.min(1600, Math.max(300, Number(params.get("w") || 390)));
  const height = Math.min(1600, Math.max(400, Number(params.get("h") || 844)));
  const route = params.get("route") || "doc/doc-aurora-gateway";
  const action = params.get("action") || "";
  const frame = document.getElementById("proof-frame");
  const panel = document.getElementById("proof-panel");
  const output = document.getElementById("proof-results");
  const summary = document.getElementById("proof-summary");
  frame.style.width = `${width}px`;
  frame.style.height = `${height}px`;
  panel.style.left = `${width + 24}px`;
  panel.style.width = `calc(100vw - ${width + 40}px)`;
  frame.src = `/#/${route}`;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function rectOf(element) {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return {
      x: Math.round(rect.x * 10) / 10,
      y: Math.round(rect.y * 10) / 10,
      width: Math.round(rect.width * 10) / 10,
      height: Math.round(rect.height * 10) / 10,
      right: Math.round(rect.right * 10) / 10
    };
  }

  async function waitForReady() {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        const doc = frame.contentDocument;
        const win = frame.contentWindow;
        if (doc && doc.readyState === "complete" && doc.querySelector("#main") && !doc.querySelector("#main > .loading-state")) {
          if (route.startsWith("inbox") || route.startsWith("maintenance")) await sleep(500);
          else await sleep(250);
          return { doc, win };
        }
      } catch {
        // Wait for the same-origin iframe document to become accessible.
      }
      await sleep(100);
    }
    throw new Error("iframe app did not become ready");
  }

  async function measure() {
    const { doc, win } = await waitForReady();
    const before = { docEl: doc.documentElement.scrollWidth, body: doc.body.scrollWidth };
    let actionResult = null;
    const findVisible = (ids) => {
      for (const id of ids) {
        const element = doc.getElementById(id);
        if (!element) continue;
        const style = win.getComputedStyle(element);
        if (style.display !== "none" && style.visibility !== "hidden" && element.getBoundingClientRect().width > 0) {
          return element;
        }
      }
      return null;
    };
    const visibleControl = (ids) => findVisible(ids) ?? doc.getElementById(ids[0]);
    if (action === "nav") {
      const button = visibleControl(["open-nav"]);
      actionResult = { found: Boolean(button), visible: button ? win.getComputedStyle(button).visibility === "visible" : "missing" };
      button?.click();
      await sleep(350);
    } else if (action === "context") {
      const button = visibleControl(["mobile-context-btn", "context-toggle"]);
      actionResult = { found: Boolean(button), id: button?.id ?? null, hidden: button?.hidden, display: button ? win.getComputedStyle(button).display : "missing" };
      button?.click();
      await sleep(350);
    } else if (action === "theme") {
      let button = findVisible(["theme-toggle", "side-theme-toggle"]);
      let openedNav = false;
      if (!button) {
        const openNav = findVisible(["open-nav"]);
        openNav?.click();
        openedNav = Boolean(openNav);
        await sleep(350);
        button = findVisible(["side-theme-toggle"]);
      }
      actionResult = { found: Boolean(button), id: button?.id ?? null, visible: button ? win.getComputedStyle(button).visibility === "visible" : "missing", openedNav };
      button?.click();
      await sleep(300);
    }
    const main = doc.getElementById("main");
    const sidebar = doc.getElementById("sidebar");
    const context = doc.getElementById("context-panel");
    const mobileBottom = doc.querySelector(".mobile-bottom");
    const topbar = doc.querySelector(".topbar");
    const article = doc.getElementById("article-body");
    const visibleWide = [];
    for (const element of doc.querySelectorAll("body *")) {
      const style = win.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && (rect.right > win.innerWidth + 1 || rect.left < -1)) {
        if (visibleWide.length < 12) {
          visibleWide.push({
            tag: element.tagName.toLowerCase(),
            id: element.id || null,
            classes: element.className && typeof element.className === "string" ? element.className.slice(0, 100) : "",
            left: Math.round(rect.left * 10) / 10,
            right: Math.round(rect.right * 10) / 10,
            width: Math.round(rect.width * 10) / 10
          });
        }
      }
    }
    const result = {
      viewport: { width: win.innerWidth, height: win.innerHeight, dpr: win.devicePixelRatio },
      route: win.location.hash,
      title: doc.title,
      h1: doc.querySelector(".article-head h1, .page-heading h1")?.textContent ?? null,
      documentScrollWidth: doc.documentElement.scrollWidth,
      documentClientWidth: doc.documentElement.clientWidth,
      bodyScrollWidth: doc.body.scrollWidth,
      bodyClientWidth: doc.body.clientWidth,
      horizontalOverflow: Math.max(doc.documentElement.scrollWidth - doc.documentElement.clientWidth, doc.body.scrollWidth - doc.body.clientWidth),
      beforeInteraction: before,
      bodyClass: doc.body.className,
      theme: doc.documentElement.dataset.theme,
      action,
      actionResult,
      rectangles: {
        topbar: rectOf(topbar),
        main: rectOf(main),
        article: rectOf(article),
        sidebar: rectOf(sidebar),
        sidebarVisibility: sidebar ? win.getComputedStyle(sidebar).visibility : null,
        sidebarTransform: sidebar ? win.getComputedStyle(sidebar).transform : null,
        context: rectOf(context),
        contextVisibility: context ? win.getComputedStyle(context).visibility : null,
        mobileBottomDisplay: mobileBottom ? win.getComputedStyle(mobileBottom).display : null,
        mobileBottom: rectOf(mobileBottom)
      },
      visibleElementsOutsideViewport: visibleWide,
      controls: [...doc.querySelectorAll("button, a, input, select, textarea")].filter((element) => {
        const style = win.getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden" && element.getBoundingClientRect().width > 0;
      }).length
    };
    output.textContent = JSON.stringify(result, null, 2);
    const firstWide = result.visibleElementsOutsideViewport[0];
    summary.textContent = `${width}×${height} · document ${result.documentScrollWidth}/${result.documentClientWidth} · body ${result.bodyScrollWidth}/${result.bodyClientWidth} · horizontalOverflow ${result.horizontalOverflow}px · bodyClass "${result.bodyClass}" · action ${action || "none"} · first outside "${firstWide ? `${firstWide.tag}#${firstWide.id ?? ""}.${firstWide.classes}` : "none"}"`;
    document.title = `P1 ${width}px proof — overflow ${result.horizontalOverflow}px`;
    return result;
  }

  measure().catch((error) => {
    const result = { error: error.message, viewportRequested: width, route };
    output.textContent = JSON.stringify(result, null, 2);
    summary.textContent = `ERROR: ${error.message}`;
    document.title = "P1 viewport proof error";
  });
})();
