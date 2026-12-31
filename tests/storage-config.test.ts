import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseMarkdownSource } from "../src/frontmatter.ts";
import { FileStorageAdapter } from "../src/storage.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

interface ComposeMount {
  type: "volume" | "bind";
  source: string;
  target: string;
  createHostPath?: string;
}

function read(relative: string): string {
  return fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/\r\n/g, "\n");
}

function withoutComments(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
}

function indentation(line: string): number {
  return /^ */.exec(line)?.[0].length ?? 0;
}

function childBlock(text: string, key: string, baseIndent: number): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n").map((line) => line.replace(/\s+$/, ""));
  const header = `${" ".repeat(baseIndent)}${key}:`;
  const start = lines.findIndex((line) => line === header);
  assert.notEqual(start, -1, `missing YAML block ${header}`);
  const body: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (line.trim() !== "" && indentation(line) <= baseIndent) break;
    body.push(line);
  }
  return body.join("\n");
}

function serviceMounts(text: string): ComposeMount[] {
  const services = childBlock(text, "services", 0);
  const callerwiki = childBlock(services, "callerwiki", 2);
  const volumes = childBlock(callerwiki, "volumes", 4);
  const mounts: ComposeMount[] = [];
  let current: Partial<ComposeMount> | null = null;

  const finish = () => {
    if (!current) return;
    assert.ok(current.type, "volume entry must declare a type");
    assert.ok(current.source, "volume entry must declare a source");
    assert.ok(current.target, "volume entry must declare a target");
    mounts.push(current as ComposeMount);
    current = null;
  };

  for (const line of volumes.split("\n")) {
    if (line.trim() === "") continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item) {
      finish();
      const body = item[1]!.trim();
      const longType = /^type:\s*(volume|bind)$/.exec(body);
      if (longType) {
        current = { type: longType[1] as ComposeMount["type"] };
        continue;
      }
      const shortVolume = /^([^:]+):(\/.+)$/.exec(body);
      assert.ok(shortVolume, `unsupported volume syntax in test fixture: ${body}`);
      current = { type: "volume", source: shortVolume[1]!, target: shortVolume[2]! };
      continue;
    }
    assert.ok(current, `unexpected volume field outside an item: ${line}`);
    const field = /^\s*([a-z_]+):\s*(.*)$/.exec(line);
    if (!field) continue;
    if (field[1] === "source") current.source = field[2]!;
    if (field[1] === "target") current.target = field[2]!;
    if (field[1] === "create_host_path") current.createHostPath = field[2]!;
  }
  finish();
  return mounts;
}

function mergedMounts(...composeTexts: string[]): Map<string, ComposeMount> {
  const merged = new Map<string, ComposeMount>();
  for (const text of composeTexts) {
    for (const mount of serviceMounts(text)) merged.set(mount.target, mount);
  }
  return merged;
}

async function runPreflight(
  envFile: string,
  overrides: Record<string, string> = {}
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  const env = { ...process.env };
  delete env.CALLERWIKI_VAULT_DIR;
  delete env.CALLERWIKI_DATA_DIR;
  Object.assign(env, overrides);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-storage-preflight-"));
  const inputPath = path.join(scratch, "stdin");
  const outputPath = path.join(scratch, "stdout");
  const errorPath = path.join(scratch, "stderr");
  fs.writeFileSync(inputPath, "", "utf8");
  const inputFd = fs.openSync(inputPath, "r");
  const outputFd = fs.openSync(outputPath, "w");
  const errorFd = fs.openSync(errorPath, "w");
  let child: ReturnType<typeof spawn>;
  try {
    child = spawn(process.execPath, ["scripts/check-storage-config.ts", "--env-file", envFile], {
      cwd: ROOT,
      env,
      stdio: [inputFd, outputFd, errorFd],
      windowsHide: true,
      shell: false
    });
  } finally {
    fs.closeSync(inputFd);
    fs.closeSync(outputFd);
    fs.closeSync(errorFd);
  }
  try {
    const status = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => resolve(code));
    });
    return {
      status,
      stdout: fs.readFileSync(outputPath, "utf8"),
      stderr: fs.readFileSync(errorPath, "utf8")
    };
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function envPath(value: string): string {
  return value.replace(/\\/g, "/");
}

