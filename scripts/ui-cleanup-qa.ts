import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createMfaKeyMaterial, totpCode } from "../src/mfa.ts";
import { startP1HttpServer } from "../src/http-p1.ts";
import { approveCleanCandidates, principal } from "../tests/helpers.ts";
import { createFnsTestContext } from "../tests/p1-helpers.ts";
import { createP1TestContext, P1HttpClient, TEST_OWNER_PASSWORD } from "../tests/p1-http-helpers.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const flag = (name: string, fallback = "") => {
  const index = args.indexOf(name);
  return index >= 0 ? (args[index + 1] ?? fallback) : fallback;
};
const label = flag("--label", "after");
const strict = args.includes("--strict");
const cdpUrl = flag("--cdp-url", "").replace(/\/$/, "");
const outDir = path.resolve(ROOT, flag("--evidence", `evidence/ui-cleanup/${label}`));
const NEW_PASSWORD = "Synthetic-Cleanup-Password-2027#";
const VIEWPORTS = [
  { width: 1280, height: 900, name: "1280" },
  { width: 390, height: 844, name: "390" },
  { width: 360, height: 800, name: "360" },
  { width: 320, height: 700, name: "320" }
];
const MOBILE_VIEWPORTS = VIEWPORTS.filter((viewport) => viewport.width <= 390);

fs.mkdirSync(outDir, { recursive: true });
fs.rmSync(path.join(outDir, "failure-state.json"), { force: true });

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chromePath(): string {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ].filter(Boolean) as string[];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error("No local Chromium browser found for headless QA");
  return found;
}

class CdpClient {
  socket!: WebSocket;
  nextId = 1;
  pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  events: Array<{ method: string; params: any }> = [];

  async connect(url: string): Promise<void> {
    this.socket = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      this.socket.addEventListener("open", () => resolve(), { once: true });
      this.socket.addEventListener("error", () => reject(new Error("Chrome DevTools socket failed")), { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (typeof message.id === "number") {
        const waiting = this.pending.get(message.id);
        if (!waiting) return;
        this.pending.delete(message.id);
        if (message.error) waiting.reject(new Error(`${message.error.message} (${message.error.code})`));
        else waiting.resolve(message.result);
      } else if (typeof message.method === "string") {
        this.events.push({ method: message.method, params: message.params });
        if (this.events.length > 200) this.events.shift();
      }
    });
    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("Network.enable");
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate<T = any>(expression: string): Promise<T> {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (result.exceptionDetails) {
      throw new Error(`Browser evaluation failed: ${result.exceptionDetails.text ?? result.exceptionDetails.exception?.description ?? "unknown"}`);
    }
    return result.result?.value as T;
  }

  async waitFor(expression: string, labelText: string, timeoutMs = 15000): Promise<any> {
    const deadline = Date.now() + timeoutMs;
    let lastError: unknown = null;
    while (Date.now() < deadline) {
      try {
        const value = await this.evaluate(`Boolean(${expression})`);
        if (value) return value;
      } catch (error) {
        lastError = error;
      }
      await sleep(80);
    }
    throw new Error(`Timed out waiting for ${labelText}${lastError ? `: ${String(lastError)}` : ""}`);
  }

  async navigate(url: string): Promise<void> {
    await this.send("Page.navigate", { url });
    await this.waitFor("document.readyState === 'complete'", `document load ${url}`);
  }

  async viewport(width: number, height: number): Promise<void> {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width <= 480
    });
    await this.send("Emulation.setTouchEmulationEnabled", {
      enabled: width <= 480,
      ...(width <= 480 ? { maxTouchPoints: 1 } : {})
    });
  }

  async screenshot(relativePath: string): Promise<string> {
    const target = path.join(outDir, relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const result = await this.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      captureBeyondViewport: false
    });
    fs.writeFileSync(target, Buffer.from(result.data, "base64"));
    return path.relative(ROOT, target).replaceAll("\\", "/");
  }
}

class HeadlessBrowser {
  process!: ChildProcess;
  client = new CdpClient();
  profileDir = "";
  stderr = "";

  async start(): Promise<void> {
    this.profileDir = fs.mkdtempSync(path.join(ROOT, "evidence", "ui-cleanup", "chrome-profile-"));
    this.process = spawn(
      chromePath(),
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-crash-reporter",
        "--disable-breakpad",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-sync",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-features=Translate,MediaRouter,OptimizationHints",
        "--remote-debugging-port=0",
        "--remote-allow-origins=*",
        `--user-data-dir=${this.profileDir}`,
        "--window-size=1280,900",
        "about:blank"
      ],
      { stdio: "ignore" }
    );
    const portFile = path.join(this.profileDir, "DevToolsActivePort");
    const deadline = Date.now() + 15000;
    while (!fs.existsSync(portFile)) {
      if (Date.now() > deadline) {
        throw new Error(`Browser did not expose a DevTools port. exited=${this.process.exitCode} stderr=${this.stderr}`);
      }
      await sleep(100);
    }
    const [port] = fs.readFileSync(portFile, "utf8").split(/\r?\n/);
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await response.json() as Array<{ type: string; webSocketDebuggerUrl: string }>;
    const page = targets.find((target) => target.type === "page");
    if (!page) throw new Error("Chrome did not expose a page target");
    await this.client.connect(page.webSocketDebuggerUrl);
  }

  async close(): Promise<void> {
    try {
      await this.client.send("Browser.close");
    } catch {
      // Browser may already be closing.
    }
    this.client.socket?.close();
    await sleep(300);
    if (this.process && !this.process.killed) this.process.kill();
    if (!this.profileDir) return;
    try {
      fs.rmSync(this.profileDir, { recursive: true, force: true });
    } catch {
      // Best-effort removal of the temporary browser profile.
    }
  }
}

interface QaResult {
  name: string;
  path: string;
  viewport: string;
  route: string;
  overflow: number;
  controlsOutside: number;
  mainScrollOverflow: number;
  hygieneViolations: number;
}

const results: QaResult[] = [];
const checks: Array<{ name: string; ok: boolean; detail?: string }> = [];
const failures: string[] = [];

