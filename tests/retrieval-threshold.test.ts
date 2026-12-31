import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { loadRetrievalSettings } from "../src/retrieval.ts";

interface ScoreExample {
  id: string;
  cosine: number;
}

interface EvalFixture {
  version: number;
  metric: string;
  recommendedThreshold: number;
  positiveExamples: ScoreExample[];
  negativeExamples: ScoreExample[];
}

test("合成释义阈值评估：0.6 位于正负样本间隔中部并保持 100% 精确率/召回率", () => {
  const fixture = JSON.parse(
    fs.readFileSync(new URL("../fixtures/hybrid-retrieval-eval.json", import.meta.url), "utf8")
  ) as EvalFixture;
  assert.equal(fixture.version, 1);
  assert.equal(fixture.metric, "cosine similarity");
  const positives = fixture.positiveExamples.map((example) => example.cosine);
  const negatives = fixture.negativeExamples.map((example) => example.cosine);
  const minPositive = Math.min(...positives);
  const maxNegative = Math.max(...negatives);
  assert.ok(minPositive > maxNegative, "synthetic fixture must be separable");
  const midpoint = (minPositive + maxNegative) / 2;
  assert.ok(
    Math.abs(fixture.recommendedThreshold - midpoint) < 0.025,
    `recommended threshold ${fixture.recommendedThreshold} should sit near the separation midpoint ${midpoint.toFixed(3)}`
  );
  assert.ok(fixture.recommendedThreshold > maxNegative);
  assert.ok(fixture.recommendedThreshold < minPositive);

  let bestF1 = -1;
  const perfectThresholds: number[] = [];
  for (let raw = 1; raw <= 99; raw += 1) {
    const threshold = raw / 100;
    const truePositive = positives.filter((score) => score >= threshold).length;
    const falseNegative = positives.length - truePositive;
    const falsePositive = negatives.filter((score) => score >= threshold).length;
    const precision = truePositive + falsePositive === 0 ? 0 : truePositive / (truePositive + falsePositive);
    const recall = truePositive / positives.length;
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    bestF1 = Math.max(bestF1, f1);
    if (falsePositive === 0 && falseNegative === 0) {
      perfectThresholds.push(threshold);
    }
  }
  assert.equal(bestF1, 1);
  assert.ok(perfectThresholds.length > 0);
  assert.ok(
    Math.abs(perfectThresholds.reduce((sum, value) => sum + value, 0) / perfectThresholds.length -
      fixture.recommendedThreshold) < 0.025
  );

  const defaults = loadRetrievalSettings({});
  assert.equal(defaults.settings.vectorThreshold, fixture.recommendedThreshold);
  const configured = loadRetrievalSettings({ CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD: "0.75" });
  assert.equal(configured.settings.vectorThreshold, 0.75);
  assert.deepEqual(configured.warnings, []);
  const bm25 = loadRetrievalSettings({
    CALLERWIKI_SEARCH_TOP_K: "7",
    CALLERWIKI_SEARCH_RRF_K: "40",
    CALLERWIKI_SEARCH_BM25_K1: "1.5",
    CALLERWIKI_SEARCH_BM25_B: "0.6",
    CALLERWIKI_SEARCH_MODE: "bm25"
  });
  assert.equal(bm25.settings.topK, 7);
  assert.equal(bm25.settings.rrfK, 40);
  assert.equal(bm25.settings.bm25K1, 1.5);
  assert.equal(bm25.settings.bm25B, 0.6);
  assert.equal(bm25.settings.mode, "bm25");
});

test("检索设置非法值安全回退并显式警告，不从环境读取端点或凭据", () => {
  const loaded = loadRetrievalSettings({
    CALLERWIKI_SEARCH_TOP_K: "1000",
    CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD: "2",
    CALLERWIKI_SEARCH_MODE: "remote",
    CALLERWIKI_SEARCH_BM25_K1: "0",
    CALLERWIKI_SEARCH_BM25_B: "-1",
    CALLERWIKI_EMBEDDING_BASE_URL: "https://should-not-matter.example.invalid",
    CALLERWIKI_EMBEDDING_API_KEY_FILE: "/does/not/exist"
  });
  assert.equal(loaded.settings.topK, 20);
  assert.equal(loaded.settings.vectorThreshold, 0.6);
  assert.equal(loaded.settings.mode, "auto");
  assert.equal(loaded.settings.bm25K1, 1.2);
  assert.equal(loaded.settings.bm25B, 0.75);
  assert.ok(loaded.warnings.includes("invalid_setting:CALLERWIKI_SEARCH_TOP_K"));
  assert.ok(loaded.warnings.includes("invalid_setting:CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD"));
  assert.ok(loaded.warnings.includes("invalid_setting:CALLERWIKI_SEARCH_MODE"));
  assert.ok(loaded.warnings.includes("invalid_setting:CALLERWIKI_SEARCH_BM25_K1"));
  assert.ok(loaded.warnings.includes("invalid_setting:CALLERWIKI_SEARCH_BM25_B"));
  assert.equal(loaded.warnings.length, 5);
});