function envText(entries: Array<[string, string]>): string {
  return `${entries.map(([key, value]) => `${key}='${envPath(value)}'`).join("\n")}\n`;
}

function firstMarkdown(attachment: string): string {
  return [
    "---",
    "id: storage-config-note",
    "title: Storage config",
    "type: note",
    "access: [team:alpha]",
    "appliesTo:",
    "  product: demo",
    "attachments:",
    `  - ${attachment}`,
    "---",
    "",
    "Body.",
    ""
  ].join("\n");
}

test("存储默认：compose.yaml 仍只用 callerwiki-data 命名卷挂载 /data，不引入可选挂载", () => {
  const base = withoutComments(read("deploy/compose.yaml"));
  assert.deepEqual(serviceMounts(base), [{ type: "volume", source: "callerwiki-data", target: "/data" }]);
  assert.match(base, /^volumes:\n  callerwiki-data:\s*$/m);
  assert.equal(base.includes("CALLERWIKI_VAULT_DIR"), false);
  assert.equal(base.includes("CALLERWIKI_DATA_DIR"), false);
  assert.equal(/^\s*-?\s*type:\s*bind\s*$/m.test(base), false);

  const env = withoutComments(read("deploy/.env.example"));
  assert.equal(/^\s*CALLERWIKI_VAULT_DIR\s*=/m.test(env), false, "vault bind stays disabled unless explicitly enabled");
  assert.equal(/^\s*CALLERWIKI_DATA_DIR\s*=/m.test(env), false, "data-root bind stays disabled unless explicitly enabled");
  assert.match(read("deploy/.env.example"), /CALLERWIKI_VAULT_DIR=\/srv\/callerwiki\/vault/);
  assert.match(read("deploy/.env.example"), /CALLERWIKI_DATA_DIR=\/srv\/callerwiki\/data/);
});

test("vault overlay：只新增 /data/vault bind，/data 命名卷及其状态/缓存/锁根挂载保持不变", () => {
  const base = withoutComments(read("deploy/compose.yaml"));
  const vault = withoutComments(read("deploy/compose.vault.yaml"));
  const mounts = serviceMounts(vault);
  assert.equal(mounts.length, 1);
  assert.deepEqual(mounts[0], {
    type: "bind",
    source: "${CALLERWIKI_VAULT_DIR:?set an absolute pre-created vault directory in deploy/.env}",
    target: "/data/vault",
    createHostPath: "false"
  });
  assert.equal(/^volumes:\s*$/m.test(vault), false, "overlay must not replace top-level named-volume declarations");
  assert.equal(vault.includes("CALLERWIKI_DATA_DIR"), false);
  assert.equal(vault.includes("/data/.callerwiki-"), false);

  const merged = mergedMounts(base, vault);
  assert.deepEqual([...merged.keys()], ["/data", "/data/vault"]);
  assert.deepEqual(merged.get("/data"), { type: "volume", source: "callerwiki-data", target: "/data" });
  assert.equal(merged.get("/data/vault")?.type, "bind");
});

test("data-dir overlay：只把服务 /data 改成 bind，保留基线命名卷声明，由数据根承载 vault 与内部状态", () => {
  const base = withoutComments(read("deploy/compose.yaml"));
  const dataDir = withoutComments(read("deploy/compose.data-dir.yaml"));
  assert.deepEqual(serviceMounts(dataDir), [
    {
      type: "bind",
      source: "${CALLERWIKI_DATA_DIR:?set an absolute pre-created data directory in deploy/.env}",
      target: "/data",
      createHostPath: "false"
    }
  ]);
  assert.equal(/^volumes:\s*$/m.test(dataDir), false);
  assert.equal(dataDir.includes("CALLERWIKI_VAULT_DIR"), false);
  assert.match(base, /^volumes:\n  callerwiki-data:\s*$/m, "base named-volume declaration stays for default deployments");

  const merged = mergedMounts(base, dataDir);
  assert.deepEqual([...merged.keys()], ["/data"]);
  assert.equal(merged.get("/data")?.type, "bind");
  assert.equal(merged.get("/data")?.source.startsWith("${CALLERWIKI_DATA_DIR"), true);
});

