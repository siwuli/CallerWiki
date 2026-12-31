import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STORAGE_KEYS = ["CALLERWIKI_VAULT_DIR", "CALLERWIKI_DATA_DIR"] as const;

export type StorageKey = (typeof STORAGE_KEYS)[number];

export interface StorageEnvResult {
  values: Partial<Record<StorageKey, string>>;
  errors: string[];
}

function isStorageKey(value: string): value is StorageKey {
  return (STORAGE_KEYS as readonly string[]).includes(value);
}

/**
 * Reads only the two non-secret storage settings from a simple Compose .env.
 * Syntax outside that allowlist (variable expansion, escapes, and multi-line
 * values) is rejected rather than guessed so preflight cannot validate a
 * different path from the one Compose would mount.
 */
export function parseStorageEnv(text: string): StorageEnvResult {
  const values: Partial<Record<StorageKey, string>> = {};
  const errors: string[] = [];
  const seen = new Set<StorageKey>();
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const trimmed = lines[index]!.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const exported = /^export\s+(.*)$/.exec(trimmed);
    if (exported) {
      const exportedKey = exported[1]!.split("=", 1)[0]!.trim();
      if (isStorageKey(exportedKey)) {
        errors.push(`line ${lineNumber}: use KEY=value without an export prefix for ${exportedKey}`);
      }
      continue;
    }
    const assignment = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(trimmed);
    if (!assignment) {
      if (STORAGE_KEYS.some((key) => trimmed.startsWith(key))) {
        errors.push(`line ${lineNumber}: malformed storage assignment`);
      }
      continue;
    }
    const key = assignment[1]!;
    if (!isStorageKey(key)) continue;
    if (seen.has(key)) {
      errors.push(`line ${lineNumber}: duplicate ${key}; keep exactly one literal value`);
      continue;
    }
    seen.add(key);

    const raw = assignment[2]!.trim();
    if (raw === "") {
      errors.push(`line ${lineNumber}: ${key} must not be empty`);
      continue;
    }
    let value = raw;
    if (raw.startsWith("'") || raw.startsWith('"')) {
      const quote = raw[0]!;
      if (raw.length < 2 || !raw.endsWith(quote)) {
        errors.push(`line ${lineNumber}: ${key} has an unterminated quote`);
        continue;
      }
      value = raw.slice(1, -1);
    } else if (/\s/.test(raw)) {
      errors.push(`line ${lineNumber}: quote ${key} when its path contains whitespace`);
      continue;
    }
    if (value.includes("\\")) {
      errors.push(`line ${lineNumber}: ${key} must use forward slashes without escape sequences`);
      continue;
    }
    if (value.includes("$")) {
      errors.push(`line ${lineNumber}: ${key} must be a literal path; variable expansion is not supported`);
      continue;
    }
    if (value === "") {
      errors.push(`line ${lineNumber}: ${key} must not be empty`);
      continue;
    }
    values[key] = value;
  }
  return { values, errors };
}

function isSameOrInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function validateDirectory(key: StorageKey, value: string, errors: string[]): string | null {
  if (value.length === 0) {
    errors.push(`${key} must not be empty`);
    return null;
  }
  if (value !== value.trim()) {
    errors.push(`${key} must not have leading or trailing whitespace`);
    return null;
  }
  if (value.includes("\0")) {
    errors.push(`${key} must not contain a NUL byte`);
    return null;
  }
  if (value.startsWith("~")) {
    errors.push(`${key} must be an absolute path; tilde expansion is not allowed`);
    return null;
  }
  if (!path.isAbsolute(value)) {
    errors.push(`${key} must be an absolute path: ${value}`);
    return null;
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(value);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      errors.push(`${key} does not exist; pre-create this directory and give UID/GID 10001 write access: ${value}`);
    } else {
      errors.push(`${key} cannot be inspected (${code ?? "unknown error"}): ${value}`);
    }
    return null;
  }
  if (!stat.isDirectory()) {
    errors.push(`${key} must be a directory, not a file: ${value}`);
    return null;
  }
  try {
    return fs.realpathSync(value);
  } catch {
    errors.push(`${key} cannot be resolved to a real directory: ${value}`);
    return null;
  }
}

