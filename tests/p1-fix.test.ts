import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { FnsClientError } from "../src/fns-client.ts";
import { formatFnsSmokeFailure } from "../scripts/fns-smoke.ts";
import { principal } from "./helpers.ts";
import { createFnsTestContext } from "./p1-helpers.ts";

interface FixturePagePayload {
  list: unknown[] | null;
  pager?: { page: number; pageSize: number; totalRows: number };
}

test("FNS 3.7.2 DTO 空页 list:null：12 篇 5/5/2、附件非空边界与空库空页可双读，撤回回归入口保持", async (t) => {
  const ctx = await createFnsTestContext({ pageSize: 5, emptyListMode: "null" });
  t.after(() => ctx.close());
  const observed: Array<{ pathname: string; page: number; shape: string; totalRows: number | undefined }> = [];
  ctx.fixture.hooks.afterListPage = (request, payload) => {
    if (request.method !== "GET" || (request.pathname !== "/api/notes" && request.pathname !== "/api/files")) {
      return;
    }
    observed.push({
      pathname: request.pathname,
      page: Number(request.query.get("page")),
      shape:
        payload.list === null
          ? "null"
          : Array.isArray(payload.list)
            ? `array:${payload.list.length}`
            : "invalid",
      totalRows: payload.pager?.totalRows
    });
  };

  const report = await ctx.sync.sync();
  assert.equal(report.status.state, "ok");
  assert.equal(report.status.notes, 12);
  assert.equal(report.status.attachments, 3);
  assert.equal(report.commit.reconcile.created, 12);
  assert.equal((await ctx.service.listDocs(principal("admin-reviewer"))).length, 12);

  const noteTrace = observed
    .filter((entry) => entry.pathname === "/api/notes")
    .map((entry) => `${entry.page}:${entry.shape}:${entry.totalRows}`);
  assert.deepEqual(noteTrace, [
    "1:array:5:12",
    "2:array:5:12",
    "3:array:2:12",
    "4:null:12",
    "1:array:5:12",
    "2:array:5:12",
    "3:array:2:12",
    "4:null:12",
    "1:array:5:12",
    "2:array:5:12",
    "3:array:2:12",
    "4:null:12",
    "1:array:5:12",
    "2:array:5:12",
    "3:array:2:12",
    "4:null:12"
  ]);
  const fileTrace = observed
    .filter((entry) => entry.pathname === "/api/files")
    .map((entry) => `${entry.page}:${entry.shape}:${entry.totalRows}`);
  assert.deepEqual(fileTrace, ["1:array:3:3", "2:null:3", "1:array:3:3", "2:null:3"]);

  const empty = await createFnsTestContext({ loadFixture: false, pageSize: 5, emptyListMode: "null" });
  t.after(() => empty.close());
  const emptyObserved: string[] = [];
  empty.fixture.hooks.afterListPage = (request, payload) => {
    if (request.method === "GET" && (request.pathname === "/api/notes" || request.pathname === "/api/files")) {
      emptyObserved.push(
        `${request.pathname}:${request.query.get("page")}:${payload.list === null ? "null" : "array"}:${payload.pager?.totalRows}`
      );
    }
  };

  const emptyNotes = await empty.client.fetchConsistentNotes();
  assert.deepEqual(emptyNotes.notes, []);
  assert.equal(emptyNotes.pagesRead, 2);
  await assert.rejects(
    () => empty.client.fetchConsistentFiles(["missing.txt"]),
    (error: any) => error instanceof FnsClientError && error.code === "FNS_ATTACHMENT_MISSING"
  );
  assert.deepEqual(emptyObserved, [
    "/api/notes:1:null:0",
    "/api/notes:2:null:0",
    "/api/notes:1:null:0",
    "/api/notes:2:null:0",
    "/api/files:1:null:0",
    "/api/files:2:null:0"
  ]);
  // Existing A→B→withdraw-B regression remains in p1-fns.test.ts and is executed
  // in the same suite; this new mode must not weaken revision/withdrawal logic.
  assert.equal(empty.fixture.requests.filter((entry) => entry.pathname === "/api/note").length, 0);
});

