import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AtomicCompileCoordinator,
  AtomicStrataCompiler,
  loadAtomicCompilerConfig
} from "../src/atomic-compiler.ts";
import { CallerWikiService } from "../src/service.ts";
import { FileStorageAdapter } from "../src/storage.ts";
import { getDemoPrincipal } from "../src/principals.ts";
import { P2ProviderFixture, type P2FixtureMode } from "./p2-fixture.ts";

export const P2_RUNTIME_CLI_PATH = path.resolve(
  process.env.CALLERWIKI_COMPILER_CLI_PATH ??
    fileURLToPath(new URL("../compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js", import.meta.url))
);

export function compilerRuntimeAvailable(cliPath = P2_RUNTIME_CLI_PATH): boolean {
  try {
    if (!fs.statSync(cliPath).isFile()) return false;
    const packagePath = path.resolve(path.dirname(cliPath), "..", "package.json");
    const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8")) as { name?: unknown; version?: unknown };
    return pkg.name === "llm-wiki-compiler" && pkg.version === "1.8.0";
  } catch {
    return false;
  }
}

export const P2_RUNTIME_AVAILABLE = compilerRuntimeAvailable();
export const P2_RUNTIME_SKIP = P2_RUNTIME_AVAILABLE
  ? false
  : "optional external compiler CLI is not installed; set CALLERWIKI_COMPILER_CLI_PATH or supply compiler-runtime";

export const P2_SYNTHETIC_KEY = "synthetic-fixture-not-real-key";
export const P2_FIXTURE_ROOT = fileURLToPath(new URL("../runtime/p2-tests", import.meta.url));

export interface P2SyntheticDoc {
  docId: string;
  title: string;
  access?: string[];
  appliesTo?: Record<string, string>;
  type?: "note" | "manual" | "reference" | "meeting";
  body: string;
  relativePath: string;
}

export const DEFAULT_P2_DOC: P2SyntheticDoc = {
  docId: "doc-p2-intro",
  title: "P2 Synthetic Backup",
  type: "note",
  access: ["team:alpha"],
  appliesTo: { product: "p2demo" },
  relativePath: "notes/p2/intro.md",
  body: [
    "# Synthetic Backup",
    "",
    "The approved synthetic backup target is demo-222.",
    "",
    "The synthetic retention window is thirty days."
  ].join("\n")
};

function yamlAppliesTo(appliesTo: Record<string, string>): string {
  const entries = Object.entries(appliesTo).sort(([left], [right]) => left.localeCompare(right));
  if (entries.length === 0) {
    return "{}";
  }
  return `\n${entries.map(([key, value]) => `  ${key}: ${JSON.stringify(value)}`).join("\n")}`;
}

function sourceMarkdown(doc: P2SyntheticDoc): string {
  return [
    "---",
    `id: ${doc.docId}`,
    `title: ${JSON.stringify(doc.title)}`,
    `type: ${doc.type ?? "note"}`,
    `access: [${(doc.access ?? ["team:alpha"]).join(", ")}]`,
    `appliesTo: ${yamlAppliesTo(doc.appliesTo ?? { product: "p2demo" })}`,
    "tags: [p2, synthetic]",
    "---",
    "",
    doc.body,
    ""
  ].join("\n");
}

export interface P2TestContext {
  root: string;
  dataDir: string;
  workRoot: string;
  service: CallerWikiService;
  fixture: P2ProviderFixture;
  coordinator: AtomicCompileCoordinator;
  compiler: AtomicStrataCompiler;
  env: Record<string, string>;
  admin: NonNullable<ReturnType<typeof getDemoPrincipal>>;
  cleanup: () => Promise<void>;
}

export async function createP2Context(options: {
  docs?: P2SyntheticDoc[];
  fixtureMode?: P2FixtureMode;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
} = {}): Promise<P2TestContext> {
  fs.mkdirSync(P2_FIXTURE_ROOT, { recursive: true });
  const root = fs.mkdtempSync(path.join(P2_FIXTURE_ROOT, "ctx-"));
  const fixtureDir = path.join(root, "fixture");
  const dataDir = path.join(root, "data");
  const workRoot = path.join(root, "compiler-work");
  const docs = options.docs ?? [DEFAULT_P2_DOC];
  for (const doc of docs) {
    const full = path.join(fixtureDir, doc.relativePath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, sourceMarkdown(doc), "utf8");
  }
  const adapter = new FileStorageAdapter(dataDir);
  const service = new CallerWikiService(adapter);
  await service.init();
  await service.seedFromDirectory(fixtureDir);
  await service.reconcileSources();
  const fixture = new P2ProviderFixture();
  fixture.mode = options.fixtureMode ?? "valid";
  await fixture.start();
  const keyFile = path.join(root, "provider-key.txt");
  fs.writeFileSync(keyFile, `${P2_SYNTHETIC_KEY}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(keyFile, 0o600);
  } catch {
    // POSIX-only permission hardening; Windows tests use an explicitly synthetic key.
  }
  const env: Record<string, string> = {
    CALLERWIKI_COMPILER_PROVIDER: "anthropic",
    CALLERWIKI_COMPILER_MODEL: "mock-local",
    CALLERWIKI_COMPILER_BASE_URL: fixture.url,
    CALLERWIKI_COMPILER_API_KEY_FILE: keyFile,
    CALLERWIKI_COMPILER_TIMEOUT_MS: String(options.timeoutMs ?? 15000),
    CALLERWIKI_COMPILER_WORK_DIR: workRoot,
    CALLERWIKI_COMPILER_CLI_PATH: P2_RUNTIME_CLI_PATH
  };
  if (options.env) {
    for (const [key, value] of Object.entries(options.env)) {
      if (value === undefined) {
        delete env[key];
      } else {
        env[key] = value;
      }
    }
  }
  const configResult = loadAtomicCompilerConfig(env);
  if (!configResult.config) {
    await fixture.close();
    fs.rmSync(root, { recursive: true, force: true });
    throw new Error(`P2 compiler config unavailable: ${configResult.unavailableReasons.join(", ")}`);
  }
  const compiler = new AtomicStrataCompiler(configResult.config);
  const coordinator = new AtomicCompileCoordinator(service, compiler, [], { mode: "production" });
  const admin = getDemoPrincipal("admin-reviewer");
  if (!admin) {
    throw new Error("missing synthetic reviewer principal");
  }
  return {
    root,
    dataDir,
    workRoot,
    service,
    fixture,
    coordinator,
    compiler,
    env,
    admin,
    cleanup: async () => {
      await fixture.close();
      fs.rmSync(root, { recursive: true, force: true });
    }
  };
}

export async function grantAllCurrent(ctx: P2TestContext): Promise<Record<string, unknown>> {
  const docs = await ctx.service.listDocs(ctx.admin);
  return ctx.coordinator.grantConsent(
    ctx.admin,
    docs.map((doc) => ({ docId: doc.docId, revision: doc.revision }))
  );
}

export function currentLineNumber(raw: string, needle: string): number {
  const lines = raw.split("\n");
  const index = lines.findIndex((line) => line.includes(needle));
  if (index < 0) {
    throw new Error(`synthetic source line not found: ${needle}`);
  }
  return index + 1;
}
