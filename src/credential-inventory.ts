import { CallerWikiError } from "./errors.ts";

export const CREDENTIAL_INVENTORY_SCHEMA_VERSION = 1;

const REFERENCE_KINDS = [
  "docker-secret-file",
  "client-env",
  "password-manager-ref",
  "systemd-credential",
  "client-config-ref"
] as const;

export type CredentialReferenceKind = (typeof REFERENCE_KINDS)[number];

export interface CredentialReference {
  kind: CredentialReferenceKind;
  ref: string;
}

export interface CredentialInventoryHost {
  id: string;
  role: "callerwiki-runtime" | "fns-authority" | "callerwiki-and-fns" | "operator-workstation";
  sshAlias: string;
  sshAliasSource: "operator-ssh-config";
  workspacePathEnv: string;
  secretRefs: Record<string, CredentialReference>;
}

export interface CredentialInventory {
  schemaVersion: 1;
  description?: string;
  hosts: CredentialInventoryHost[];
}

const TOP_LEVEL_KEYS = new Set(["schemaVersion", "description", "hosts"]);
const HOST_KEYS = new Set(["id", "role", "sshAlias", "sshAliasSource", "workspacePathEnv", "secretRefs"]);
const REFERENCE_KEYS = new Set(["kind", "ref"]);
const ROLES = new Set(["callerwiki-runtime", "fns-authority", "callerwiki-and-fns", "operator-workstation"]);
const KIND_SET = new Set<string>(REFERENCE_KINDS);
const SAFE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,159}$/;

function invalid(message: string): never {
  // Field names and structure only. Never echo an operator-supplied value.
  throw new CallerWikiError("CREDENTIAL_INVENTORY_INVALID", message, 422);
}

function assertObject(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    invalid(`${label} 必须是 JSON 对象`);
  }
  return value as Record<string, unknown>;
}

function assertOnlyKeys(value: Record<string, unknown>, allowed: Set<string>, label: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      invalid(`${label} 包含不允许的字段`);
    }
  }
}

function safeReference(value: unknown): string {
  if (
    typeof value !== "string" ||
    !SAFE_REFERENCE.test(value) ||
    value.includes("..") ||
    value.includes("//") ||
    value.startsWith("REPLACE_")
  ) {
    invalid("秘密引用必须是 provider/文件名/环境变量名称，不能是内联凭据、路径穿越或占位值");
  }
  return value;
}

