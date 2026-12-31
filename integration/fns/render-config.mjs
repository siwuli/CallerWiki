#!/usr/bin/env node
// CLI wrapper around render-config-core.mjs. Writes only to an explicit path
// (an ignored local config directory); never prints keys.
import { renderFnsConfig } from "./render-config-core.mjs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (!flag.startsWith("--")) {
      throw new Error(`无法解析参数：${flag}`);
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`参数 ${flag} 缺少值`);
    }
    args[flag.slice(2)] = value;
    i += 1;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const result = renderFnsConfig({
  upstream: args.upstream,
  out: args.out,
  registration: args.registration ?? "enabled"
});
process.stdout.write(`${JSON.stringify(result)}\n`);
