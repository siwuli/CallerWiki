# 公网加固验收记录（本地与合成检查）

本记录覆盖公网 HTTPS、可选 MFA、FNS 路由策略和密码轮换几个检查点。所有自动化检查均运行在回环服务上，使用合成身份和合成 fixture，不使用外部编译器运行时。本仓库不声称完成过真实生产部署、公网 DNS/ACME、真实 FNS vault 或真实客户端设备验证。

## 增量检查点

| 检查点 | 范围 | 验证 |
|---|---|---|
| 公网 HTTP 入口 | 共享 HTTP 安全辅助模块、严格可信代理/规范 Origin/CSRF/Cookie 校验、请求边界、脱敏、有界限速器 | `tests/p4-security-helpers.test.ts`；并在完整套件中保持通过 |
| 可选 TOTP MFA | TOTP 注册与验证、加密 seed、单次恢复码、经密码校验的本地重置、加固会话与限速集成、MFA 界面、脱敏审计详情 | `tests/p4-mfa.test.ts`、`tests/p4-auth-mfa.test.ts`、`tests/p4-cli-mfa.test.ts`、`tests/p4-request-bounds.test.ts`；部署策略检查点的完整套件 |
| 公网 FNS allowlist 与部署策略 | 精确 FNS 3.7.2 公网路由 allowlist、通用 Caddy/FRP/CrowdSec/Compose 示例、CallerWiki public-edge overlay、静态策略检查器 | `npm run public-edge:check`（90 项检查）、`tests/p4-public-edge.test.ts`、`tests/p4-public-edge-policy.test.ts` 及变异负例 |
| 安全密码轮换 | 已认证自助修改（当前密码；已注册 MFA 时还需真实 TOTP 或恢复码；CSRF/同源；限速重新认证）、credential epoch 会话与挑战失效、保留 scoped API/MCP token、本地 `auth-password-rotate`（仅环境变量/0600 文件，持久失败限速）、安全重新登录界面 | `tests/p4-password.test.ts`（6 项：CSRF/密码/因素校验、会话/挑战撤销、并发、scoped MCP 连续性、CLI 限速/文件、私有回环到 HTTPS 分阶段流程、界面接线） |
| FNS 默认排除收紧 | 从默认 FNS allowlist 和 Caddy 示例移除公开 `/api/user/login` 与 `/api/user/change_password`；保留注册和管理排除；增加策略检查与变异用例 | `npm run public-edge:check`（90 项检查）、`tests/p4-public-edge-policy.test.ts` |

对应文档提交只修改文档，不修改代码或测试。

## 本地测试证据

- `npm test`：共 110 项，**99 项通过**，0 项失败，**11 项可选外部编译器测试跳过**，因为未安装编译器 CLI。默认套件无需该依赖即可运行。
- `npm run public-edge:check`：**90 项检查通过**。
- `node --check assets/app.js`：通过。
- `git diff --check`：通过。
- 新测试覆盖：TOTP RFC 6238 向量、AES-256-GCM seed 与用户绑定、恢复码哈希与单次使用、待确认注册、重放拒绝、MFA 停用/重新生成/本地重置、缺密钥失败关闭、API token/MCP 独立性、公网启动配置失败关闭、`__Host-`/Secure Cookie、Host/Forwarded/Origin/CSRF 负例、XFF 伪造抵抗、每账户分布式与每客户端限速及 `Retry-After`、有界限速映射、畸形/超大请求边界、审计/日志脱敏、FNS allowlist 精确性、策略拒绝公网端口、通配代理、注册/管理路由、凭据日志和直接 FRP 端口、密码复用/弱密码拒绝、并发轮换串行化、过期会话/挑战 epoch 失效、CLI 持久限速、恢复码消耗、token 保留以及私有到 HTTPS 的分阶段 MFA 注册。

## 独立验证状态

- 维护者在真实 Linux 主机上使用本地合成 TLS 边缘进行的独立验证通过了核心密码与 REST 流程，包括密码轮换。该结果属于预生产证据，不是实际生产部署验收。
- Docker/Compose 运行时、Caddy/FRP/CrowdSec 二进制、公网 TLS/ACME/DNS、防火墙规则、真实 FNS 3.7.2 服务、原生 Obsidian 桌面/Android HTTPS+WSS 与附件、外部 MCP 客户端、真实 MFA 验证器或设备，以及生产卷上的备份恢复，均未由本本地套件验证。
- 未实现 Passkey/WebAuthn；TOTP 仍为可选项。公开模板与路由 allowlist 在公开暴露前仍需要在授权的隔离环境中独立验证。
