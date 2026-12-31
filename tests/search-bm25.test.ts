import test from "node:test";
import assert from "node:assert/strict";
import {
  Bm25Index,
  buildBm25Index,
  cosineSimilarity,
  evaluateExactSearchMatch,
  tokenizeBm25
} from "../src/search.ts";
import type { Bm25Document } from "../src/search.ts";

function doc(
  itemId: string,
  statement: string,
  extra: Partial<Pick<Bm25Document, "title" | "key" | "appliesTo">> = {}
): Bm25Document {
  return {
    itemId,
    title: extra.title ?? "",
    statement,
    key: extra.key ?? "",
    appliesTo: extra.appliesTo ?? {}
  };
}

test("BM25 分词：NFKC、中文二元组、完整技术标识符与数字", () => {
  const tokens = tokenizeBm25("ＡＰＩ_v2.4.1 默认端口 ERR_TLS_CERT_ALTNAME_INVALID ６０ 秒");
  assert.ok(tokens.includes("api_v2.4.1"), "NFKC + lowercase keeps a complete technical identifier");
  assert.ok(tokens.includes("api"), "identifier components remain searchable");
  assert.ok(tokens.includes("v2"));
  assert.ok(tokens.includes("4"));
  assert.ok(tokens.includes("1"));
  assert.ok(tokens.includes("err_tls_cert_altname_invalid"));
  assert.ok(tokens.includes("tls"));
  assert.ok(tokens.includes("默认"));
  assert.ok(tokens.includes("认端"));
  assert.ok(tokens.includes("端口"));
  assert.ok(tokens.includes("60"), "full-width numbers normalize to ASCII");
  assert.ok(tokens.includes("秒"));
  assert.equal(tokens.includes("默认端口"), false, "Han runs are indexed as overlapping bigrams, not one opaque token");
});

test("BM25 使用真实 TF、DF/IDF 与文档长度归一化", () => {
  const docs = [
    doc("item-a", "alpha alpha beta"),
    doc("item-b", "alpha gamma delta epsilon"),
    doc("item-c", "beta gamma")
  ];
  const index = new Bm25Index(docs, { k1: 1.2, b: 0.75 });
  const scores = index.scoreBm25("alpha");
  const averageLength = (3 + 4 + 2) / 3;
  const idf = Math.log(1 + (3 - 2 + 0.5) / (2 + 0.5));
  const expectedA =
    4 * idf * ((2 * (1.2 + 1)) / (2 + 1.2 * (1 - 0.75 + 0.75 * (3 / averageLength))));
  const expectedB =
    4 * idf * ((1 * (1.2 + 1)) / (1 + 1.2 * (1 - 0.75 + 0.75 * (4 / averageLength))));
  assert.ok(Math.abs((scores.get("item-a") ?? 0) - expectedA) < 1e-12, "TF=2 receives the standard BM25 contribution");
  assert.ok(Math.abs((scores.get("item-b") ?? 0) - expectedB) < 1e-12);
  assert.ok((scores.get("item-a") ?? 0) > (scores.get("item-b") ?? 0));
  assert.equal(scores.has("item-c"), false);

  const lengthIndex = buildBm25Index([
    doc("item-short", "needle"),
    doc("item-long", "needle filler filler filler filler filler"),
    doc("item-other", "unrelated")
  ]);
  const lengthScores = lengthIndex.scoreBm25("needle");
  assert.ok(
    (lengthScores.get("item-short") ?? 0) > (lengthScores.get("item-long") ?? 0),
    "same TF in a shorter document must rank higher under b=0.75"
  );

  const rareIndex = buildBm25Index([
    doc("item-rare", "rare common common"),
    doc("item-common-1", "common"),
    doc("item-common-2", "common")
  ]);
  const rareScores = rareIndex.scoreBm25("rare common");
  assert.ok((rareScores.get("item-rare") ?? 0) > 0);
  const onlyRare = rareIndex.scoreBm25("rare");
  const onlyCommon = rareIndex.scoreBm25("common");
  assert.ok((onlyRare.get("item-rare") ?? 0) / 4 > (onlyCommon.get("item-common-1") ?? 0) / 4, "rare term has higher IDF");
});

test("BM25 精确 key、技术标识符和完整短语走独立 exact 评分", () => {
  const exactKey = evaluateExactSearchMatch("AURORA.Gateway.Default-Port", {
    title: "接入",
    statement: "默认端口为 9443",
    key: "aurora.gateway.default-port",
    appliesTo: { product: "aurora" }
  });
  assert.equal(exactKey.tier, 2);
  assert.ok(exactKey.score >= 50, "full stable key match is the strongest exact tier");

  const identifier = evaluateExactSearchMatch("ERR_TLS_CERT_ALTNAME_INVALID", {
    title: "证书故障",
    statement: "遇到 ERR_TLS_CERT_ALTNAME_INVALID 时检查证书链",
    key: "tls.error.map",
    appliesTo: {}
  });
  assert.equal(identifier.tier, 1);
  assert.ok(identifier.matchedIdentifiers.includes("err_tls_cert_altname_invalid"));

  const index = new Bm25Index([
    doc("item-exact", "故障码 ERR_TLS_CERT_ALTNAME_INVALID 表示证书链不匹配", { key: "tls.cert.altname" }),
    doc("item-partial", "ERR_TLS 与 CERT 是不同提示", { key: "tls.partial" })
  ]);
  const ranked = index.search("ERR_TLS_CERT_ALTNAME_INVALID");
  assert.equal(ranked[0]?.itemId, "item-exact");
  assert.equal(ranked[0]?.exactTier, 1);
  assert.ok((ranked[0]?.exactScore ?? 0) > 0);

  const keyIndex = new Bm25Index([
    doc("item-gateway", "默认端口为 9443", { key: "aurora.gateway.default-port" }),
    doc("item-other", "默认端口说明", { key: "beacon.gateway.default-port" })
  ]);
  const keyRanked = keyIndex.search("aurora.gateway.default-port");
  assert.equal(keyRanked[0]?.itemId, "item-gateway");
  assert.equal(keyRanked[0]?.exactTier, 2);
});

test("BM25 中文二元组与中文完整短语命中", () => {
  const index = new Bm25Index([
    doc("item-port", "晨星网关默认端口为 9443。", { title: "晨星网关接入" }),
    doc("item-other", "晨星网关部署说明与灰度流程。", { title: "发布流程" })
  ]);
  const ranked = index.search("默认端口", { gate: true });
  assert.equal(ranked[0]?.itemId, "item-port");
  assert.equal(ranked[0]?.fullPhrase, true);
  assert.ok(ranked.some((entry) => entry.itemId === "item-other") === false);
  assert.ok(ranked[0]?.bm25Score && ranked[0].bm25Score > 0);
});

test("BM25 排序确定性：同分时按 itemId 升序", () => {
  const index = new Bm25Index([
    doc("item-z", "identical ranking text", { key: "same" }),
    doc("item-a", "identical ranking text", { key: "same" })
  ]);
  const ranked = index.search("identical ranking text");
  assert.deepEqual(ranked.map((entry) => entry.itemId), ["item-a", "item-z"]);
});

test("余弦相似度有界、对零向量/维度不一致安全返回 0", () => {
  assert.ok(Math.abs(cosineSimilarity([1, 0], [1, 0]) - 1) < 1e-12);
  assert.equal(Math.abs(cosineSimilarity([1, 0], [0, 1])), 0);
  assert.equal(cosineSimilarity([1, 0], [1, 0, 0]), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 2]), 0);
  assert.equal(cosineSimilarity([Number.NaN, 1], [1, 1]), 0);
});
