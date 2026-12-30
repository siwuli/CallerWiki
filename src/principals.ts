import type { Principal } from "./types.ts";

// P0 演示身份：全部为虚构标签，不是真实账号、密码或令牌。
// 生产接入必须由受信任的反向代理/OIDC 完成身份认证，并把已认证主体传给我方服务层。
export const DEMO_PRINCIPALS: Record<string, Principal> = {
  "alpha-reader": { id: "alpha-reader", scopes: ["team:alpha"] },
  "beta-reader": { id: "beta-reader", scopes: ["team:beta"] },
  "gamma-reader": { id: "gamma-reader", scopes: ["team:gamma"] },
  "admin-reviewer": {
    id: "admin-reviewer",
    scopes: ["team:alpha", "team:beta", "team:gamma", "reviewer"]
  }
};

export function getDemoPrincipal(id: string): Principal | null {
  const principal = DEMO_PRINCIPALS[id];
  return principal ? { id: principal.id, scopes: [...principal.scopes] } : null;
}