test("FNS 空页 list:null 仅接受零期望且精确 pager；缺失、畸形、非零 null 与计数/总量改变均拒绝", async (t) => {
  const ctx = await createFnsTestContext({ pageSize: 5, emptyListMode: "null" });
  t.after(() => ctx.close());
  const fileNames = [...ctx.fixture.files.keys()].map((file) => path.basename(file));
  assert.equal(fileNames.length, 3);

  async function expectNotes(code: string, page: number, mutate: (payload: FixturePagePayload) => void): Promise<void> {
    ctx.fixture.hooks.afterListPage = (request, payload) => {
      if (request.pathname === "/api/notes" && Number(request.query.get("page")) === page) {
        mutate(payload as FixturePagePayload);
      }
    };
    try {
      await assert.rejects(
        () => ctx.client.fetchConsistentNotes(),
        (error: any) => error instanceof FnsClientError && error.code === code
      );
    } finally {
      ctx.fixture.hooks.afterListPage = undefined;
    }
  }

  async function expectFiles(code: string, page: number, mutate: (payload: FixturePagePayload) => void): Promise<void> {
    ctx.fixture.hooks.afterListPage = (request, payload) => {
      if (request.pathname === "/api/files" && Number(request.query.get("page")) === page) {
        mutate(payload as FixturePagePayload);
      }
    };
    try {
      await assert.rejects(
        () => ctx.client.fetchConsistentFiles(fileNames),
        (error: any) => error instanceof FnsClientError && error.code === code
      );
    } finally {
      ctx.fixture.hooks.afterListPage = undefined;
    }
  }

  await expectNotes("FNS_PROTOCOL_ERROR", 1, (payload) => {
    (payload as { list?: unknown }).list = undefined;
  });
  await expectNotes("FNS_PROTOCOL_ERROR", 1, (payload) => {
    (payload as { list?: unknown }).list = "not-an-array";
  });
  await expectNotes("FNS_PROTOCOL_ERROR", 1, (payload) => {
    (payload as { list?: unknown }).list = {};
  });
  await expectNotes("FNS_PROTOCOL_ERROR", 1, (payload) => {
    payload.pager = undefined;
  });
  await expectNotes("FNS_PAGINATION_INVALID", 1, (payload) => {
    payload.list = null;
  });
  await expectNotes("FNS_PAGINATION_INVALID", 1, (payload) => {
    if (Array.isArray(payload.list)) payload.list.pop();
  });
  await expectNotes("FNS_PAGINATION_INVALID", 1, (payload) => {
    if (payload.pager) payload.pager.totalRows = 2;
  });
  await expectNotes("FNS_PAGINATION_INVALID", 4, (payload) => {
    payload.list = null;
    if (payload.pager) payload.pager.page = 5;
  });
  await expectNotes("FNS_PAGINATION_CHANGED", 2, (payload) => {
    if (payload.pager) payload.pager.totalRows = 11;
  });
  await expectNotes("FNS_PAGINATION_INVALID", 4, (payload) => {
    payload.list = null;
    if (payload.pager) payload.pager.totalRows = 11;
  });
  await expectNotes("FNS_PAGINATION_INVALID", 4, (payload) => {
    (payload as { list?: unknown }).list = undefined;
  });

  await expectFiles("FNS_PROTOCOL_ERROR", 1, (payload) => {
    (payload as { list?: unknown }).list = undefined;
  });
  await expectFiles("FNS_PAGINATION_INVALID", 1, (payload) => {
    payload.list = null;
  });
  await expectFiles("FNS_PAGINATION_INVALID", 2, (payload) => {
    (payload as { list?: unknown }).list = "not-an-array";
  });
  await expectFiles("FNS_PAGINATION_INVALID", 2, (payload) => {
    if (payload.pager) payload.pager.totalRows = 2;
  });
});

test("FNS smoke 错误只保留安全错误类型/HTTP/数值 upstreamCode，不泄漏 token、路径或上游消息", () => {
  const sensitive = "provider message token=synthetic-secret-value path=/private/synthetic/note.md";
  const providerError = new FnsClientError("FNS_BUSINESS_ERROR", sensitive, 502, 307);
  const line = formatFnsSmokeFailure(providerError);
  assert.equal(line, "FNS smoke failed: FNS_BUSINESS_ERROR (HTTP 502, providerCode=307)");
  assert.equal(line.includes("synthetic-secret-value"), false);
  assert.equal(line.includes("/private/"), false);
  assert.equal(line.includes("provider message"), false);
  const unknown = formatFnsSmokeFailure(new Error("token=synthetic-secret-value path=/private/note.md"));
  assert.equal(unknown, "FNS smoke failed: SMOKE_ERROR");
  assert.equal(unknown.includes("synthetic-secret-value"), false);
});