test("overlay 组合：按目标路径合并后可同时挂 data 根与 vault 子路径，且与文件顺序无关", () => {
  const base = withoutComments(read("deploy/compose.yaml"));
  const vault = withoutComments(read("deploy/compose.vault.yaml"));
  const dataDir = withoutComments(read("deploy/compose.data-dir.yaml"));
  for (const order of [
    [base, vault, dataDir],
    [base, dataDir, vault]
  ]) {
    const merged = mergedMounts(...order);
    assert.deepEqual([...merged.keys()], ["/data", "/data/vault"]);
    assert.deepEqual(merged.get("/data"), {
      type: "bind",
      source: "${CALLERWIKI_DATA_DIR:?set an absolute pre-created data directory in deploy/.env}",
      target: "/data",
      createHostPath: "false"
    });
    assert.deepEqual(merged.get("/data/vault"), {
      type: "bind",
      source: "${CALLERWIKI_VAULT_DIR:?set an absolute pre-created vault directory in deploy/.env}",
      target: "/data/vault",
      createHostPath: "false"
    });
    assert.equal([...merged.values()].some((mount) => mount.source === "callerwiki-data"), false);
  }
});

test("可选挂载 fail closed：变量必填、只接受长格式、禁止自动创建宿主路径", () => {
  for (const [file, key, target] of [
    ["deploy/compose.vault.yaml", "CALLERWIKI_VAULT_DIR", "/data/vault"],
    ["deploy/compose.data-dir.yaml", "CALLERWIKI_DATA_DIR", "/data"]
  ] as const) {
    const active = withoutComments(read(file));
    assert.match(active, new RegExp(`source: \\$\\{${key}:\\?`));
    assert.match(active, new RegExp(`target: ${target.replace(/\//g, "\\/")}`));
    assert.match(active, /type: bind/);
    assert.match(active, /bind:\s*\n\s*create_host_path: false/);
    assert.equal(/create_host_path:\s*true/.test(active), false);
    assert.equal(/source:\s*["']?(?:\.{1,2}\/|~)/.test(active), false, "source must never be a relative/tilde path");
    assert.equal(/^\s*-\s*\/.+:\/data/m.test(active), false, "no short-syntax host bind that could auto-create a path");
  }
});

test("存储路径预检集成：合法目录通过、进程环境覆盖 .env、空配置明确说明默认命名卷", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-storage-valid-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, "data");
  const vault = path.join(data, "vault");
  fs.mkdirSync(vault, { recursive: true });
  fs.writeFileSync(path.join(vault, "note.md"), "synthetic\n", "utf8");
  const envFile = path.join(root, "storage.env");
  fs.writeFileSync(envFile, envText([["CALLERWIKI_DATA_DIR", data], ["CALLERWIKI_VAULT_DIR", vault]]), "utf8");
  const before = fs.readdirSync(root).sort();

  const passed = await runPreflight(envFile);
  assert.equal(passed.status, 0, passed.stderr);
  assert.match(passed.stdout, /Storage preflight passed/);
  assert.match(passed.stdout, /CALLERWIKI_VAULT_DIR -> \/data\/vault \(bind\)/);
  assert.match(passed.stdout, /CALLERWIKI_DATA_DIR -> \/data \(bind, replaces the base service mount\)/);
  assert.match(passed.stdout, /compose\.yaml \+ compose\.vault\.yaml \+ compose\.data-dir\.yaml/);
  assert.equal(fs.readFileSync(path.join(vault, "note.md"), "utf8"), "synthetic\n");
  assert.deepEqual(fs.readdirSync(root).sort(), before, "preflight must not create files");

  const overridden = await runPreflight(envFile, { CALLERWIKI_DATA_DIR: "./relative-override" });
  assert.equal(overridden.status, 1);
  assert.match(overridden.stderr, /CALLERWIKI_DATA_DIR must be an absolute path/);

  const emptyFile = path.join(root, "empty.env");
  fs.writeFileSync(emptyFile, "# no optional storage paths\n", "utf8");
  const defaults = await runPreflight(emptyFile);
  assert.equal(defaults.status, 0, defaults.stderr);
  assert.match(defaults.stdout, /keeps the callerwiki-data named volume at \/data/);
});