function check(name: string, condition: unknown, detail = ""): void {
  if (condition) {
    checks.push({ name, ok: true });
  } else {
    checks.push({ name, ok: false, detail });
    failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  }
}

async function evaluatePage(expression: string): Promise<any> {
  return browser.client.evaluate(expression);
}

async function waitPage(expression: string, labelText: string, timeout = 15000): Promise<void> {
  await browser.client.waitFor(expression, labelText, timeout);
}

async function click(selector: string): Promise<void> {
  const encoded = JSON.stringify(selector);
  await evaluatePage(`(() => {
    const element = document.querySelector(${encoded});
    if (!element) throw new Error("Missing click target: " + ${encoded});
    element.click();
    return true;
  })()`);
}

async function setInput(selector: string, value: string): Promise<void> {
  const encodedSelector = JSON.stringify(selector);
  const encodedValue = JSON.stringify(value);
  await evaluatePage(`(() => {
    const element = document.querySelector(${encodedSelector});
    if (!element) throw new Error("Missing input: " + ${encodedSelector});
    const prototype = element.tagName === "TEXTAREA"
      ? HTMLTextAreaElement.prototype
      : element.tagName === "SELECT"
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    setter.call(element, ${encodedValue});
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
}

async function waitForMain(labelText: string): Promise<void> {
  await waitPage(
    `document.querySelector("#main") && !document.querySelector("#main > .loading-state") && !document.querySelector("#main .loading-state")`,
    labelText
  );
}

async function resetOverlays(): Promise<void> {
  await evaluatePage(`(() => {
    const dialog = document.querySelector("#modal-dialog");
    if (dialog?.open) dialog.close();
    document.body.classList.remove("nav-open", "context-open");
    window.scrollTo(0, 0);
    return true;
  })()`);
  await sleep(80);
}

async function measure(viewportName: string, name: string): Promise<QaResult> {
  const data = await evaluatePage(`(() => {
    const main = document.querySelector("#main");
    const active = document.querySelector("#modal-dialog[open]") || document.querySelector("#app");
    const controls = [...active.querySelectorAll("button, a, input, select, textarea, summary")].filter((element) => {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (element.closest(".skip-link") || element.closest(".sidebar") || element.closest(".context-panel")) return false;
      return true;
    });
    const outside = controls.filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.left < -1 || rect.right > window.innerWidth + 1;
    }).map((element) => ({
      tag: element.tagName.toLowerCase(),
      id: element.id || "",
      text: (element.textContent || "").trim().slice(0, 60),
      right: Math.round(element.getBoundingClientRect().right)
    }));
    const hygiene = [...document.querySelectorAll(".hint, .context-note, .field small")].filter((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    }).length;
    const wideElements = [...active.querySelectorAll("*")].filter((element) => {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") return false;
      if (element.closest(".sidebar") || element.closest(".context-panel") || element.closest(".skip-link")) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && (rect.right > window.innerWidth + 1 || rect.left < -1);
    }).slice(0, 12).map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        tag: element.tagName.toLowerCase(),
        id: element.id || "",
        classes: typeof element.className === "string" ? element.className.slice(0, 80) : "",
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width)
      };
    });
    return {
      innerWidth: window.innerWidth,
      route: location.hash,
      overflow: Math.max(
        document.documentElement.scrollWidth - window.innerWidth,
        document.body.scrollWidth - window.innerWidth
      ),
      mainScrollOverflow: main ? main.scrollWidth - main.clientWidth : 0,
      controlsOutside: outside,
      wideElements,
      hygiene
    };
  })()`);
  const screenshotPath = await browser.client.screenshot(`${name}-${viewportName}.png`);
  const record: QaResult = {
    name,
    path: screenshotPath,
    viewport: viewportName,
    route: data.route,
    overflow: data.overflow,
    controlsOutside: data.controlsOutside.length,
    mainScrollOverflow: data.mainScrollOverflow,
    hygieneViolations: data.hygiene
  };
  results.push(record);
  check(
    `${name} @ ${viewportName}: no horizontal overflow`,
    data.overflow <= 1 && data.mainScrollOverflow <= 1 && data.controlsOutside.length === 0,
    JSON.stringify({ overflow: data.overflow, main: data.mainScrollOverflow, outside: data.controlsOutside, wide: data.wideElements })
  );
  if (strict) {
    check(`${name} @ ${viewportName}: no descriptive hint/caption nodes`, data.hygiene === 0, `${data.hygiene} visible nodes`);
  }
  return record;
}

async function captureAtViewports(
  name: string,
  viewports = VIEWPORTS,
  options: { keepOpen?: boolean; before?: () => Promise<void> } = {}
): Promise<void> {
  for (const viewport of viewports) {
    await browser.client.viewport(viewport.width, viewport.height);
    if (options.keepOpen) {
      await evaluatePage(`window.scrollTo(0, 0); true`);
    } else {
      await resetOverlays();
    }
    if (options.before) await options.before();
    await sleep(120);
    await measure(viewport.name, name);
  }
  await browser.client.viewport(1280, 900);
}

async function closeModal(): Promise<void> {
  await evaluatePage(`(() => {
    const button = document.querySelector("#modal-dialog [data-close-modal]");
    if (button) button.click();
    else document.querySelector("#modal-dialog")?.close();
    return true;
  })()`);
  await waitPage(`!document.querySelector("#modal-dialog")?.open`, "modal to close");
}

async function modalConfirmListenerCounts(): Promise<{ close: number; cancel: number }> {
  const result = await browser.client.send("Runtime.evaluate", {
    expression: `document.querySelector("#modal-dialog")`
  });
  const objectId = result.result?.objectId as string | undefined;
  if (!objectId) {
    return { close: -1, cancel: -1 };
  }
  const response = await browser.client.send("DOMDebugger.getEventListeners", { objectId });
  const listeners = (response.listeners ?? []) as Array<{ type?: string }>;
  return {
    close: listeners.filter((listener) => listener.type === "close").length,
    cancel: listeners.filter((listener) => listener.type === "cancel").length
  };
}

async function exerciseRepeatedConfirmStaleClose(attempts = 25): Promise<void> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    await click("#delete-doc-btn");
    await waitPage(
      `document.querySelector("#modal-dialog")?.open && document.querySelector("#confirm-ok")`,
      `delete confirmation open for stale-close attempt ${attempt}`
    );
    // Let earlier queued events settle, then emit a close event while the
    // dialog is actually open. A queued/stale close must be ignored.
    await sleep(25);
    const openListeners = await modalConfirmListenerCounts();
    check(
      `confirm: one close/cancel handler while open #${attempt}`,
      openListeners.close === 1 && openListeners.cancel === 1
    );
    const ignoredWhileOpen = await evaluatePage(`(() => {
      const dialog = document.querySelector("#modal-dialog");
      dialog.dispatchEvent(new Event("close"));
      return Boolean(dialog.open && document.querySelector("#confirm-ok") && document.querySelector("#confirm-cancel"));
    })()`);
    check(
      `confirm: stale close ignored while dialog open #${attempt}`,
      ignoredWhileOpen === true
    );

    // Queue a real close via cancel, then synchronously open the next confirm.
    // The close event from the first dialog must not dismiss the second one.
    await evaluatePage(`(() => {
      const dialog = document.querySelector("#modal-dialog");
      if (dialog.open) document.querySelector("#confirm-cancel")?.click();
      document.querySelector("#delete-doc-btn")?.click();
      return true;
    })()`);
    await sleep(30);
    const survivedQueuedClose = await evaluatePage(`(() => {
      const dialog = document.querySelector("#modal-dialog");
      return Boolean(dialog.open && document.querySelector("#confirm-ok") && document.querySelector("#confirm-cancel"));
    })()`);
    check(
      `confirm: reopened dialog survives queued close #${attempt}`,
      survivedQueuedClose === true
    );

    await evaluatePage(`document.querySelector("#confirm-cancel")?.click(); true`);
    await waitPage(`!document.querySelector("#modal-dialog")?.open`, `confirm cleanup ${attempt}`);
    const closedListeners = await modalConfirmListenerCounts();
    check(
      `confirm: no close/cancel handler leak #${attempt}`,
      closedListeners.close === 0 && closedListeners.cancel === 0
    );
  }

  // Real close must still resolve the active confirmation and stay closed.
  await click("#delete-doc-btn");
  await waitPage(`document.querySelector("#modal-dialog")?.open && document.querySelector("#confirm-ok")`, "real close confirmation");
  await closeModal();
  await sleep(30);
  const realCloseHonored = await evaluatePage(`!document.querySelector("#modal-dialog")?.open`);
  check("confirm: real close remains honored", realCloseHonored === true);
}

