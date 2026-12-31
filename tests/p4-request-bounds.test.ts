import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { createP1TestContext } from "./p1-http-helpers.ts";

async function rawSocketRequest(baseUrl: string, requestText: string): Promise<{ status: number; text: string }> {
  const url = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const socket = net.connect(Number(url.port), url.hostname);
    const chunks: Buffer[] = [];
    socket.setTimeout(8_000, () => {
      socket.destroy();
      reject(new Error("raw request timeout"));
    });
    socket.on("connect", () => {
      socket.end(requestText);
    });
    socket.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    socket.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      const match = /^HTTP\/1\.[01] (\d{3})/.exec(text);
      resolve({ status: match ? Number(match[1]) : 0, text });
    });
    socket.on("error", reject);
  });
}

test("P4 request bounds: malformed/oversized HTTP framing, headers, URL and JSON fail closed", async (t) => {
  const ctx = await createP1TestContext();
  t.after(async () => {
    ctx.server.closeAllConnections();
    await ctx.closeServer();
    await ctx.close();
  });
  const url = new URL(ctx.baseUrl);
  const host = url.host;
  const origin = ctx.baseUrl;
  const loginPath = "/api/auth/login";

  const oversized = await rawSocketRequest(
    ctx.baseUrl,
    [
      `POST ${loginPath} HTTP/1.1`,
      `Host: ${host}`,
      `Origin: ${origin}`,
      "Content-Type: application/json",
      "Content-Length: 1048577",
      "Connection: close",
      "",
      ""
    ].join("\r\n")
  );
  assert.equal(oversized.status, 413);
  assert.match(oversized.text, /PAYLOAD_TOO_LARGE/);

  const ambiguousFraming = await rawSocketRequest(
    ctx.baseUrl,
    [
      `POST ${loginPath} HTTP/1.1`,
      `Host: ${host}`,
      `Origin: ${origin}`,
      "Content-Type: application/json",
      "Content-Length: 2",
      "Transfer-Encoding: chunked",
      "Connection: close",
      "",
      "0",
      "",
      ""
    ].join("\r\n")
  );
  assert.equal(ambiguousFraming.status, 400);

  const compressed = await rawSocketRequest(
    ctx.baseUrl,
    [
      `POST ${loginPath} HTTP/1.1`,
      `Host: ${host}`,
      `Origin: ${origin}`,
      "Content-Type: application/json",
      "Content-Encoding: gzip",
      "Content-Length: 2",
      "Connection: close",
      "",
      "{}"
    ].join("\r\n")
  );
  assert.equal(compressed.status, 415);
  assert.match(compressed.text, /UNSUPPORTED_CONTENT_ENCODING/);

  const invalidLength = await rawSocketRequest(
    ctx.baseUrl,
    [
      `POST ${loginPath} HTTP/1.1`,
      `Host: ${host}`,
      `Origin: ${origin}`,
      "Content-Type: application/json",
      "Content-Length: not-a-number",
      "Connection: close",
      "",
      ""
    ].join("\r\n")
  );
  assert.equal(invalidLength.status, 400);

  const badMediaType = await rawSocketRequest(
    ctx.baseUrl,
    [
      `POST ${loginPath} HTTP/1.1`,
      `Host: ${host}`,
      `Origin: ${origin}`,
      "Content-Type: text/plain",
      "Content-Length: 2",
      "Connection: close",
      "",
      "{}"
    ].join("\r\n")
  );
  assert.equal(badMediaType.status, 415);
  assert.match(badMediaType.text, /UNSUPPORTED_MEDIA_TYPE/);

  const malformedJson = await rawSocketRequest(
    ctx.baseUrl,
    [
      `POST ${loginPath} HTTP/1.1`,
      `Host: ${host}`,
      `Origin: ${origin}`,
      "Content-Type: application/json",
      "Content-Length: 4",
      "Connection: close",
      "",
      "{bad"
    ].join("\r\n")
  );
  assert.equal(malformedJson.status, 422);
  assert.match(malformedJson.text, /VALIDATION_ERROR/);

  const arrayBody = await rawSocketRequest(
    ctx.baseUrl,
    [
      `POST ${loginPath} HTTP/1.1`,
      `Host: ${host}`,
      `Origin: ${origin}`,
      "Content-Type: application/json",
      "Content-Length: 2",
      "Connection: close",
      "",
      "[]"
    ].join("\r\n")
  );
  assert.equal(arrayBody.status, 422);

  const longPath = `/${"a".repeat(2100)}`;
  const longUrl = await rawSocketRequest(
    ctx.baseUrl,
    [
      `GET ${longPath} HTTP/1.1`,
      `Host: ${host}`,
      "Connection: close",
      "",
      ""
    ].join("\r\n")
  );
  assert.equal(longUrl.status, 414);
  assert.match(longUrl.text, /URL_TOO_LONG/);

  const hugeHeader = await rawSocketRequest(
    ctx.baseUrl,
    [
      "GET /api/health HTTP/1.1",
      `Host: ${host}`,
      `X-Oversized: ${"a".repeat(20 * 1024)}`,
      "Connection: close",
      "",
      ""
    ].join("\r\n")
  );
  assert.equal([431, 400].includes(hugeHeader.status), true, `unexpected huge-header status ${hugeHeader.status}`);
});