export function validateStorageEnv(
  values: Partial<Record<StorageKey, string>>
): { errors: string[]; resolved: Partial<Record<StorageKey, string>> } {
  const errors: string[] = [];
  const resolved: Partial<Record<StorageKey, string>> = {};
  for (const key of STORAGE_KEYS) {
    const value = values[key];
    if (value === undefined) continue;
    const real = validateDirectory(key, value, errors);
    if (real !== null) resolved[key] = real;
  }
  if (resolved.CALLERWIKI_VAULT_DIR && resolved.CALLERWIKI_DATA_DIR) {
    if (isSameOrInside(resolved.CALLERWIKI_DATA_DIR, resolved.CALLERWIKI_VAULT_DIR)) {
      errors.push(
        "CALLERWIKI_DATA_DIR must not equal CALLERWIKI_VAULT_DIR or be inside it; that would put internal state in the vault directory"
      );
    }
  }
  return { errors, resolved };
}

function readStorageEnv(file: string, errors: string[]): Partial<Record<StorageKey, string>> {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    errors.push(`cannot read env file ${file} (${code ?? "unknown error"})`);
    return {};
  }
  const parsed = parseStorageEnv(text);
  errors.push(...parsed.errors);
  const values = { ...parsed.values };
  for (const key of STORAGE_KEYS) {
    // Compose gives an explicit process environment value precedence over .env.
    if (Object.prototype.hasOwnProperty.call(process.env, key)) {
      values[key] = process.env[key] ?? "";
    }
  }
  return values;
}

function usage(): string {
  return [
    "Usage: node scripts/check-storage-config.ts [--env-file <path>]",
    "",
    "Validates pre-created, absolute CALLERWIKI_VAULT_DIR and CALLERWIKI_DATA_DIR host",
    "directories without creating or modifying anything. Process environment",
    "values override the env file, matching Compose precedence.",
    "",
    "The optional paths map to:",
    "  CALLERWIKI_VAULT_DIR -> /data/vault (compose.vault.yaml)",
    "  CALLERWIKI_DATA_DIR  -> /data       (compose.data-dir.yaml)"
  ].join("\n");
}

function main(argv: string[]): number {
  let envFile = path.join(ROOT, "deploy", ".env");
  if (argv.length === 1 && (argv[0] === "--help" || argv[0] === "-h")) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === "--env-file") {
      const value = argv[index + 1];
      if (!value) {
        process.stderr.write("Storage preflight failed:\n- --env-file requires a path\n");
        return 1;
      }
      envFile = path.resolve(process.cwd(), value);
      index += 1;
    } else {
      process.stderr.write(`Storage preflight failed:\n- unknown argument: ${arg}\n\n${usage()}\n`);
      return 1;
    }
  }

  const errors: string[] = [];
  const values = readStorageEnv(envFile, errors);
  const validation = validateStorageEnv(values);
  errors.push(...validation.errors);
  if (errors.length > 0) {
    process.stderr.write(`Storage preflight failed:\n${errors.map((entry) => `- ${entry}`).join("\n")}\n`);
    process.stderr.write("No directory was created or changed.\n");
    return 1;
  }

  const vault = values.CALLERWIKI_VAULT_DIR;
  const data = values.CALLERWIKI_DATA_DIR;
  process.stdout.write("Storage preflight passed.\n");
  if (vault === undefined && data === undefined) {
    process.stdout.write("No optional path configured; default compose.yaml keeps the callerwiki-data named volume at /data.\n");
    return 0;
  }
  if (vault !== undefined) {
    process.stdout.write(`CALLERWIKI_VAULT_DIR -> /data/vault (bind): ${vault}\n`);
  }
  if (data !== undefined) {
    process.stdout.write(`CALLERWIKI_DATA_DIR -> /data (bind, replaces the base service mount): ${data}\n`);
  }
  process.stdout.write(
    `Overlays: compose.yaml${vault !== undefined ? " + compose.vault.yaml" : ""}${data !== undefined ? " + compose.data-dir.yaml" : ""}\n`
  );
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