function parseHost(value: unknown, index: number, knownSshAliases: Set<string> | null): CredentialInventoryHost {
  const raw = assertObject(value, `hosts[${index}]`);
  assertOnlyKeys(raw, HOST_KEYS, `hosts[${index}]`);
  if (typeof raw.id !== "string" || !/^[a-z][a-z0-9-]{1,47}$/.test(raw.id)) {
    invalid(`hosts[${index}].id 必须是 2-48 位小写 slug`);
  }
  if (typeof raw.role !== "string" || !ROLES.has(raw.role)) {
    invalid(`hosts[${index}].role 不是允许的角色`);
  }
  if (
    typeof raw.sshAlias !== "string" ||
    // A bare SSH plugin alias, never a user@host destination or shell string.
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(raw.sshAlias) ||
    /^REPLACE_/i.test(raw.sshAlias)
  ) {
    invalid(`hosts[${index}].sshAlias 必须是操作者提供的 SSH 配置别名，不能是值或占位符`);
  }
  if (raw.sshAliasSource !== "operator-ssh-config") {
    invalid(`hosts[${index}].sshAliasSource 必须是 operator-ssh-config`);
  }
  if (typeof raw.workspacePathEnv !== "string" || !/^[A-Z][A-Z0-9_]{2,63}$/.test(raw.workspacePathEnv)) {
    invalid(`hosts[${index}].workspacePathEnv 必须引用环境变量名而不是路径`);
  }
  if (knownSshAliases && !knownSshAliases.has(raw.sshAlias)) {
    invalid(`hosts[${index}].sshAlias 不在当前提供的 SSH 插件别名集合中`);
  }
  const rawRefs = assertObject(raw.secretRefs, `hosts[${index}].secretRefs`);
  const secretRefs: Record<string, CredentialReference> = {};
  const entries = Object.entries(rawRefs);
  if (entries.length > 64) {
    invalid(`hosts[${index}].secretRefs 条目过多`);
  }
  for (const [name, reference] of entries) {
    if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(name)) {
      invalid(`hosts[${index}].secretRefs 包含无效引用名称`);
    }
    const refObject = assertObject(reference, `hosts[${index}].secretRefs.${name}`);
    assertOnlyKeys(refObject, REFERENCE_KEYS, `hosts[${index}].secretRefs.${name}`);
    if (typeof refObject.kind !== "string" || !KIND_SET.has(refObject.kind)) {
      invalid(`hosts[${index}].secretRefs.${name}.kind 不允许`);
    }
    const ref = safeReference(refObject.ref);
    const kindPatterns: Record<CredentialReferenceKind, RegExp> = {
      "docker-secret-file": /^secrets\/[a-z][a-z0-9_.-]{0,63}$/,
      "client-env": /^[A-Z][A-Z0-9_]{2,63}$/,
      "password-manager-ref": /^[a-z][a-z0-9_-]*:[a-z0-9][a-z0-9._/-]{1,120}$/,
      "systemd-credential": /^[a-z][a-z0-9_.-]{1,63}$/,
      "client-config-ref": /^mcp-client\/[a-z0-9][a-z0-9._-]{0,63}$/
    };
    if (!kindPatterns[refObject.kind as CredentialReferenceKind].test(ref)) {
      invalid(`hosts[${index}].secretRefs.${name}.ref 与引用类型不匹配（必须是名称/受限路径，不能是内联凭据）`);
    }
    secretRefs[name] = { kind: refObject.kind as CredentialReferenceKind, ref };
  }
  return {
    id: raw.id,
    role: raw.role as CredentialInventoryHost["role"],
    sshAlias: raw.sshAlias,
    sshAliasSource: "operator-ssh-config",
    workspacePathEnv: raw.workspacePathEnv,
    secretRefs
  };
}

/**
 * Validates a secret-free credential inventory. Any inline password/token,
 * bearer header, private key, unknown field, raw SSH destination, or absolute
 * secret-file path is rejected. SSH aliases are validated only for shape unless
 * the caller supplies the current alias set obtained from the SSH plugin.
 */
export function parseCredentialInventory(input: unknown, options: { knownSshAliases?: string[] } = {}): CredentialInventory {
  const raw = assertObject(input, "inventory");
  assertOnlyKeys(raw, TOP_LEVEL_KEYS, "inventory");
  if (raw.schemaVersion !== CREDENTIAL_INVENTORY_SCHEMA_VERSION) {
    invalid("schemaVersion 不受支持");
  }
  if (raw.description !== undefined) {
    if (typeof raw.description !== "string" || raw.description.length > 280 || /[\r\n]/.test(raw.description)) {
      invalid("description 必须是单行短文本");
    }
  }
  if (!Array.isArray(raw.hosts) || raw.hosts.length === 0 || raw.hosts.length > 16) {
    invalid("hosts 必须是 1-16 项的数组");
  }
  if (options.knownSshAliases && options.knownSshAliases.length === 0) {
    invalid("提供当前 SSH 别名集合时不能为空");
  }
  const known = options.knownSshAliases ? new Set(options.knownSshAliases) : null;
  const hosts = raw.hosts.map((host, index) => parseHost(host, index, known));
  const ids = new Set<string>();
  for (const host of hosts) {
    if (ids.has(host.id)) {
      invalid("hosts 包含重复 id");
    }
    ids.add(host.id);
  }
  return {
    schemaVersion: 1,
    ...(raw.description === undefined ? {} : { description: raw.description as string }),
    hosts
  };
}
