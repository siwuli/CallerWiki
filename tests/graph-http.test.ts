import test from "node:test";
import assert from "node:assert/strict";
import { startP1HttpServer } from "../src/http-p1.ts";
import { FIXTURE_VAULT, approveCleanCandidates, principal, setupBaseline } from "./helpers.ts";
import { createP1TestContext, P1HttpClient, TEST_OWNER_PASSWORD } from "./p1-http-helpers.ts";

test("graph HTTP: protected API, self-hosted assets, CSP and demo ACL boundaries", async (t) => {
  const base = await setupBaseline();
  const started = await startP1HttpServer(base.service, { mode: "demo", host: "127.0.0.1", port: 0 });
  t.after(async () => {
    await new Promise<void>((resolve, reject) => started.server.close((error) => (error ? reject(error) : resolve())));
    base.cleanup();
  });

  const noAuth = await fetch(`${started.url}/api/graph?scope=documents`);
  assert.equal(noAuth.status, 401);
  const adminHeaders = { "x-demo-principal": "admin-reviewer" };
  const alphaHeaders = { "x-demo-principal": "alpha-reader" };
  const betaHeaders = { "x-demo-principal": "beta-reader" };

  const documents = await fetch(`${started.url}/api/graph?scope=documents`, { headers: alphaHeaders });
  assert.equal(documents.status, 200);
  assert.match(documents.headers.get("content-type") ?? "", /application\/json/);
  const documentGraph = await documents.json();
  assert.equal(documentGraph.scope, "documents");
  assert.equal(JSON.stringify(documentGraph).includes("钴蓝"), false);
  assert.equal(JSON.stringify(documentGraph).includes("doc-cobalt-lab"), false);
  assert.ok(documentGraph.nodes.some((node: any) => node.docId === "doc-aurora-gateway"));
  assert.equal(documentGraph.nodes.some((node: any) => node.docId === "doc-cobalt-lab"), false);

  const hiddenFocus = await fetch(
    `${started.url}/api/graph?scope=documents&focus=doc:doc-cobalt-lab&depth=2`,
    { headers: alphaHeaders }
  );
  assert.equal(hiddenFocus.status, 200);
  const hiddenGraph = await hiddenFocus.json();
  assert.equal(hiddenGraph.nodes.length, 0);
  assert.equal(hiddenGraph.summary.eligibleNodes, 0);
  assert.equal(JSON.stringify(hiddenGraph).includes("钴蓝"), false);

  const betaKnowledge = await fetch(`${started.url}/api/graph?scope=knowledge`, { headers: betaHeaders });
  assert.equal(betaKnowledge.status, 200);
  const betaGraph = await betaKnowledge.json();
  assert.equal(JSON.stringify(betaGraph).includes("青禾账本"), false);
  assert.equal(JSON.stringify(betaGraph).includes("晨星网关"), false);
  assert.ok(betaGraph.edges.every((edge: any) => edge.kind === "evidence" || edge.kind === "relation"));

  const adminGraph = await fetch(`${started.url}/api/graph?scope=knowledge`, { headers: adminHeaders });
  assert.equal(adminGraph.status, 200);
  const adminKnowledge = await adminGraph.json();
  assert.equal(JSON.stringify(adminKnowledge).includes("钴蓝"), true);

  const invalid = await fetch(`${started.url}/api/graph?scope=knowledge&status=stale`, { headers: adminHeaders });
  assert.equal(invalid.status, 422);
  assert.equal(invalid.headers.get("cache-control"), "no-store");

  const root = await fetch(`${started.url}/`);
  assert.equal(root.status, 200);
  const csp = root.headers.get("content-security-policy") ?? "";
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /worker-src 'self'/, "external same-origin worker is covered by CSP fallback");
  assert.equal(/unsafe-inline|unsafe-eval|blob:/.test(csp), false);
  for (const [path, mime] of [
    ["/assets/graph.js", /javascript/],
    ["/assets/graph-worker.js", /javascript/],
    ["/assets/graph.css", /text\/css/]
  ] as const) {
    const response = await fetch(`${started.url}${path}`);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get("content-type") ?? "", mime);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.ok((await response.text()).length > 1000);
  }
});

test("graph HTTP production: scoped tokens cannot cross docs/knowledge capabilities", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    await ctx.closeServer();
    await ctx.close();
  });
  await ctx.service.seedFromDirectory(FIXTURE_VAULT);
  await ctx.service.compileCandidates();
  await approveCleanCandidates(ctx.service, principal("admin-reviewer"));

  const owner = new P1HttpClient(ctx.baseUrl);
  assert.equal((await owner.login("owner", TEST_OWNER_PASSWORD)).status, 200);
  const knowledgeToken = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: { label: "graph knowledge only", capabilities: ["knowledge:read"], dataScopes: ["team:alpha", "team:beta", "team:gamma"] }
  });
  assert.equal(knowledgeToken.status, 201);
  const knowledgeHeaders = { Authorization: `Bearer ${knowledgeToken.json.token}` };
  const docsToken = await owner.request("/api/auth/tokens", {
    method: "POST",
    body: { label: "graph docs only", capabilities: ["docs:read"], dataScopes: ["team:alpha", "team:beta", "team:gamma"] }
  });
  assert.equal(docsToken.status, 201);
  const docsHeaders = { Authorization: `Bearer ${docsToken.json.token}` };

  const client = new P1HttpClient(ctx.baseUrl);
  const knowledge = await client.request("/api/graph?scope=knowledge", { headers: knowledgeHeaders });
  assert.equal(knowledge.status, 200);
  assert.ok(knowledge.json.nodes.some((node: any) => node.kind === "fact"));
  const sources = knowledge.json.nodes.filter((node: any) => node.kind === "source");
  assert.ok(sources.length > 0);
  assert.ok(sources.every((node: any) => node.title === node.docId && node.path === undefined && node.folder === undefined));
  assert.equal((await client.request("/api/graph?scope=documents", { headers: knowledgeHeaders })).status, 403);

  const documents = await client.request("/api/graph?scope=documents", { headers: docsHeaders });
  assert.equal(documents.status, 200);
  assert.ok(documents.json.nodes.some((node: any) => node.docId === "doc-aurora-gateway"));
  assert.equal((await client.request("/api/graph?scope=knowledge", { headers: docsHeaders })).status, 403);
  assert.equal((await client.request("/api/graph?scope=documents")).status, 401);
  assert.equal((await client.request("/api/graph?scope=documents", { method: "POST", body: {}, csrf: false, headers: docsHeaders })).status, 404);
});