test("存储路径预检 fail closed：缺失、相对、非目录与变量展开均拒绝，且绝不自动建目录或文件", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-storage-invalid-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const envFile = path.join(root, "storage.env");

  const missing = path.join(root, "missing-vault");
  fs.writeFileSync(envFile, envText([["CALLERWIKI_VAULT_DIR", missing]]), "utf8");
  const missingResult = await runPreflight(envFile);
  assert.equal(missingResult.status, 1);
  assert.match(missingResult.stderr, /CALLERWIKI_VAULT_DIR does not exist; pre-create this directory/);
  assert.match(missingResult.stderr, /No directory was created or changed/);
  assert.equal(fs.existsSync(missing), false, "missing host path must stay missing");

  fs.writeFileSync(envFile, envText([["CALLERWIKI_DATA_DIR", "./storage-relative-must-not-exist"]]), "utf8");
  const relativeResult = await runPreflight(envFile);
  assert.equal(relativeResult.status, 1);
  assert.match(relativeResult.stderr, /CALLERWIKI_DATA_DIR must be an absolute path/);
  assert.equal(fs.existsSync(path.join(ROOT, "storage-relative-must-not-exist")), false);

  const regularFile = path.join(root, "not-a-directory");
  fs.writeFileSync(regularFile, "keep\n", "utf8");
  fs.writeFileSync(envFile, envText([["CALLERWIKI_DATA_DIR", regularFile]]), "utf8");
  const fileResult = await runPreflight(envFile);
  assert.equal(fileResult.status, 1);
  assert.match(fileResult.stderr, /CALLERWIKI_DATA_DIR must be a directory, not a file/);
  assert.equal(fs.readFileSync(regularFile, "utf8"), "keep\n");

  fs.writeFileSync(envFile, "CALLERWIKI_VAULT_DIR='${HOME}/vault'\n", "utf8");
  const expansionResult = await runPreflight(envFile);
  assert.equal(expansionResult.status, 1);
  assert.match(expansionResult.stderr, /must be a literal path; variable expansion is not supported/);
  assert.equal(fs.existsSync(missing), false, "failed preflight must not create the missing vault directory");
  assert.deepEqual(
    fs.readdirSync(root).sort(),
    ["not-a-directory", "storage.env"],
    "failed preflight must not leave any extra host directory or file"
  );
});

test("存储路径预检 fail closed：data 根不得等于或位于 vault 内，避免内部状态落入只含镜像的目录", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-storage-layout-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const vault = path.join(root, "vault");
  const nestedData = path.join(vault, "nested", "data");
  fs.mkdirSync(nestedData, { recursive: true });
  const envFile = path.join(root, "storage.env");

  fs.writeFileSync(envFile, envText([["CALLERWIKI_DATA_DIR", nestedData], ["CALLERWIKI_VAULT_DIR", vault]]), "utf8");
  const nested = await runPreflight(envFile);
  assert.equal(nested.status, 1);
  assert.match(nested.stderr, /CALLERWIKI_DATA_DIR must not equal CALLERWIKI_VAULT_DIR or be inside it/);

  fs.writeFileSync(envFile, envText([["CALLERWIKI_DATA_DIR", vault], ["CALLERWIKI_VAULT_DIR", vault]]), "utf8");
  const equal = await runPreflight(envFile);
  assert.equal(equal.status, 1);
  assert.match(equal.stderr, /CALLERWIKI_DATA_DIR must not equal CALLERWIKI_VAULT_DIR or be inside it/);
  assert.equal(fs.existsSync(path.join(vault, ".callerwiki-state")), false);
  assert.equal(fs.existsSync(path.join(vault, ".callerwiki-locks")), false);
});

