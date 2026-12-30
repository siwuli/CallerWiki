import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { FIXTURE_QUERIES, principal, setupBaseline } from "./helpers.ts";

interface AnnotatedQuery {
  id: string;
  principal: string;
  query: string;
  appliesTo?: Record<string, string>;
  expected: {
    empty?: boolean;
    topKey?: string;
    keysInclude?: string[];
    keysExclude?: string[];
  };
}

const fixture = JSON.parse(fs.readFileSync(FIXTURE_QUERIES, "utf8")) as {
  version: number;
  queries: AnnotatedQuery[];
};

test("20 道标注查询问题经只读 search 全部符合预期", async (t) => {
  assert.equal(fixture.queries.length, 20);
  const base = await setupBaseline();
  t.after(() => base.cleanup());

  for (const annotated of fixture.queries) {
    await t.test(
      `${annotated.id} [${annotated.principal}] ${annotated.query}${annotated.appliesTo ? ` ${JSON.stringify(annotated.appliesTo)}` : ""}`,
      async () => {
        const actor = principal(annotated.principal);
        const response = await base.service.searchKnowledge(actor, annotated.query, {
          appliesTo: annotated.appliesTo,
          includeStale: false
        });
        const keys = response.results.map((item) => item.key);
        if (annotated.expected.empty === true) {
          assert.equal(response.total, 0, `应无命中，实际 keys=${JSON.stringify(keys)}`);
        }
        for (const key of annotated.expected.keysInclude ?? []) {
          assert.ok(keys.includes(key), `应包含 ${key}，实际 keys=${JSON.stringify(keys)}`);
        }
        for (const key of annotated.expected.keysExclude ?? []) {
          assert.equal(keys.includes(key), false, `不应包含 ${key}，实际 keys=${JSON.stringify(keys)}`);
        }
        if (annotated.expected.topKey) {
          assert.equal(response.results[0]?.key, annotated.expected.topKey, `topKey 应为 ${annotated.expected.topKey}，实际 keys=${JSON.stringify(keys)}`);
        }
        for (const item of response.results) {
          assert.equal(item.status, "published");
          assert.equal(item.freshness, "fresh");
          assert.ok(item.currentVersion >= 1);
          assert.ok(item.evidence.length >= 1);
          assert.ok(item.evidence.every((evidence) => evidence.locator.startsWith("callerwiki://source/")));
          assert.equal(JSON.stringify(item).includes("TEST-ONLY-SYNTHETIC-VALUE"), false);
        }
      }
    );
  }
});
