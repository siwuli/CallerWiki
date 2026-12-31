#!/usr/bin/env python3
"""Real-Chromium QA for the integrated Folder Explorer + interactive graph.

Run only against a disposable synthetic preview:

  npm run p1:preview -- --port 18788
  python scripts/folder-graph-qa.py --base-url http://127.0.0.1:18788 \
    --out-dir runtime/folder-graph-qa

The script exercises Chinese folders, two documents with the same basename,
path-qualified wiki links, relative Markdown links with angle/percent spaces,
folder and document moves, refresh, graph selection, WebGL/Canvas fallback,
and 1280/390/320 layouts. It refuses non-loopback URLs and performs no deploy
or real-data operation.
"""
from __future__ import annotations

import argparse
import json
import re
import time
from pathlib import Path
from urllib.parse import unquote, urlparse

from playwright.sync_api import Page, sync_playwright


def is_loopback(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return host in {"127.0.0.1", "localhost", "::1"}


class Recorder:
    def __init__(self) -> None:
        self.checks: list[dict] = []
        self.external: list[str] = []
        self.errors: list[str] = []
        self.console_errors: list[str] = []

    def check(self, name: str, condition: object, detail: object = "") -> None:
        ok = bool(condition)
        self.checks.append({"name": name, "ok": ok, "detail": detail if detail != "" else None})
        if not ok:
            raise AssertionError(f"CHECK_FAILED {name} ({detail})")

    def attach(self, page: Page, base_url: str) -> None:
        page.on("pageerror", lambda error: self.errors.append(f"{error}\n{getattr(error, 'stack', '')}"))
        page.on(
            "console",
            lambda message: self.console_errors.append(message.text)
            if message.type == "error" and "Failed to load resource" not in message.text
            else None,
        )
        page.on(
            "request",
            lambda request: self.external.append(request.url)
            if request.url.startswith(("http://", "https://"))
            and not request.url.startswith(base_url.rstrip("/") + "/")
            and request.url.rstrip("/") != base_url.rstrip("/")
            else None,
        )


def api_get(page: Page, path: str):
    return page.evaluate(
        """async (path) => {
          const response = await fetch(path, { headers: { "x-demo-principal": "admin-reviewer" } });
          if (!response.ok) throw new Error(`GET ${path} -> ${response.status}`);
          return await response.json();
        }""",
        path,
    )


def wait_shell(page: Page) -> None:
    page.wait_for_selector(".primary-nav", state="attached", timeout=30000)
    page.wait_for_selector("#sidebar-tree", state="attached", timeout=30000)


def wait_modal_closed(page: Page) -> None:
    page.wait_for_function("() => !document.querySelector('#modal-dialog')?.open", timeout=30000)


def wait_move_form_done(page: Page, form_id: str) -> None:
    """Wait for the move form to close or be replaced by a result dialog."""
    page.wait_for_function(
        """(id) => {
          const dialog = document.querySelector('#modal-dialog');
          return !dialog || !dialog.open || !document.getElementById(id);
        }""",
        arg=form_id,
        timeout=30000,
    )
    page.wait_for_timeout(250)


def wait_graph_ready(page: Page) -> None:
    page.wait_for_selector(".graph-shell[data-ready='1']", timeout=30000)
    page.wait_for_function(
        """() => {
          const h = document.querySelector('#main')?.__callerwikiGraphHandle;
          if (!h) return false;
          const s = h.getState();
          return !s.loading && ['done', 'idle', 'unavailable'].includes(s.layoutState);
        }""",
        timeout=90000,
    )


def graph_state(page: Page):
    return page.evaluate("() => document.querySelector('#main').__callerwikiGraphHandle.getState()")


def graph_api(page: Page, query: str = "scope=documents&large=1"):
    return api_get(page, f"/api/graph?{query}")


def close_result_dialog_if_open(page: Page) -> bool:
    if page.locator("#modal-dialog[open]").count():
        title = page.locator("#modal-title").inner_text()
        page.locator("#modal-dialog [data-close-modal]").first.click()
        wait_modal_closed(page)
        return True
    return False


def create_folder(page: Page, name: str) -> None:
    page.locator("#explorer-new-folder").click()
    page.wait_for_selector("#new-folder-form", state="visible")
    page.locator("#new-folder-name").fill(name)
    page.locator('input[name="new-folder-access"][value="team:alpha"]').check()
    page.locator("#new-folder-confirm").check()
    page.locator("#new-folder-submit").click()
    wait_modal_closed(page)
    page.wait_for_function(
        "(name) => [...document.querySelectorAll('[data-folder-item]')].some((el) => el.dataset.folderItem === name)",
        arg=name,
        timeout=30000,
    )


def create_doc(page: Page, folder: str | None, title: str, filename: str, content: str) -> None:
    previous_hash = page.evaluate("() => location.hash")
    if folder:
        button = page.locator(
            f'[data-explorer-action="folder-new-doc"][data-folder-path="{folder}"]'
        )
        button.click()
    else:
        page.locator("#new-doc-btn").click()
    page.wait_for_selector("#new-doc-form", state="visible")
    page.locator("#new-doc-folder").select_option(folder or "")
    page.locator("#new-title").fill(title)
    page.locator("#new-filename").fill(filename)
    page.locator("#new-content").fill(content)
    page.locator("#new-applies").fill("product=aurora")
    page.locator('input[name="new-access"][value="team:alpha"]').check()
    page.locator("#new-confirm").check()
    page.locator("#new-doc-submit").click()
    wait_modal_closed(page)
    page.wait_for_function(
        "(previous) => location.hash.startsWith('#/doc/') && location.hash !== previous",
        arg=previous_hash,
        timeout=30000,
    )
    page.wait_for_timeout(300)


def expand_folder(page: Page, path: str) -> None:
    toggle = page.locator(f'[data-folder-toggle="{path}"]').first
    if toggle.get_attribute("aria-expanded") != "true":
        toggle.click()
        page.wait_for_timeout(150)


def move_folder(page: Page, path: str, parent: str, name: str) -> bool:
    button = page.locator(
        f'[data-explorer-action="folder-menu"][data-folder-path="{path}"]'
    )
    button.click()
    page.wait_for_selector("#modal-dialog[open]", timeout=30000)
    page.locator('[data-folder-menu-action="move-folder"]').click()
    page.wait_for_selector("#move-folder-form", state="visible")
    page.locator("#move-folder-parent").select_option(parent)
    page.locator("#move-folder-name").fill(name)
    page.locator("#move-folder-submit").click()
    wait_move_form_done(page, "move-folder-form")
    return close_result_dialog_if_open(page)


def move_doc(page: Page, doc_id: str, parent: str, filename: str) -> bool:
    button = page.locator(f'[data-explorer-action="doc-menu"][data-doc-id="{doc_id}"]')
    button.click()
    page.wait_for_selector("#modal-dialog[open]", timeout=30000)
    page.locator('[data-doc-menu-action="move-doc"]').click()
    page.wait_for_selector("#move-doc-form", state="visible")
    page.locator("#move-doc-parent").select_option(parent)
    page.locator("#move-doc-name").fill(filename)
    page.locator("#move-doc-submit").click()
    wait_move_form_done(page, "move-doc-form")
    return close_result_dialog_if_open(page)


def rel_path(doc: dict) -> str:
    value = str(doc.get("path", ""))
    return value[len("vault/") :] if value.startswith("vault/") else value


def find_doc_id(docs: list, path: str) -> str:
    for doc in docs:
        if rel_path(doc) == path:
            return str(doc["docId"])
    raise AssertionError(f"document not found by path: {path}")


def graph_has_edge(graph: dict, source_doc_id: str, target_doc_id: str, kind: str | None = None) -> bool:
    source = f"doc:{source_doc_id}"
    target = f"doc:{target_doc_id}"
    return any(
        edge.get("source") == source
        and edge.get("target") == target
        and (kind is None or edge.get("kind") == kind)
        for edge in graph.get("edges", [])
    )


def graph_has_labeled_edge(
    graph: dict, source_doc_id: str, target_doc_id: str, kind: str, label: str
) -> bool:
    return any(
        edge.get("source") == f"doc:{source_doc_id}"
        and edge.get("target") == f"doc:{target_doc_id}"
        and edge.get("kind") == kind
        and edge.get("label") == label
        for edge in graph.get("edges", [])
    )


def desktop_flow(browser, base_url: str, out_dir: Path, rec: Recorder) -> dict:
    context = browser.new_context(
        viewport={"width": 1280, "height": 800},
        device_scale_factor=1,
        locale="zh-CN",
    )
    page = context.new_page()
    rec.attach(page, base_url)
    page.goto(base_url + "/", wait_until="domcontentloaded")
    wait_shell(page)
    page.wait_for_function(
        "() => document.querySelector('#side-user')?.textContent?.includes('admin-reviewer')",
        timeout=30000,
    )

    primary = page.evaluate(
        """() => [...document.querySelectorAll('.primary-nav .side-link[data-nav]')].map((el) => ({
          nav: el.dataset.nav, text: el.textContent.replace(/\\s+/g, ' ').trim()
        }))"""
    )
    rec.check(
        "desktop_primary_nav",
        [item["nav"] for item in primary] == ["library", "ai", "graph"],
        primary,
    )
    mobile_nav = page.evaluate(
        "() => [...document.querySelectorAll('.mobile-bottom a')].map((el) => el.dataset.nav)"
    )
    rec.check("desktop_mobile_nav_contract", mobile_nav == ["library", "search", "ai", "graph"], mobile_nav)

    # Long tree DOM proof: primary navigation and account footer stay fixed while
    # the explorer tree scrolls in its own column.
    tree_scroll = page.evaluate(
        """() => {
          const tree = document.querySelector('#sidebar-tree');
          for (let i = 0; i < 120; i += 1) {
            const row = document.createElement('div');
            row.className = 'explorer-item';
            row.textContent = '合成滚动条目 ' + i;
            tree.appendChild(row);
          }
          const primaryTop = document.querySelector('.primary-nav').getBoundingClientRect().top;
          const scroll = document.querySelector('#sidebar-scroll');
          scroll.scrollTop = scroll.scrollHeight;
          const primaryAfter = document.querySelector('.primary-nav').getBoundingClientRect().top;
          const graphRect = document.querySelector('[data-nav=graph]').getBoundingClientRect();
          const footer = document.querySelector('#side-user').getBoundingClientRect();
          return {
            stable: Math.abs(primaryTop - primaryAfter) < 1,
            scrolled: scroll.scrollTop > 0,
            graphVisible: graphRect.top >= 0 && graphRect.bottom <= innerHeight,
            footerVisible: footer.bottom <= innerHeight && footer.height > 0
          };
        }"""
    )
    rec.check(
        "desktop_tree_independent_scroll",
        tree_scroll["stable"] and tree_scroll["scrolled"] and tree_scroll["graphVisible"] and tree_scroll["footerVisible"],
        tree_scroll,
    )
    page.reload(wait_until="domcontentloaded")
    wait_shell(page)

    for folder in ["资料甲", "资料乙", "空白 目录", "归档"]:
        create_folder(page, folder)
    create_doc(page, "资料甲", "同名笔记", "同名笔记.md", "# 甲同名\n")
    create_doc(page, "资料乙", "同名笔记", "同名笔记.md", "# 乙同名\n")
    create_doc(
        page,
        "空白 目录",
        "目标 笔记",
        "目标 笔记.md",
        "# 目标笔记\n\n[返回入口](../入口.md)\n",
    )
    entry_body = "\n".join(
        [
            "# 入口",
            "[[资料甲/同名笔记|甲别名]]",
            "[[资料乙/同名笔记#乙节|乙别名]]",
            "[[同名笔记]]",
            "[空格](<空白 目录/目标 笔记.md>)",
            "[编码](空白%20目录/目标%20笔记.md)",
            "[缺失](空白%20目录/缺失.md)",
        ]
    )
    create_doc(page, None, "入口", "入口.md", entry_body)

    docs = api_get(page, "/api/docs")
    same_a_id = find_doc_id(docs, "资料甲/同名笔记.md")
    same_b_id = find_doc_id(docs, "资料乙/同名笔记.md")
    target_id = find_doc_id(docs, "空白 目录/目标 笔记.md")
    entry_id = find_doc_id(docs, "入口.md")
    rec.check(
        "browser_created_chinese_docs",
        all(doc_id for doc_id in (same_a_id, same_b_id, target_id, entry_id)),
        {"same_a": same_a_id, "same_b": same_b_id, "target": target_id, "entry": entry_id},
    )

    rec.check("before_graph_click_on_doc", "#/doc/" in page.url, page.url)
    page.locator('.primary-nav a[data-nav="graph"]').click()
    page.wait_for_function("() => location.hash.startsWith('#/graph')", timeout=30000)
    wait_graph_ready(page)
    rec.check("nav_from_doc_opens_graph", "#/graph" in page.url, page.url)
    page.evaluate("() => { location.hash = '#/graph?scope=documents'; }")
    page.wait_for_function(
        """() => {
          const handle = document.querySelector('#main')?.__callerwikiGraphHandle;
          const state = handle?.getState();
          return Boolean(state && !state.loading && !state.focus && state.data?.scope === 'documents');
        }""",
        timeout=30000,
    )
    rec.check("graph_route_opened", "#/graph" in page.url, page.url)
    wait_graph_ready(page)
    state = graph_state(page)
    rec.check("desktop_webgl_renderer", state["renderer"] == "sigma", state["renderer"])
    rec.check(
        "desktop_graph_has_new_nodes",
        {f"doc:{same_a_id}", f"doc:{same_b_id}", f"doc:{target_id}", f"doc:{entry_id}"}.issubset(
            set(state["data"]["nodeIds"])
        ),
        state["data"]["nodeIds"],
    )
    before_graph = graph_api(page)
    rec.check("graph_path_wiki_alias_to_a", graph_has_edge(before_graph, entry_id, same_a_id, "wiki"))
    rec.check("graph_path_wiki_to_b", graph_has_edge(before_graph, entry_id, same_b_id, "wiki"))
    rec.check(
        "graph_ambiguous_basename_not_fabricated",
        not graph_has_labeled_edge(before_graph, entry_id, same_a_id, "wiki", "同名笔记")
        and not graph_has_labeled_edge(before_graph, entry_id, same_b_id, "wiki", "同名笔记"),
    )
    rec.check(
        "graph_relative_markdown_spaces",
        graph_has_edge(before_graph, entry_id, target_id, "relative"),
    )
    relative_edges = [
        edge
        for edge in before_graph["edges"]
        if edge.get("source") == f"doc:{entry_id}"
        and edge.get("target") == f"doc:{target_id}"
        and edge.get("kind") == "relative"
    ]
    rec.check("graph_relative_duplicate_count", len(relative_edges) == 1 and relative_edges[0].get("count") == 2, relative_edges)
    ambiguous = [
        item for item in before_graph["diagnostics"]["ambiguous"] if item.get("sourceId") == f"doc:{entry_id}"
    ]
    unresolved = [
        item for item in before_graph["diagnostics"]["unresolved"] if item.get("sourceId") == f"doc:{entry_id}"
    ]
    rec.check("graph_ambiguous_diagnostic", any(item.get("target") == "同名笔记" for item in ambiguous), ambiguous)
    rec.check("graph_unresolved_diagnostic", len(unresolved) >= 1, len(unresolved))
    page.screenshot(path=str(out_dir / "desktop-graph-1280.png"))

    # Real graph UI click through the node list: the correct same-named target,
    # not the other document with the same basename, is opened.
    page.locator("#graph-list-toggle").click()
    page.wait_for_selector(f'#graph-list [data-node-id="doc:{same_a_id}"]', timeout=30000)
    page.locator(f'#graph-list [data-node-id="doc:{same_a_id}"]').click()
    page.wait_for_selector("#graph-detail-panel", state="visible", timeout=30000)
    page.locator('#graph-detail-panel button:has-text("打开文档")').click()
    page.wait_for_function("(id) => location.hash.startsWith('#/doc/' + id)", arg=same_a_id, timeout=30000)
    page.wait_for_function("() => document.querySelector('#main')?.innerText?.includes('甲同名')", timeout=30000)
    rec.check("graph_click_opens_same_a", same_a_id in page.url, page.url)
    rec.check("graph_click_does_not_open_same_b", "乙同名" not in page.locator("#main").inner_text())

    page.locator('.primary-nav a[data-nav="graph"]').click()
    page.wait_for_function("() => location.hash.startsWith('#/graph')", timeout=30000)
    wait_graph_ready(page)

    # Scope switch clears the local search draft, then fixed graph navigation
    # resets from knowledge back to documents.
    page.locator("#graph-search-input").fill("同名笔记")
    page.locator("[data-graph-tab='knowledge']").click()
    page.wait_for_function(
        "() => document.querySelector('#main')?.__callerwikiGraphHandle?.getState().scope === 'knowledge'",
        timeout=30000,
    )
    page.wait_for_function(
        "() => document.querySelector('#graph-search-input')?.value === ''", timeout=30000
    )
    rec.check("scope_switch_clears_search_draft", True)
    page.locator('.primary-nav a[data-nav="graph"]').click()
    page.wait_for_function(
        "() => document.querySelector('#main')?.__callerwikiGraphHandle?.getState().scope === 'documents'",
        timeout=30000,
    )
    wait_graph_ready(page)
    rec.check("graph_nav_resets_from_knowledge", graph_state(page)["scope"] == "documents")

    # Move the folder from the graph route. This refreshes docs and remounts
    # the graph so folder options/paths do not stay stale.
    close_result_dialog_if_open(page)
    had_report = move_folder(page, "资料甲", "归档", "资料甲")
    page.wait_for_timeout(500)
    wait_graph_ready(page)
    after_move_state = graph_state(page)
    folder_options = page.locator("#graph-folder option").all_inner_texts()
    rec.check("graph_folder_options_refresh", any("归档/资料甲" in value.lower() for value in folder_options), folder_options)
    after_move_graph = graph_api(page)
    rec.check("after_folder_move_keeps_wiki_a", graph_has_edge(after_move_graph, entry_id, same_a_id, "wiki"))
    rec.check("after_folder_move_keeps_explicit_wiki_b", graph_has_edge(after_move_graph, entry_id, same_b_id, "wiki"))
    moved_entry = api_get(page, f"/api/docs/{entry_id}")
    rec.check("folder_move_rewrites_path_wiki_alias", "[[归档/资料甲/同名笔记|甲别名]]" in moved_entry["content"])
    rec.check("folder_move_keeps_ambiguous_basename", "[[同名笔记]]" in moved_entry["content"])
    rec.check("graph_remounted_after_folder_move", after_move_state["renderer"] is not None, after_move_state["renderer"])
    page.screenshot(path=str(out_dir / "desktop-graph-after-folder-move.png"))
    close_result_dialog_if_open(page)

    # Move/rename the Markdown target from the explorer. The original source
    # Markdown must be repaired, not only the graph representation.
    expand_folder(page, "空白 目录")
    rec.check("before_document_move", True, {"url": page.url, "dialog_open": page.locator("#modal-dialog[open]").count()})
    move_doc(page, target_id, "归档", "改名 目标.md")
    rec.check("after_document_move_dialog", True, {"url": page.url, "dialog_open": page.locator("#modal-dialog[open]").count()})
    page.wait_for_timeout(600)
    page.wait_for_function("(id) => location.hash.includes(id)", arg=target_id, timeout=30000)
    rec.check("document_move_keeps_stable_id", target_id in page.url, page.url)
    page.wait_for_function("() => document.querySelector('#main')?.innerText?.includes('目标 笔记')", timeout=30000)
    docs_after = api_get(page, "/api/docs")
    moved_target = next(doc for doc in docs_after if doc["docId"] == target_id)
    moved_a = next(doc for doc in docs_after if doc["docId"] == same_a_id)
    rec.check("fns_name_target_moved", rel_path(moved_target) == "归档/改名 目标.md", rel_path(moved_target))
    rec.check("fns_name_same_a_moved", rel_path(moved_a) == "归档/资料甲/同名笔记.md", rel_path(moved_a))
    moved_entry = api_get(page, f"/api/docs/{entry_id}")
    repaired = moved_entry["content"]
    rec.check("markdown_repair_angle_space", "[空格](<归档/改名 目标.md>)" in repaired, repaired)
    rec.check("markdown_repair_keeps_missing", "[缺失](空白%20目录/缺失.md)" in repaired)
    encoded_match = re.search(r"\[编码\]\(([^)]+)\)", repaired)
    rec.check(
        "markdown_repair_percent_path",
        bool(encoded_match)
        and unquote(encoded_match.group(1)) == "归档/改名 目标.md"
        and "%2520" not in encoded_match.group(1),
        encoded_match.group(1) if encoded_match else None,
    )
    after_rename_graph = graph_api(page)
    rec.check("graph_after_document_move_keeps_relative_edges", graph_has_edge(after_rename_graph, entry_id, target_id, "relative"))
    rec.check("graph_after_document_move_keeps_wiki_alias", graph_has_edge(after_rename_graph, entry_id, same_a_id, "wiki"))
    rec.check(
        "graph_after_document_move_no_b_edge",
        not graph_has_labeled_edge(after_rename_graph, entry_id, same_b_id, "wiki", "同名笔记")
        and not graph_has_labeled_edge(after_rename_graph, entry_id, same_a_id, "wiki", "同名笔记"),
        "no edge fabricated from the ambiguous basename link",
    )
    ambiguous_after = [
        item for item in after_rename_graph["diagnostics"]["ambiguous"] if item.get("sourceId") == f"doc:{entry_id}"
    ]
    rec.check("graph_after_move_still_reports_ambiguity", any(item.get("target") == "同名笔记" for item in ambiguous_after))

    # Refresh the moved document and then the graph; state survives reload.
    page.reload(wait_until="domcontentloaded")
    wait_shell(page)
    page.wait_for_function("(id) => location.hash.includes(id)", arg=target_id, timeout=30000)
    page.wait_for_function("() => document.querySelector('#main')?.innerText?.includes('目标 笔记')", timeout=30000)
    page.evaluate("() => { location.hash = '#/graph?scope=documents'; }")
    page.wait_for_function(
        """() => {
          const handle = document.querySelector('#main')?.__callerwikiGraphHandle;
          const state = handle?.getState();
          return Boolean(state && !state.loading && !state.focus && state.data?.scope === 'documents');
        }""",
        timeout=30000,
    )
    wait_graph_ready(page)
    refreshed_graph = graph_api(page)
    rec.check("refresh_keeps_relative_edge", graph_has_edge(refreshed_graph, entry_id, target_id, "relative"))
    rec.check("refresh_keeps_wiki_alias_edge", graph_has_edge(refreshed_graph, entry_id, same_a_id, "wiki"))
    page.locator("#graph-list-toggle").click()
    page.wait_for_selector(f'#graph-list [data-node-id="doc:{same_a_id}"]', timeout=30000)
    page.locator(f'#graph-list [data-node-id="doc:{same_a_id}"]').click()
    page.locator('#graph-detail-panel button:has-text("打开文档")').click()
    page.wait_for_function("(id) => location.hash.startsWith('#/doc/' + id)", arg=same_a_id, timeout=30000)
    page.wait_for_function("() => document.querySelector('#main')?.innerText?.includes('甲同名')", timeout=30000)
    rec.check("post_refresh_graph_click_stable_same_a", same_a_id in page.url, page.url)

    context.close()
    return {
        "same_a_id": same_a_id,
        "same_b_id": same_b_id,
        "target_id": target_id,
        "entry_id": entry_id,
        "folder_move_report_dialog": had_report,
        "renderer": state["renderer"],
        "nodes": state["data"]["nodeCount"],
        "edges": state["data"]["edgeCount"],
        "primary_nav": primary,
    }


def fallback_flow(browser, base_url: str, out_dir: Path, rec: Recorder, ids: dict) -> None:
    no_webgl = """(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        const name = String(type).toLowerCase();
        if (name === 'webgl' || name === 'webgl2' || name === 'experimental-webgl') return null;
        return original.call(this, type, ...args);
      };
    })();"""
    context = browser.new_context(viewport={"width": 1280, "height": 800}, locale="zh-CN")
    context.add_init_script(no_webgl)
    page = context.new_page()
    rec.attach(page, base_url)
    page.goto(base_url + "/#/graph?scope=documents", wait_until="domcontentloaded")
    wait_shell(page)
    wait_graph_ready(page)
    state = graph_state(page)
    rec.check("fallback_canvas_renderer", state["renderer"] == "canvas", state["renderer"])
    rec.check("fallback_canvas_present", page.locator("canvas.graph-canvas-element").count() >= 1)
    page.locator("#graph-list-toggle").click()
    page.wait_for_selector(f'#graph-list [data-node-id="doc:{ids["same_a_id"]}"]', timeout=30000)
    page.locator(f'#graph-list [data-node-id="doc:{ids["same_a_id"]}"]').click()
    page.wait_for_selector("#graph-detail-panel", state="visible", timeout=30000)
    page.locator('#graph-detail-panel button:has-text("打开文档")').click()
    page.wait_for_function("(id) => location.hash.startsWith('#/doc/' + id)", arg=ids["same_a_id"], timeout=30000)
    page.wait_for_function("() => document.querySelector('#main')?.innerText?.includes('甲同名')", timeout=30000)
    rec.check("fallback_click_same_a", ids["same_a_id"] in page.url)
    page.screenshot(path=str(out_dir / "desktop-graph-canvas-fallback.png"))
    context.close()

    worker_off = "Object.defineProperty(window, 'Worker', { value: undefined, configurable: true });"
    context = browser.new_context(viewport={"width": 1280, "height": 800}, locale="zh-CN")
    context.add_init_script(worker_off)
    page = context.new_page()
    rec.attach(page, base_url)
    page.goto(base_url + "/#/graph?scope=documents", wait_until="domcontentloaded")
    wait_shell(page)
    wait_graph_ready(page)
    state = graph_state(page)
    rec.check("worker_unavailable_static_graph", state["workerUnavailable"] is True, state["workerUnavailable"])
    page.screenshot(path=str(out_dir / "desktop-graph-worker-static.png"))
    context.close()


def mobile_flow(browser, base_url: str, out_dir: Path, rec: Recorder, width: int, height: int) -> dict:
    context = browser.new_context(
        viewport={"width": width, "height": height},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        locale="zh-CN",
    )
    page = context.new_page()
    rec.attach(page, base_url)
    page.goto(base_url + "/", wait_until="domcontentloaded")
    wait_shell(page)
    page.wait_for_function(
        "() => document.querySelector('#side-user')?.textContent?.includes('admin-reviewer')",
        timeout=30000,
    )
    page.locator("#open-nav").click()
    page.wait_for_function("() => document.body.classList.contains('nav-open')", timeout=10000)
    page.wait_for_function(
        """() => {
          const transform = getComputedStyle(document.querySelector('#sidebar')).transform;
          return transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)';
        }""",
        timeout=5000,
    )
    drawer = page.evaluate(
        """() => {
          const sidebar = document.querySelector('#sidebar').getBoundingClientRect();
          const tree = document.querySelector('#sidebar-scroll');
          const primary = [...document.querySelectorAll('.primary-nav .side-link')].map((el) => el.dataset.nav);
          const folders = [...document.querySelectorAll('[data-folder-item]')].map((el) => el.dataset.folderItem);
          return {
            sidebarRight: sidebar.right, sidebarLeft: sidebar.left,
            width: innerWidth, primary, folders, treeScrollable: tree.scrollHeight >= tree.clientHeight
          };
        }"""
    )
    rec.check("mobile_drawer_inside_viewport", drawer["sidebarLeft"] >= -1 and drawer["sidebarRight"] <= width + 1, drawer)
    rec.check("mobile_drawer_has_two_feature_nav", drawer["primary"] == ["library", "ai", "graph"], drawer["primary"])
    rec.check("mobile_drawer_has_folder_data", any("资料甲" in item for item in drawer["folders"]), drawer["folders"])
    page.keyboard.press("Escape")
    page.wait_for_function("() => !document.body.classList.contains('nav-open')", timeout=10000)
    page.locator('.mobile-bottom a[data-nav="graph"]').click()
    page.wait_for_function("() => location.hash.startsWith('#/graph')", timeout=30000)
    wait_graph_ready(page)
    metrics = page.evaluate(
        """() => {
          const stage = document.querySelector('#graph-stage').getBoundingClientRect();
          const bottom = document.querySelector('.mobile-bottom').getBoundingClientRect();
          const shell = document.querySelector('.graph-shell').getBoundingClientRect();
          return {
            stageBottom: stage.bottom, bottomTop: bottom.top, shellBottom: shell.bottom,
            viewportHeight: innerHeight, scrollWidth: document.documentElement.scrollWidth,
            innerWidth, renderer: document.querySelector('#main').__callerwikiGraphHandle.getState().renderer
          };
        }"""
    )
    rec.check(
        f"mobile_{width}_graph_above_bottom_nav",
        metrics["stageBottom"] <= metrics["bottomTop"] + 1 and metrics["shellBottom"] <= metrics["bottomTop"] + 1,
        metrics,
    )
    rec.check(f"mobile_{width}_no_horizontal_overflow", metrics["scrollWidth"] <= metrics["innerWidth"], metrics)
    page.locator("#graph-list-toggle").click()
    page.wait_for_selector("#graph-list [data-node-id^='doc:']", state="visible", timeout=30000)
    page.locator("#graph-list [data-node-id^='doc:']").first.click()
    page.wait_for_selector("#graph-detail-panel", state="visible", timeout=30000)
    detail = page.evaluate(
        """() => {
          const rect = document.querySelector('#graph-detail-panel').getBoundingClientRect();
          const bottom = document.querySelector('.mobile-bottom').getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
            navTop: bottom.top, width: innerWidth, height: innerHeight,
            visible: getComputedStyle(document.querySelector('#graph-detail-panel')).visibility };
        }"""
    )
    rec.check(
        f"mobile_{width}_detail_inside_viewport",
        detail["left"] >= -1
        and detail["right"] <= width + 1
        and detail["top"] >= -1
        and detail["bottom"] <= detail["navTop"] + 1,
        detail,
    )
    page.screenshot(path=str(out_dir / f"mobile-{width}-graph-detail.png"))
    context.close()
    return metrics


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:18788")
    parser.add_argument("--out-dir", default="runtime/folder-graph-qa")
    parser.add_argument("--browser-channel", default="chrome")
    args = parser.parse_args()
    base_url = args.base_url.rstrip("/")
    if not is_loopback(base_url):
        raise SystemExit("refusing non-loopback target; use a disposable synthetic preview only")
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    started = time.time()
    rec = Recorder()
    report: dict = {}
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel=args.browser_channel, headless=True, args=["--no-sandbox"])
            try:
                report["desktop"] = desktop_flow(browser, base_url, out_dir, rec)
                fallback_flow(browser, base_url, out_dir, rec, report["desktop"])
                report["mobile_390"] = mobile_flow(browser, base_url, out_dir, rec, 390, 844)
                report["mobile_320"] = mobile_flow(browser, base_url, out_dir, rec, 320, 568)
            finally:
                browser.close()
        rec.check("no_external_requests", len(rec.external) == 0, rec.external)
        rec.check("no_page_errors", len(rec.errors) == 0, rec.errors)
        rec.check("no_console_errors", len(rec.console_errors) == 0, rec.console_errors)
        report["ok"] = True
    except Exception as error:  # pragma: no cover - failure evidence is the point
        report["ok"] = False
        report["failure"] = str(error)
    report.update(
        {
            "checks": rec.checks,
            "checks_passed": sum(1 for check in rec.checks if check["ok"]),
            "checks_total": len(rec.checks),
            "external_requests": rec.external,
            "page_errors": rec.errors,
            "console_errors": rec.console_errors,
            "duration_seconds": round(time.time() - started, 2),
            "synthetic_loopback_only": True,
        }
    )
    (out_dir / "browser-qa.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("ok", "checks_passed", "checks_total", "external_requests", "duration_seconds")}, ensure_ascii=False))
    if not report["ok"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