test("存储写入边界：vault 镜像与 .callerwiki-state/.callerwiki-locks 分离，原子替换不留临时文件，路径/附件名穿越被拒绝", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "callerwiki-storage-adapter-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "vault"));
  const adapter = new FileStorageAdapter(root);
  await adapter.init();

  await adapter.writeTextAtomic("vault/note.md", "first mirror\n");
  await adapter.writeTextAtomic("vault/note.md", "second mirror\n");
  await adapter.writeTextAtomic("vault/attachments/demo.txt", "synthetic attachment\n");
  await adapter.putRecord("docs", "storage-config-note", { path: "vault/note.md" }, null);
  assert.equal(await adapter.readText("vault/note.md"), "second mirror\n");
  assert.equal(await adapter.readText("vault/attachments/demo.txt"), "synthetic attachment\n");
  assert.equal(fs.existsSync(path.join(root, "vault", "note.md")), true);
  assert.equal(fs.existsSync(path.join(root, ".callerwiki-state", "docs", "storage-config-note.json")), true);
  assert.equal(fs.existsSync(path.join(root, ".callerwiki-locks")), true);
  assert.equal(fs.existsSync(path.join(root, ".callerwiki-state", "vault")), false);

  const temporary: string[] = [];
  const walk = (directory: string) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".tmp")) temporary.push(full);
    }
  };
  walk(root);
  assert.deepEqual(temporary, [], "atomic writes must not leave temp files in the vault or state tree");

  for (const key of ["../outside.md", "/absolute.md", ".callerwiki-state/escape.json", "vault\\escape.md"]) {
    await assert.rejects(() => adapter.writeTextAtomic(key, "not allowed\n"), /非法文件键|不允许|内部状态目录/);
  }
  assert.equal(fs.existsSync(path.join(root, "..", "outside.md")), false);

  assert.doesNotThrow(() => parseMarkdownSource(firstMarkdown("demo.txt")));
  for (const attachment of ["../escape.txt", "nested/escape.txt", "nested\\escape.txt"]) {
    assert.throws(
      () => parseMarkdownSource(firstMarkdown(attachment)),
      /附件名不允许路径分隔符或上级引用|附件名必须包含合法扩展名/
    );
  }
  assert.equal(fs.existsSync(path.join(root, "vault", "escape.txt")), false);
});

test("存储文档：说明默认与可选布局、UID 10001、双位置备份、迁移/回滚和 NAS 只读浏览边界，无真实凭据或宿主私路径", () => {
  const doc = read("docs/storage-config.md");
  const deployDoc = read("docs/deployment.md");
  const backupDoc = read("docs/backup.md");
  const readme = read("README.md");
  for (const required of [
    "compose.vault.yaml",
    "compose.data-dir.yaml",
    "create_host_path: false",
    "CALLERWIKI_VAULT_DIR",
    "CALLERWIKI_DATA_DIR",
    "FNS_CONFIG_DIR",
    "FNS_DATA_DIR",
    "UID/GID 10001",
    "/data/.callerwiki-state",
    "/data/.callerwiki-locks",
    "只读 NAS 浏览与编辑边界",
    "不要只删掉 `-f compose.vault.yaml` 就直接重启",
    "同一停写时点",
    "只备份宿主 vault 会丢失",
    "只备份命名卷会丢失",
    "不会静默创建空宿主目录"
  ]) {
    assert.ok(doc.includes(required), `storage guide must explain: ${required}`);
  }
  assert.match(doc, /CALLERWIKI_DATA_DIR` 不得等于 `CALLERWIKI_VAULT_DIR` 或位于其内部/);
  assert.match(doc, /作者经 Wiki 授权页面、调用方 MCP 或带自己账号的 FNS\/Obsidian 编辑/);
  assert.match(doc, /不能替代.*CallerWiki 的账户、dataScopes、capability/);
  assert.match(doc, /不会更新 CallerWiki 快照、审核状态或知识时效/);
  assert.match(doc, /离线验证不运行 Docker/);
  assert.match(deployDoc, /见\[存储配置指南\]\(storage-config\.md\)/);
  assert.match(deployDoc, /只复制宿主 vault 或只备份命名卷都不完整/);
  assert.match(backupDoc, /必须从同一停写时点成对备份/);
  assert.match(readme, /docs\/storage-config\.md/);
  const published = `${doc}\n${deployDoc}\n${backupDoc}\n${readme}\n${read("deploy/.env.example")}`;
  assert.equal(/\bsk-[A-Za-z0-9_-]{12,}\b/.test(published), false, "deployment docs must not embed credential-shaped keys");
  assert.equal(/(?:[A-Za-z]:\\Users\\|\/home\/[A-Za-z0-9._-]+\/|\/Users\/[A-Za-z0-9._-]+\/)/.test(published), false, "docs must use placeholders, not host-specific user paths");
});