async function login(username: string, password: string): Promise<void> {
  await setInput("#login-username", username);
  await setInput("#login-password", password);
  await click("#login-submit");
}

async function gotoHash(hash: string, readyExpression: string, labelText: string): Promise<void> {
  await click(`a[href="${hash}"]`).catch(async () => {
    await evaluatePage(`location.hash = ${JSON.stringify(hash)}; true`);
  });
  await waitPage(readyExpression, labelText);
  await sleep(120);
}

const browser = new HeadlessBrowser();

async function attachToBrowser(): Promise<void> {
  if (!cdpUrl) {
    await browser.start();
    return;
  }
  let page: { type: string; webSocketDebuggerUrl: string } | undefined;
  let lastError: unknown = null;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline && !page) {
    try {
      const response = await fetch(`${cdpUrl}/json/list`);
      const targets = await response.json() as Array<{ type: string; webSocketDebuggerUrl: string }>;
      page = targets.find((target) => target.type === "page");
    } catch (error) {
      lastError = error;
      await sleep(200);
    }
  }
  if (!page) throw new Error(`The running headless browser has no page target: ${String(lastError)}`);
  await browser.client.connect(page.webSocketDebuggerUrl);
}

async function main(): Promise<void> {
  const prod = await createP1TestContext({ mfaKey: createMfaKeyMaterial(randomBytes(32)) });
  const demo = await createFnsTestContext();
  let demoServer: Awaited<ReturnType<typeof startP1HttpServer>> | null = null;
  try {
    await prod.sync.sync();
    await prod.service.compileCandidates();
    const reviewer = principal("admin-reviewer");
    const pending = await prod.service.listCandidates(reviewer, "pending");
    let keptClean = 0;
    for (const candidate of pending) {
      if (candidate.quarantined) continue;
      if (keptClean < 3) {
        keptClean++;
        continue;
      }
      await prod.service.approveCandidate(reviewer, candidate.id, "QA 合成预置发布");
    }

    await demo.sync.sync();
    await demo.service.compileCandidates();
    await approveCleanCandidates(demo.service);
    demoServer = await startP1HttpServer(demo.service, {
      mode: "demo",
      fns: demo.sync,
      host: "127.0.0.1",
      port: 0
    });

    await attachToBrowser();
    const client = browser.client;
    await browser.client.viewport(1280, 900);
    await client.navigate(`${prod.baseUrl}/`);
    await waitPage(`document.querySelector("#login-form")`, "login form");
    await waitForMain("login shell").catch(() => undefined);

    await captureAtViewports("login");

    await client.viewport(1280, 900);
    await login("owner", "Synthetic-Wrong-Password-2026!");
    await waitPage(`document.querySelector("#login-error") && !document.querySelector("#login-error").hidden`, "login error");
    check("login: invalid credentials show active error", (await evaluatePage(`document.querySelector("#login-error").textContent.trim().length > 0`)));
    check("login: submit button re-enabled after error", (await evaluatePage(`!document.querySelector("#login-submit").disabled`)));

    await client.viewport(390, 844);
    await measure("390", "login-error");
    await client.viewport(1280, 900);
    await login("owner", TEST_OWNER_PASSWORD);
    await waitPage(`document.querySelector(".topbar") && document.querySelector("#main")`, "app shell after login");
    await waitForMain("library or first doc after login");
    check("login: owner enters app", await evaluatePage(`document.body.dataset.mode === "production" && Boolean(document.querySelector(".topbar"))`));

    await evaluatePage(`location.hash = "#/library"; true`);
    await waitPage(`document.querySelector(".page-heading h1")?.textContent.includes("知识库") && !document.querySelector("#main .loading-state")`, "library page");
    await captureAtViewports("library");
    const desktopNav = await evaluatePage(`(() => ({
      docs: document.querySelector('.sidebar [data-nav="library"]')?.textContent.trim(),
      ai: document.querySelector('.sidebar [data-nav="ai"]')?.textContent.trim(),
      newDocActions: [...document.querySelectorAll("#new-doc-btn, #library-new-doc")].filter((element) => element.getClientRects().length > 0).length
    }))()`);
    check(
      "desktop sidebar: 文档 and AI知识 are distinct, with one new-document action",
      desktopNav.docs?.includes("文档") &&
        !desktopNav.docs?.includes("全部文档") &&
        desktopNav.ai === "✦ AI知识" &&
        desktopNav.newDocActions === 1,
      JSON.stringify(desktopNav)
    );

    for (const viewport of [{ width: 390, height: 844, name: "390" }, { width: 320, height: 700, name: "320" }]) {
      await resetOverlays();
      await client.viewport(viewport.width, viewport.height);
      const mobileNav = await evaluatePage(`(() => {
        const links = [...document.querySelectorAll(".mobile-bottom a")];
        return {
          labels: links.map((link) => link.querySelector("span:last-child")?.textContent.trim()),
          heights: links.map((link) => Math.round(link.getBoundingClientRect().height)),
          widths: links.map((link) => Math.round(link.getBoundingClientRect().width)),
          outside: links.some((link) => {
            const rect = link.getBoundingClientRect();
            return rect.left < -1 || rect.right > window.innerWidth + 1;
          }),
          newDocActions: [...document.querySelectorAll("#new-doc-btn, #library-new-doc")].filter((element) => element.getClientRects().length > 0).length
        };
      })()`);
      check(
        `mobile bottom nav @ ${viewport.name}: five direct tabs with touch-sized targets`,
        JSON.stringify(mobileNav.labels) === JSON.stringify(["文档", "搜索", "AI知识", "收件", "维护"]) &&
          mobileNav.heights.every((height: number) => height >= 44) &&
          mobileNav.widths.every((width: number) => width >= 44) &&
          !mobileNav.outside &&
          mobileNav.newDocActions === 1,
        JSON.stringify(mobileNav)
      );
      await click(`.mobile-bottom a[data-nav="ai"]`);
      await waitPage(`location.hash === "#/ai" && document.querySelector(".page-heading h1")?.textContent.includes("AI 知识") && document.querySelector("#ai-status") && !document.querySelector("#ai-status").textContent.includes("正在读取") && document.querySelector(".mobile-bottom a.active")?.textContent.includes("AI知识")`, "mobile AI tab");
      check(`mobile bottom nav @ ${viewport.name}: AI知识 opens directly`, await evaluatePage(`document.querySelector(".mobile-bottom a.active")?.getAttribute("aria-current") === "page"`));
      await click(`.mobile-bottom a[data-nav="library"]`);
      await waitPage(`location.hash === "#/library" && document.querySelector(".page-heading h1")?.textContent.includes("知识库") && document.querySelector(".mobile-bottom a.active")?.textContent.includes("文档")`, "mobile documents tab");
      check(`mobile bottom nav @ ${viewport.name}: 文档 returns directly`, await evaluatePage(`document.querySelector(".mobile-bottom a.active")?.getAttribute("aria-current") === "page"`));
    }
    await client.viewport(1280, 900);

    await evaluatePage(`location.hash = "#/doc/doc-aurora-gateway"; true`);
    await waitPage(`document.querySelector("#article-body") && document.querySelector("#article-body").textContent.length > 20`, "reader page");
    await captureAtViewports("reader");

    for (const viewport of [{ width: 390, height: 844, name: "390" }, { width: 320, height: 700, name: "320" }]) {
      await resetOverlays();
      await client.viewport(viewport.width, viewport.height);
      await click("#open-nav");
      await waitPage(`document.body.classList.contains("nav-open")`, "mobile nav open");
      await sleep(150);
      await measure(viewport.name, "reader-nav-open");
      await click("#scrim");
      await waitPage(`!document.body.classList.contains("nav-open")`, "mobile nav close");
      await click("#mobile-context-btn");
      await waitPage(`document.body.classList.contains("context-open")`, "mobile context open");
      await sleep(150);
      await measure(viewport.name, "reader-context-open");
      await click("#close-context");
      await waitPage(`!document.body.classList.contains("context-open")`, "mobile context close");
    }
    await client.viewport(1280, 900);

    await evaluatePage(`location.hash = "#/search?q=" + encodeURIComponent("发布流程"); true`);
    await waitPage(`document.querySelector("#search-summary") && !document.querySelector("#search-summary").textContent.includes("正在搜索") && document.querySelectorAll("#search-results .result-card").length > 0`, "search results");
    await captureAtViewports("search");
    await client.viewport(390, 844);
    await resetOverlays();
    await setInput("#search-q", "aurora");
    await click("#search-form .search-submit");
    await waitPage(`location.hash.includes("q=aurora") && document.querySelector("#search-summary") && !document.querySelector("#search-summary").textContent.includes("正在搜索") && document.querySelectorAll("#search-results .result-card").length > 0`, "mobile search submit");
    check("search: mobile form submit updates results", true);
    await client.viewport(1280, 900);

    await evaluatePage(`location.hash = "#/ai"; true`);
    await waitPage(`document.querySelector("#ai-status") && !document.querySelector("#ai-status").textContent.includes("正在读取")`, "AI page status");
    await captureAtViewports("ai");

    await evaluatePage(`location.hash = "#/inbox"; true`);
    await waitPage(`document.querySelector("#inbox-body .section-block")`, "inbox sections");
    await captureAtViewports("inbox");

    await evaluatePage(`location.hash = "#/maintenance"; true`);
    await waitPage(`document.querySelector("#maintenance-status") && document.querySelector("#candidate-list")`, "maintenance page");
    await captureAtViewports("maintenance");

    await evaluatePage(`location.hash = "#/settings"; true`);
    await waitPage(`document.querySelector("#password-section") && document.querySelector("#mfa-section") && document.querySelector("#issue-token-form")`, "settings page");
    await captureAtViewports("settings");
    await captureAtViewports("settings-mfa", VIEWPORTS, {
      keepOpen: true,
      before: async () => {
        await evaluatePage(`document.querySelector("#mfa-section").scrollIntoView({ block: "start" }); true`);
      }
    });
    await captureAtViewports("settings-caller", VIEWPORTS, {
      keepOpen: true,
      before: async () => {
        await evaluatePage(`document.querySelector("#caller-mcp-workflow").scrollIntoView({ block: "start" }); true`);
      }
    });

    await evaluatePage(`location.hash = "#/doc/doc-aurora-gateway/edit"; true`);
    await waitPage(`document.querySelector("#editor-text")`, "editor page");
    await captureAtViewports("editor");
    await click("#editor-preview");
    await waitPage(`document.querySelector("#editor-preview-box") && !document.querySelector("#editor-preview-box").hidden`, "editor preview");
    await captureAtViewports("editor-preview", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ]);

    await evaluatePage(`location.hash = "#/search?q=no-such-synthetic-term-zzz"; true`);
    await waitPage(`document.querySelector("#search-results .empty-state")`, "empty search state");
    await captureAtViewports("search-empty");

    await evaluatePage(`location.hash = "#/doc/doc-aurora-gateway"; true`);
    await waitPage(`document.querySelector("#article-body")`, "reader before modals");
    await client.viewport(1280, 900);
    const attachmentButton = await evaluatePage(`Boolean(document.querySelector("#context-panel [data-attachment-sha], #article-body .attachment-link"))`);
    if (attachmentButton) {
      await click(`#context-panel [data-attachment-sha], #article-body .attachment-link`);
      await waitPage(`document.querySelector("#modal-dialog[open]") && document.querySelector("#modal-dialog h2").textContent.includes("附件预览")`, "attachment modal");
      await captureAtViewports("attachment-preview", [
        { width: 1280, height: 900, name: "1280" },
        { width: 390, height: 844, name: "390" }
      ], { keepOpen: true });
      await closeModal();
    }

    await evaluatePage(`location.hash = "#/library"; true`);
    await waitPage(`document.querySelector(".page-heading h1")?.textContent.includes("知识库")`, "library for modal");
    await client.viewport(1280, 900);
    await click("#new-doc-btn");
    await waitPage(`document.querySelector("#new-doc-form")`, "new document modal");
    await captureAtViewports("new-doc-modal", VIEWPORTS, { keepOpen: true });
    await closeModal();

    await evaluatePage(`location.hash = "#/doc/doc-aurora-gateway"; true`);
    await waitPage(`document.querySelector("#rename-doc-btn")`, "reader rename button");
    await click("#rename-doc-btn");
    await waitPage(`document.querySelector("#rename-form")`, "rename modal");
    await captureAtViewports("rename-modal", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ], { keepOpen: true });
    await closeModal();
    await click("#delete-doc-btn");
    await waitPage(`document.querySelector("#modal-dialog")?.open && document.querySelector("#confirm-ok")`, "delete confirmation");
    await captureAtViewports("delete-confirm", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ], { keepOpen: true });
    await click("#confirm-cancel");
    await waitPage(`!document.querySelector("#modal-dialog")?.open`, "delete confirmation cancel");
    await exerciseRepeatedConfirmStaleClose();

    // Non-reviewer demo state: permissions and compile affordance stay intact.
    await client.navigate(`${demoServer.url}/`);
    await waitPage(`document.querySelector(".topbar")`, "demo app shell");
    await waitPage(`!document.querySelector("#main .loading-state")`, "demo library ready");
    await evaluatePage(`localStorage.setItem("callerwiki.demoPrincipal", JSON.stringify("alpha-reader")); location.reload(); true`);
    await waitPage(`document.querySelector(".topbar") && !document.querySelector("#main .loading-state")`, "demo alpha reader ready");
    await evaluatePage(`location.hash = "#/library"; true`);
    await waitPage(`document.querySelector(".page-heading h1")?.textContent.includes("知识库")`, "demo library");
    await evaluatePage(`location.hash = "#/maintenance"; true`);
    await waitPage(`document.querySelector("#main .notice.warn")`, "reader maintenance boundary");
    check("permissions: reader has no review buttons", await evaluatePage(`!document.querySelector("#compile-btn") && !document.querySelector("[data-candidate-approve]")`));
    await captureAtViewports("maintenance-reader", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ]);
    await evaluatePage(`location.hash = "#/settings"; true`);
    await waitPage(`document.querySelector("#main .notice.warn") && !document.querySelector("#password-section")`, "reader settings boundary");
    await captureAtViewports("settings-reader", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ]);

    // Demo reviewer compile remains functional with synthetic mock data.
    await evaluatePage(`localStorage.setItem("callerwiki.demoPrincipal", JSON.stringify("admin-reviewer")); location.reload(); true`);
    await waitPage(`document.querySelector(".topbar") && !document.querySelector("#main .loading-state")`, "demo reviewer ready");
    await evaluatePage(`location.hash = "#/maintenance"; true`);
    await waitPage(`document.querySelector("#compile-btn") && !document.querySelector("#compile-btn").disabled`, "demo compile button");
    await click("#compile-btn");
    await waitPage(`document.querySelector(".toast") && document.querySelector(".toast").textContent.includes("编译完成")`, "demo compile toast");
    check("review: demo compile succeeds", true);

    // Back to the production fixture for form, review, MFA, password and document flows.
    await client.navigate(`${prod.baseUrl}/#/settings`);
    await waitPage(`document.querySelector("#password-section") && document.querySelector("#issue-token-form")`, "production settings after demo");

    // Create account.
    await setInput("#new-user-name", "qa-member");
    await setInput("#new-user-display", "QA 合成成员");
    await setInput("#new-user-password", "Synthetic-Member-Password-2026!");
    await click("#create-user-form button[type=submit]");
    await waitPage(`[...document.querySelectorAll(".table-row")].some((row) => row.textContent.includes("qa-member"))`, "new member row");
    check("account: create member form works", true);

    // Create token and inspect its one-time modal, then revoke with confirmation.
    await setInput("#token-label", "QA 只读 token");
    await click("#issue-token-form button[type=submit]");
    await waitPage(`document.querySelector("#token-once-value")`, "one-time token modal");
    const issuedToken = await evaluatePage(`document.querySelector("#token-once-value").textContent`);
    check("token: one-time token is displayed", String(issuedToken).startsWith("callerwiki_pat_"));
    await client.viewport(1280, 900);
    await measure("1280", "token-once-modal");
    await client.viewport(390, 844);
    await measure("390", "token-once-modal");
    await client.viewport(1280, 900);
    await closeModal();
    await waitPage(`[...document.querySelectorAll(".table-row")].some((row) => row.textContent.includes("QA 只读 token"))`, "token row");
    const revokeButton = await evaluatePage(`(() => {
      const row = [...document.querySelectorAll(".table-row")].find((candidate) => candidate.textContent.includes("QA 只读 token"));
      const button = row?.querySelector("[data-revoke-token]");
      if (!button) return "";
      button.setAttribute("data-qa-revoke", "1");
      return "yes";
    })()`);
    check("token: revoke button present", revokeButton === "yes");
    await click("[data-qa-revoke]");
    await waitPage(`document.querySelector("#modal-dialog")?.open && document.querySelector("#confirm-ok") && document.querySelector("#modal-title").textContent.includes("撤销")`, "revoke confirmation");
    await measure("1280", "revoke-token-confirm");
    await click("#confirm-ok");
    await waitPage(`!document.querySelector("#modal-dialog")?.open`, "revoke confirmation close");
    await waitPage(`[...document.querySelectorAll(".toast")].some((toast) => toast.textContent.includes("token 已撤销"))`, "revoked toast");
    check("token: revoke with explicit confirmation works", true);
    await waitPage(`document.querySelector("#caller-mcp-workflow") && document.querySelector("#mfa-begin-password")`, "settings ready after token revoke");

    // On-demand caller MCP help disclosure.
    const workflowDetails = await evaluatePage(`document.querySelectorAll("#caller-mcp-workflow details").length`);
    check("settings: caller MCP help remains available on demand", Number(workflowDetails) >= 2);

    // MFA enrollment via UI with synthetic TOTP material.
    await setInput("#mfa-begin-password", TEST_OWNER_PASSWORD);
    await click("#mfa-begin-form button[type=submit]");
    await waitPage(`document.querySelector("#mfa-secret-value")`, "TOTP secret modal");
    const totpSecret = (await evaluatePage(`document.querySelector("#mfa-secret-value").textContent.trim()`)) as string;
    await closeModal();
    await waitPage(`document.querySelector("#mfa-confirm-wrap") && !document.querySelector("#mfa-confirm-wrap").hidden`, "MFA confirm form");
    await setInput("#mfa-confirm-code", totpCode(totpSecret, prod.clock.clock().getTime()));
    await click("#mfa-confirm-form button[type=submit]");
    await waitPage(`document.querySelector("#mfa-recovery-codes")`, "MFA recovery codes modal");
    const recoveryCodes = (await evaluatePage(`document.querySelector("#mfa-recovery-codes").textContent.trim().split(/\\r?\\n/).filter(Boolean)`)) as string[];
    check("MFA: recovery codes delivered once", recoveryCodes.length === 8);
    await client.viewport(1280, 900);
    await measure("1280", "mfa-recovery-modal");
    await client.viewport(390, 844);
    await measure("390", "mfa-recovery-modal");
    await client.viewport(1280, 900);
    await closeModal();
    await waitPage(`document.querySelector("#mfa-status") && document.querySelector("#mfa-status").textContent.includes("已启用")`, "MFA enabled status");
    check("MFA: UI enrollment works", await evaluatePage(`!document.querySelector("#mfa-enabled-wrap").hidden`));
    if (strict) {
      check("MFA: factor field shown after enable", await evaluatePage(`document.querySelector("#password-factor-field") && !document.querySelector("#password-factor-field").hidden`));
    }

    // Password change validation, then successful rotation with TOTP and safe re-login.
    await setInput("#password-current", TEST_OWNER_PASSWORD);
    await setInput("#password-new", NEW_PASSWORD);
    await setInput("#password-confirm", NEW_PASSWORD + "-mismatch");
    await click("#password-change-form button[type=submit]");
    await waitPage(`document.querySelector("#password-message") && !document.querySelector("#password-message").hidden`, "password mismatch error");
    check("password: mismatch shows active validation error", (await evaluatePage(`document.querySelector("#password-message").textContent.includes("不一致")`)));
    await setInput("#password-confirm", NEW_PASSWORD);
    prod.clock.advanceSeconds(60);
    await setInput("#password-factor", totpCode(totpSecret, prod.clock.clock().getTime()));
    await click("#password-change-form button[type=submit]");
    await waitPage(`document.querySelector("#login-form")`, "login screen after password change");
    await waitPage(`document.querySelector("#login-error") && !document.querySelector("#login-error").hidden`, "password changed notice");
    check("password: successful rotation returns to login with active notice", (await evaluatePage(`document.querySelector("#login-error").textContent.includes("密码已修改")`)));
    await captureAtViewports("login-after-password", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ]);

    // Log in with the new password, then verify the second factor with a single-use recovery code.
    await client.viewport(1280, 900);
    await login("owner", NEW_PASSWORD);
    await waitPage(`document.querySelector("#mfa-login-form")`, "MFA challenge after new password");
    await captureAtViewports("mfa-challenge", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ]);
    await setInput("#mfa-login-factor", recoveryCodes[0]);
    await click("#mfa-login-submit");
    await waitPage(`document.querySelector(".topbar") && document.querySelector("#main")`, "app shell after MFA recovery login");
    await waitForMain("post-MFA page ready");
    check("MFA: single-use recovery code completes login", true);
    await evaluatePage(`location.hash = "#/settings"; true`);
    await waitPage(`document.querySelector("#mfa-status") && document.querySelector("#mfa-status").textContent.includes("已启用")`, "MFA status after recovery login");

    // Review queue: diff modal, approve, reject, filter and sync.
    await evaluatePage(`location.hash = "#/maintenance"; true`);
    await waitPage(`document.querySelectorAll("[data-candidate-approve]:not([disabled])").length >= 2`, "pending review candidates");
    await click("[data-candidate-diff]");
    await waitPage(`document.querySelector("#modal-dialog[open]") && document.querySelector("#modal-dialog").textContent.includes("当前已发布版本")`, "candidate diff modal");
    await captureAtViewports("candidate-diff-modal", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ], { keepOpen: true });
    await closeModal();
    const pendingBefore = Number(await evaluatePage(`document.querySelectorAll("[data-candidate-approve]").length`));
    await evaluatePage(`(() => {
      const approve = [...document.querySelectorAll("[data-candidate-approve]")].find((button) => !button.disabled);
      const input = approve?.closest(".queue-card")?.querySelector('input[id^="candidate-reason-"]');
      if (!approve || !input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter.call(input, "QA 合成审核通过");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      approve.setAttribute("data-qa-approve", "1");
      return true;
    })()`);
    await click("[data-qa-approve]");
    await waitPage(`[...document.querySelectorAll(".toast")].some((toast) => toast.textContent.includes("候选已通过审核"))`, "candidate approve toast");
    await sleep(300);
    const pendingAfter = Number(await evaluatePage(`document.querySelectorAll("[data-candidate-approve]").length`));
    check("review: approving candidate updates queue", pendingAfter === pendingBefore - 1, `${pendingBefore} -> ${pendingAfter}`);
    await evaluatePage(`(() => {
      const reject = [...document.querySelectorAll("[data-candidate-reject]")].find((button) => !button.disabled);
      const input = reject?.closest(".queue-card")?.querySelector('input[id^="candidate-reason-"]');
      if (!reject || !input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter.call(input, "QA 合成审核拒绝");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      reject.setAttribute("data-qa-reject", "1");
      return true;
    })()`);
    await click("[data-qa-reject]");
    await waitPage(`[...document.querySelectorAll(".toast")].some((toast) => toast.textContent.includes("候选已拒绝"))`, "candidate reject toast");
    await sleep(250);
    check("review: rejecting candidate works", true);
    await setInput("#candidate-status", "approved");
    await waitPage(`document.querySelector("#candidate-status")?.value === "approved" && document.querySelector("#candidate-list")`, "approved candidate filter");
    await sleep(250);
    check("review: status filter shows approved candidates", await evaluatePage(`document.querySelectorAll("#candidate-list .queue-card").length > 0`));
    await setInput("#candidate-status", "pending");
    await waitPage(`document.querySelector("#candidate-status")?.value === "pending"`, "pending candidate filter");
    await sleep(200);
    await click("#sync-fns-btn");
    await waitPage(`[...document.querySelectorAll(".toast")].some((toast) => toast.textContent.includes("FNS 同步完成"))`, "FNS sync toast");
    check("sync: manual FNS sync works", true);

    // Reader evidence link and history banner.
    await evaluatePage(`location.hash = "#/search?q=" + encodeURIComponent("发布流程"); true`);
    await waitPage(`document.querySelectorAll("#search-results .result-card").length > 0`, "search results for evidence");
    await click(`#context-pack-btn`);
    await waitPage(`document.querySelector("#modal-dialog[open]") && document.querySelector("#modal-dialog h2").textContent.includes("只读上下文包")`, "context pack modal");
    await closeModal();
    await click(`[data-open-item]`);
    await waitPage(`document.querySelector("#modal-dialog[open]") && document.querySelector("#modal-dialog h2").textContent.includes("知识项")`, "exact item modal");
    await closeModal();
    await click(`[data-source-locator]`);
    await waitPage(`document.querySelector(".history-banner") && document.querySelector("#article-body")`, "historical source reader");
    await click("#back-current");
    await waitPage(`!document.querySelector(".history-banner") && document.querySelector("#article-body")`, "current reader");
    check("search: evidence opens historical snapshot and returns to current", true);

    // Document edit save and preview.
    if (!(await evaluatePage(`location.hash.startsWith("#/doc/doc-aurora-gateway")`))) {
      await evaluatePage(`location.hash = "#/doc/doc-aurora-gateway"; true`);
      await waitPage(`document.querySelector("#edit-doc-btn")`, "gateway reader");
    }
    await click("#edit-doc-btn");
    await waitPage(`document.querySelector("#editor-text")`, "gateway editor");
    await click("#editor-preview");
    await waitPage(`document.querySelector("#editor-preview-box") && !document.querySelector("#editor-preview-box").hidden`, "gateway preview");
    const editedContent = (await evaluatePage(`document.querySelector("#editor-text").value`)) + "\n\nQA 合成编辑记录。\n";
    await setInput("#editor-text", editedContent);
    await click("#editor-save");
    await waitPage(`document.querySelector("#article-body") && document.querySelector("#article-body").textContent.includes("QA 合成编辑记录")`, "reader after save");
    check("editor: edit and conditional save works", true);

    // Revision conflict preserves draft in the textarea and shows comparison.
    await click("#edit-doc-btn");
    await waitPage(`document.querySelector("#editor-text")`, "gateway editor for conflict");
    const beforeEdit = await evaluatePage(`document.querySelector("#editor-text").value`);
    const staleEditorText = beforeEdit + "\n\n浏览器中未保存草稿。\n";
    await setInput("#editor-text", staleEditorText);
    const secondClient = new P1HttpClient(prod.baseUrl);
    const secondLogin = await secondClient.login("owner", NEW_PASSWORD);
    assert.equal(secondLogin.status, 200);
    assert.equal(secondLogin.json.mfaRequired, true);
    const secondVerify = await secondClient.verifyMfa({ recoveryCode: recoveryCodes[1] });
    assert.equal(secondVerify.status, 200, secondVerify.text);
    const currentDoc = await secondClient.request("/api/docs/doc-aurora-gateway");
    assert.equal(currentDoc.status, 200, currentDoc.text);
    const remoteEdit = await secondClient.request("/api/docs/doc-aurora-gateway", {
      method: "PUT",
      body: { baseRevision: currentDoc.json.revision, content: beforeEdit + "\n\n远端合成编辑。\n" }
    });
    assert.equal(remoteEdit.status, 200, remoteEdit.text);
    await click("#editor-save");
    await waitPage(`document.querySelector("#conflict-zone") && !document.querySelector("#conflict-zone").hidden`, "editor conflict zone");
    check("editor: stale revision triggers conflict and keeps draft", (await evaluatePage(`document.querySelector("#editor-text").value.includes("浏览器中未保存草稿") && document.querySelector("#conflict-zone").textContent.includes("草稿")`)));
    await captureAtViewports("editor-conflict", [
      { width: 1280, height: 900, name: "1280" },
      { width: 390, height: 844, name: "390" }
    ], {
      keepOpen: true,
      before: async () => {
        await evaluatePage(`document.querySelector("#conflict-zone").scrollIntoView({ block: "start" }); true`);
        await sleep(100);
      }
    });
    await click("#conflict-keep-draft");
    await waitPage(`document.querySelector("#conflict-zone").hidden`, "conflict zone dismissed with draft");

    // New document, rename and delete with explicit destructive confirmation.
    await evaluatePage(`location.hash = "#/library"; true`);
    await waitPage(`document.querySelector(".page-heading h1")?.textContent.includes("知识库")`, "library for create");
    await click("#new-doc-btn");
    await waitPage(`document.querySelector("#new-doc-form")`, "new document modal for create");
    await setInput("#new-path", "notes/qa/QA合成文档.md");
    await setInput("#new-title", "QA 合成文档");
    await setInput("#new-applies", "product=qa,region=test");
    await setInput("#new-content", "# QA 合成文档\n\n仅用于本地浏览器回归。\n");
    await click("#new-confirm");
    await click("#new-doc-submit");
    await waitPage(`document.querySelector(".article-head h1")?.textContent.includes("QA 合成文档")`, "created document reader");
    check("documents: create form writes and opens document", true);
    await click("#rename-doc-btn");
    await waitPage(`document.querySelector("#rename-form")`, "rename modal for created doc");
    await setInput("#rename-path", "notes/qa/QA合成文档-改名.md");
    await click("#rename-submit");
    await waitPage(`[...document.querySelectorAll(".toast")].some((toast) => toast.textContent.includes("改名"))`, "rename toast");
    await waitPage(`document.querySelector(".article-head .eyebrow")?.textContent.includes("改名")`, "renamed document reader");
    check("documents: rename keeps document open", true);
    await click("#delete-doc-btn");
    await waitPage(`document.querySelector("#modal-dialog")?.open && document.querySelector("#confirm-ok") && document.querySelector("#modal-title").textContent.includes("删除")`, "delete created document confirmation");
    await click("#confirm-ok");
    await waitPage(`document.querySelector(".page-heading h1")?.textContent.includes("知识库")`, "library after delete");
    check("documents: explicit delete confirmation removes document", true);

    // Dark theme and reduced motion do not break the shell.
    await click("#theme-toggle");
    await waitPage(`document.documentElement.dataset.theme === "dark"`, "dark theme");
    await browser.client.viewport(1280, 900);
    await measure("1280", "library-dark");
    await click("#theme-toggle");
    await waitPage(`document.documentElement.dataset.theme === "light"`, "light theme");
    check("theme: light/dark toggle works", true);

    await evaluatePage(`location.hash = "#/no-such-page"; true`);
    await waitPage(`document.querySelector(".error-state")`, "not found error state");
    check("routing: unknown page shows active error state", (await evaluatePage(`document.querySelector(".error-state").textContent.includes("没有这个页面")`)));

    // MFA settings remain available after the new login (not disabled by password change).
    await evaluatePage(`location.hash = "#/settings"; true`);
    await waitPage(`document.querySelector("#mfa-status") && document.querySelector("#mfa-status").textContent.includes("已启用")`, "MFA still enabled after password rotation");
    check("MFA: remains enabled after password rotation", true);
  } catch (error) {
    failures.push(`fatal: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    const failureState = await evaluatePage(`(() => ({
      url: location.href,
      title: document.title,
      hash: location.hash,
      toasts: [...document.querySelectorAll(".toast")].map((toast) => toast.textContent),
      message: document.querySelector("#modal-dialog")?.textContent ?? document.querySelector("#password-message")?.textContent ?? document.querySelector("#token-message")?.textContent ?? "",
      mainText: (document.querySelector("#main")?.innerText ?? "").slice(0, 3000)
    }))()`).catch(() => null);
    fs.writeFileSync(path.join(outDir, "failure-state.json"), JSON.stringify({ error: String(error), state: failureState }, null, 2));
  } finally {
    await browser.close();
    if (demoServer) {
      await new Promise<void>((resolve) => demoServer!.server.close(() => resolve()));
    }
    await demo.close();
    await prod.closeServer();
    await prod.close();
  }

  const report = {
    label,
    strict,
    generatedAt: new Date().toISOString(),
    browser: "headless Chrome via DevTools Protocol; synthetic loopback fixture only",
    viewports: VIEWPORTS.map((viewport) => `${viewport.width}x${viewport.height}`),
    checks,
    failures,
    screenshots: results
  };
  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ label, strict, checks: checks.length, failed: failures.length, screenshots: results.length, report: path.relative(ROOT, path.join(outDir, "report.json")).replaceAll("\\", "/") }, null, 2));
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exitCode = 1;
  }
}

await main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
