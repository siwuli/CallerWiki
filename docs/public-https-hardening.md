# 公网 HTTPS 加固、可选 TOTP 与 FNS 公网路由

本指南说明通过公网 HTTPS 端点暴露 CallerWiki 前必须完成的边界加固。仓库提供可审阅的通用模板和静态检查；不包含真实主机名、凭据、密钥、私有数据或生产部署。自动化套件中的所有内容均使用回环服务和合成 fixture。

## 1. 公网拓扑与信任边界

```text
Internet / native FNS clients / MCP clients
        | HTTPS (443) / WSS
        v
Public VPS: Caddy
   |-- callerwiki.<public-host> --> 127.0.0.1:18787 --+
   `-- fns.<public-host>        --> 127.0.0.1:19001 --+ FRP remote ports
                                                     | loopback-bound
        Internet --> FRP control 7000 (TLS + token; firewall allowlist)
                                                     v
Private host: frpc
   |-- 127.0.0.1:8787  (CallerWiki Compose host publication)
   `-- 127.0.0.1:19000 (FNS 3.7.2 Compose host publication)
```

- 公网入口只允许 Caddy 的 `80/443`（80 端口仅用于 ACME 与跳转）以及由防火墙限制来源的 FRP 控制端口。CallerWiki `8787`、FNS `19000`、FRP 回环端口 `18787/19001`、Caddy 管理 API 和 FNS 管理界面必须无法从公网 Internet 访问。
- FRP 控制与数据连接使用 TLS 和来自环境的随机 token。Caddy 在公网 VPS 终止 TLS，因此在该边界可以看到明文应用流量。如果该信任模型不可接受，请改用 WireGuard、Tailscale 等私有隧道。
- Caddy 只转发显式匹配项，其余路径一律返回 `404`。其默认日志编码器会脱敏 `Authorization`、`Cookie`、`Set-Cookie` 与 `Proxy-Authorization`。不要启用 `log_credentials`，不要记录请求体或凭据。
- CallerWiki 进程绝不会直接监听公网接口。Compose 仍只发布到宿主机 `127.0.0.1`。容器内对端是固定的 Docker bridge 网关（示例 overlay 中为 `172.30.0.1`），因此 `CALLERWIKI_TRUSTED_PROXIES` 必须匹配 `CALLERWIKI_DOCKER_GATEWAY`，而不是任意私有范围或通配符。

## 2. CallerWiki 公网配置（失败关闭）

公网 overlay 是 `deploy/compose.public-edge.yaml`，要求：

| 变量 | 要求 | 作用 |
|---|---|---|
| `CALLERWIKI_PUBLIC_ORIGIN` | 不含路径、query 或用户信息的规范 `https://` origin | 固定的 Host/Origin/CSRF/Cookie 锚点；绝不从请求头推导 |
| `CALLERWIKI_TRUSTED_PROXIES` | 逗号分隔的精确 IP/CIDR；不允许 `*`、主机名或空条目 | 只检查或使用来自这些对端的 `X-Forwarded-*` 解析客户端 IP |
| `CALLERWIKI_SECURE_COOKIES` | 公网 HTTPS 必须为 `1` | 为会话与 MFA Cookie 增加 `Secure` 与 `__Host-` 前缀 |
| `CALLERWIKI_ALLOWED_HOSTS` | 显式包含规范公网 Host 以及本地健康检查使用的回环名称 | Host allowlist |
| `CALLERWIKI_ALLOWED_ORIGINS` | 显式包含规范公网 Origin；拒绝非回环 `http://` origin | 浏览器 Origin/Referer allowlist |
| `CALLERWIKI_MFA_KEY` 或 `CALLERWIKI_MFA_KEY_FILE` | 可选：32 个随机字节（64 个十六进制字符或 base64）；文件必须仅属主可访问且权限 `0600` | 仅 TOTP 注册和验证需要；缺少时非 MFA 流程仍可工作，MFA 失败关闭 |

出现以下情况时拒绝启动：

- 设置公网 origin 但 `CALLERWIKI_TRUSTED_PROXIES` 为空；
- 配置可信代理但没有 `CALLERWIKI_PUBLIC_ORIGIN`；
- 公网 origin 不是 HTTPS；
- 公网 HTTPS origin 未启用安全 Cookie；
- allowlist 缺少规范 Host/Origin，或包含非回环明文 `http://` origin；
- 代理列表或 Host allowlist 包含通配符、空条目、要求填 IP 处填主机名，或无效 CIDR。

**回环兼容性：** 未设置 `CALLERWIKI_PUBLIC_ORIGIN` 与 `CALLERWIKI_TRUSTED_PROXIES` 时，CallerWiki 保留原有不带 `Secure` 或 `__Host-` 前缀的 `callerwiki_session` Cookie，从 socket 推导协议，校验本地 Host，并忽略转发请求头。这是私有/回环模式，不是公网部署模式。

## 3. 请求、浏览器与日志加固

- **规范 origin：** 公网模式始终使用 `CALLERWIKI_PUBLIC_ORIGIN`。来自可信对端的 `X-Forwarded-Proto` 必须是单一 `https`，`X-Forwarded-Host` 必须等于规范 Host。Host 与 Origin 请求头不能创建或覆盖公网 origin。
- **CSRF：** 会话写入要求同源 `Origin` 或 `Referer`，并携带绑定会话的 `x-csrf-token`。登录与 MFA 验证也要求同源来源。API token 请求不依赖环境 Cookie，但发送的任何 Origin 仍会检查。
- **Cookie：** `HttpOnly`、`SameSite=Strict`、`Path=/` 且无 `Domain`。HTTPS 使用 `Secure` 和 `__Host-` 前缀（`__Host-callerwiki_session`、`__Host-callerwiki_mfa`）。拒绝重复 Cookie 名、非法字符和超大值。退出与验证会清除对应 Cookie。
- **会话：** 256 位随机 token，服务端只存哈希。每个用户的活跃会话数有上限，超出时撤销最旧会话。停用账户，或启用、停用、本地重置 MFA，会撤销其他或全部会话。密码修改也会撤销会话。会话与 MFA 挑战记录带有 `credentialVersion`；密码修改递增该 epoch，因此与撤销清理并发的旧会话或挑战仍无法通过校验。MFA 与密码修改只影响浏览器登录，不影响现有最小权限 bearer API 或 MCP token（除非 owner 显式撤销）。
- **请求边界：** URL 2048 字符，请求头 16 KiB，最多 100 个请求头，请求体 1 MiB（MCP 响应上限也为 1 MiB）。服务器拒绝冲突的 `Content-Length`/`Transfer-Encoding`、压缩的或未知 `Content-Encoding`、非 JSON 会话写入，以及畸形或数组 JSON。它设置请求头/请求/keep-alive 超时和每连接请求数限制。
- **日志与错误：** 未预期异常只返回固定的 `INTERNAL_ERROR` 载荷。服务器日志只包含低基数错误码/名称。CLI 错误文本和审计详情经过 `redactSensitiveText`/`redactSensitiveValue`，覆盖 bearer 值、Cookie、CallerWiki token 前缀、query 参数和 key/value 凭据。审计详情有深度、数量和长度上限。Caddy 保留默认凭据脱敏。

## 4. 登录限速与账户枚举

实现位于 `src/rate-limit.ts` 和 `src/auth.ts`。

- 每账户（规范化用户名哈希桶）：15 分钟内 5 次失败后锁定 15 分钟。来自不同 IP 的分布式尝试共享账户预算。
- 每客户端（通过可信代理解析出的客户端 IP）：15 分钟内 20 次失败后锁定 15 分钟。用户名喷洒尝试共享客户端预算。
- 在途预留防止并发尝试绕过检查。成功登录只清除账户失败计数，不清除客户端失败计数。账户和客户端映射都有 `maxEntries` 上限，并淘汰最旧条目，防止内存无限增长。
- 未知用户、错误密码和已停用账户都返回相同消息的 `401 AUTH_INVALID_CREDENTIALS`。未知用户仍执行一次伪 scrypt 验证。限速返回带秒级 `Retry-After` 的 `429 AUTH_RATE_LIMITED`，不泄露账户是否存在或是否注册 MFA。
- 客户端不在可信代理列表中时，IP 取自直接对端。可信对端场景从右向左读取链，剥离可信跳点，使用最右侧不可信地址。无效、超大或多值链会回退到对端地址。
- MFA 验证、注册确认、停用与恢复码重新生成使用独立 MFA 预算（15 分钟内 8 次账户 / 25 次客户端失败）。一次性挑战 5 分钟后过期，最多允许 5 次尝试，成功后原子消费。

## 5. 可选本地 TOTP、恢复与本地重置

TOTP 是**可选项**。未注册账户的密码登录保持不变。实现只使用 Node 内置 crypto，不增加运行时依赖。

### 5.1 流程

1. 已认证会话使用当前密码调用 `POST /api/auth/mfa/totp/begin`。服务器生成 20 字节随机 TOTP seed（以 Base32 只显示一次）和 `otpauth://totp/...` URI，以**待确认**状态保存，10 分钟后过期。
2. `POST /api/auth/mfa/totp/confirm` 提交当前 6 位验证码。只有验证成功后才启用 MFA，同时服务器生成 8 个一次性恢复码。确认前 MFA 不生效。
3. 注册后，密码登录返回 `200 {mfaRequired:true, expiresInSeconds:300}`，并只设置一个 5 分钟有效的 `HttpOnly` MFA 挑战 Cookie，不创建会话。客户端必须使用 `{code}` 或 `{recoveryCode}` 调用 `POST /api/auth/mfa/verify` 才能创建会话。
4. `POST /api/auth/mfa/disable` 要求当前密码加上当前 TOTP 或未使用恢复码。`POST /api/auth/mfa/recovery/regenerate` 要求当前密码与当前 TOTP。两者都会轮换或撤销受影响的会话。
5. 每个恢复码只能使用一次。重新生成会使所有旧码失效。TOTP 使用 +/-1 步窗口，并拒绝此前已消费的计数器。

### 5.2 Seed 与恢复码存储

- TOTP seed 在用户记录内使用 **AES-256-GCM** 加密。密钥来自 `CALLERWIKI_MFA_KEY` 或 `CALLERWIKI_MFA_KEY_FILE`；文件必须仅属主可访问且权限 `0600`。AAD 绑定 `callerwiki:mfa:v1:totp:<userId>:<username>`。错误密钥或用户无法解密 seed。
- key id 是短 SHA-256 指纹，不是密钥本身。仓库不包含真实密钥。
- 恢复码是分四组显示的 16 字符随机值（约 80 位熵）。服务器只保存每个恢复码的独立 salt、SHA-256 哈希和使用时间，绝不保存明文。
- 挑战 token 只保存哈希。用户记录与公开 API 响应永不返回加密 seed、恢复码明文或挑战明文。

### 5.3 独立恢复与限制

- 验证器丢失但仍有未使用恢复码时，在 `/api/auth/mfa/verify` 使用该恢复码登录并生成或保存新恢复码。
- 验证器与全部恢复码都丢失时，运维人员可以在私有主机和数据卷上运行：
  `node src/server.ts auth-mfa-reset --data <data> --username <name>`，并提供 `CALLERWIKI_AUTH_PASSWORD` 或 `CALLERWIKI_AUTH_PASSWORD_FILE`。账户密码仍会校验。此操作没有 HTTP 路由；它清除 MFA/恢复码并撤销该用户全部会话。拥有服务器文件与密码访问权本身已经位于信任边界内，这不是远程绕过。
- 如果 `CALLERWIKI_MFA_KEY` 及其文件均丢失，已启用 MFA 的用户无法完成第二因素（以 `MFA_NOT_CONFIGURED` 失败关闭）。请恢复密钥备份或使用上述本地重置；本地重置不需要解密 seed。密钥与恢复码备份应分别保存在受控存储中。
- 本项目不实现 passkey/WebAuthn。未来可以作为独立阶段引入，并需设计浏览器 ceremony、RP ID/Origin 绑定、挑战存储与依赖审查。如果不需要 TOTP，请保持关闭，依赖强且唯一的密码、最小权限 token、限速与分阶段上线。
- 不会强制 owner 轮换密码。

### 5.4 MFA API 与 CLI 摘要

| 入口 | 认证 | 动作 |
|---|---|---|
| `GET /api/auth/mfa/status` | 本地会话 | 返回启用/待确认状态、剩余恢复码数量以及 key 是否配置；永不返回 seed |
| `POST /api/auth/mfa/totp/begin` | 会话 + CSRF + 当前密码 | 生成只显示一次的待确认 seed |
| `POST /api/auth/mfa/totp/confirm` | 会话 + CSRF + 验证码 | 确认后启用 MFA，并返回一次性恢复码 |
| `POST /api/auth/mfa/verify` | MFA 挑战 Cookie + 同源 | 用 TOTP 或恢复码换取会话 |
| `POST /api/auth/mfa/disable` | 会话 + CSRF + 密码 + 第二因素 | 停用 MFA 并撤销其他会话 |
| `POST /api/auth/mfa/recovery/regenerate` | 会话 + CSRF + 密码 + TOTP | 生成新恢复码并使旧码失效 |
| `auth-mfa-reset` CLI | 私有主机 + 数据访问 + 账户密码 | 无 HTTP 入口的本地最后恢复手段 |

启用 MFA 后，`auth-token` CLI 也不能绕过。受限进程必须提供 `CALLERWIKI_AUTH_TOTP` 或 `CALLERWIKI_AUTH_RECOVERY_CODE`。密码和验证码不能作为命令行参数传入，也不会被命令打印。

### 5.5 自助修改密码与本地 CLI 轮换

**HTTP 自助服务（本地 owner/member 会话）**

- `POST /api/auth/password/change` 接受 JSON `{currentPassword, newPassword, code?, recoveryCode?}`。
- 只允许 `kind=session`。公共变更校验要求同源 `Origin` 或 `Referer` 及绑定会话的 `x-csrf-token`；API token 调用返回 `403`。
- 先使用 `reauth` 限速预算（15 分钟内 5 次账户 / 20 次客户端失败）校验当前密码，然后在 `credential:<userId>` 锁下再次校验。启用 MFA 时，必须且只能提供一个当前 TOTP 或一个未使用恢复码，使用 MFA 预算（8/25）。
- 新密码规则：12–128 字符，不全为空白，至少包含大写、小写、数字、符号中的三类，不能是常见弱密码或单字符/短重复模式，不能与当前密码相同或仅大小写不同。写入前会再次校验哈希。
- 成功后，通过一次用户记录写入替换 scrypt 密码哈希、递增 `credentialVersion`，并持久化已消费的 TOTP 计数器或恢复码。随后撤销该用户全部会话和全部未消费 MFA 挑战。会话校验也会检查 credential epoch，因此与清理并发竞态的旧会话或挑战会立即失效。
- 响应只包含 `{changed, reauthenticate, sessionsRevoked, credentialVersion, mfaChallengesRevoked, apiTokensPreserved}`；不包含密码、验证码、恢复码或哈希。它还会设置 Cookie，清除浏览器会话与 MFA 挑战。
- Account/Security 设置页增加修改密码表单（当前密码、新密码、确认、当前验证码或恢复码）。成功后清空表单及前端会话/文档状态，返回登录页并提示使用新密码登录。启用 MFA 的账户下次登录仍需第二因素。
- API 与 MCP token 不会因密码修改而轮换或撤销。同一数据卷中现有读取、作者、提案和审核 token 保留 capability 与数据范围。需要时通过 token 管理单独撤销。

**本地 CLI 轮换**

```bash
# Current password and MFA factor come only from restricted process env or
# owner-only files. New password may come only from CALLERWIKI_NEW_PASSWORD or
# CALLERWIKI_NEW_PASSWORD_FILE; command-line password arguments are rejected.
export CALLERWIKI_AUTH_PASSWORD_FILE=<owner-only 0600 current-password file>
export CALLERWIKI_NEW_PASSWORD_FILE=<owner-only 0600 new-password file>
# With MFA enabled, provide exactly one factor; omitting both is rejected:
# export CALLERWIKI_AUTH_TOTP=<current 6-digit code>
# export CALLERWIKI_AUTH_RECOVERY_CODE=<one unused recovery code>
export CALLERWIKI_MFA_KEY_FILE=<0600 mfa key file>   # only when TOTP is enabled
node src/server.ts auth-password-rotate --data <data-dir> --username owner
```

- 显式拒绝 `--new-password`、`--current-password`、`--password` 及等价 camel-case 参数。`readBootstrapPassword` 使用 `lstat`，拒绝符号链接、非普通文件和 POSIX group/other 权限位。
- CLI 与 HTTP 路径共用同一 `credentialVersion`、用户记录写入和会话/挑战撤销逻辑。失败计数持久化在数据目录的 `authCliThrottle` 集合（按用户名哈希分键）：独立 CLI 进程累计 5 次失败后会阻塞操作 15 分钟。因并发修改而过期的正确密码也会记录一次失败。失败永不改变密码或撤销 token。
- `auth-token` 与 `auth-password-rotate` 绝不把密码或因素写入标准输出、错误或审计记录。新密码校验失败、错误密码或错误因素不会改变任何凭据记录。

### 5.6 公网暴露前分阶段本地注册 MFA

如果尚未通过私有隧道注册真实手机或硬件验证器，不要先通过公网 UI 暴露未注册 MFA 的 owner。推荐顺序已在 `tests/p4-password.test.ts` 中用合成数据验证：

1. **私有/回环阶段：** 只启动私有 `compose.yaml`（及可选 FNS），或通过私有 VPN/受控回环隧道访问。此时不启用 `CALLERWIKI_PUBLIC_ORIGIN`。以 owner 登录，在安全设置中开始 TOTP，用目标验证器扫描或输入密钥，提交当前验证码确认，并保存一次性恢复码。此阶段可以创建现有读取/作者 scoped API token。
2. **停止私有入口：** 保持数据卷、`CALLERWIKI_MFA_KEY` 值或文件、FNS 和 secret 不变。绝不把 MFA seed、恢复码或新密码写入仓库、日志或聊天。
3. **HTTPS 公网阶段：** 启用 `compose.public-edge.yaml`、显式 `CALLERWIKI_PUBLIC_ORIGIN`、可信代理、安全 Cookie 和 Caddy/FRP allowlist。通过 HTTPS 登录，确认响应只返回 `mfaRequired` 挑战，然后用当前 TOTP 或单次恢复码完成登录。检查带 `Secure` 的 `__Host-callerwiki_session` Cookie。
4. **验证原生 bearer 访问不受影响：** 切换前后，现有 scoped bearer token 继续以相同 capability 和数据范围访问 `/mcp`。不要因 MFA 修改或轮换这些 token。
5. **修改密码：** 在私有或 HTTPS 设置页，或通过 CLI 执行 `currentPassword + MFA -> newPassword`。全部浏览器会话与挑战失效；使用新密码和新的 TOTP/恢复码重新登录，并确认旧 scoped API token 仍可用。

该顺序只在本地使用合成数据验证过：私有回环注册、停止监听、以显式公网 origin/可信代理/安全 Cookie 启动、MFA 登录以及成功的 `/mcp` bearer 请求。它未验证真实验证器、真实隧道或真实 HTTPS 客户端设备。

## 6. FNS 3.7.2 协议与公网路由

本次审查基于上游固定标签 3.7.2 的
[router.go](https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/internal/routers/router.go)、
[router_api.go](https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/internal/routers/router_api.go)、
[REST_API.md](https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/docs/REST_API.md)
与 [ws_api.md](https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/docs/ws_api.md)。
本地测试套件没有运行真实 FNS 服务。

### 6.1 HTTPS/WSS 与原生客户端

- 官方 WebSocket 端点是 **`GET /api/user/sync`**，不是 `/api/ws` 或单独的 9001 端口。HTTP Upgrade 后，客户端第一条 `Authorization|<token>` 消息用于认证用户。原生 WSS 客户端必须使用通过私有 FNS 路径签发的窄权限 token；公网边缘不提供登录、修改密码或创建 token。
- 原生 Obsidian 插件（桌面端和 Android 共用官方插件协议）使用 `https://<FNS public host>` 作为服务器。当 Android 信任证书且代理保留 Upgrade、不剥离 `Connection`、`Upgrade`、`Authorization` 或 `X-Client` 时，REST 使用 HTTPS，WebSocket 会自动使用 WSS。
- Caddy `reverse_proxy` 透明转发 WebSocket Upgrade。`Caddyfile.example` 把 `/api/user/sync` 放入精确 GET allowlist，且不重写路径或剥离升级请求头。
- **本地未验证：** 真实 Android/桌面 Obsidian、证书链、离线合并、分块附件上传或 FNS 3.7.2 容器。协议审查和静态 allowlist 不等于设备验收。

### 6.2 精确 FNS 公网 allowlist

机器可读源为 `deploy/public-edge/fns-route-allowlist.json`。`scripts/check-public-edge-policy.ts` 会逐项与 `Caddyfile.example` 对比，防止文档与配置漂移。

| 方法 | 公网路径 | 用途 |
|---|---|---|
| GET | `/api/health`、`/api/version` | 不包含用户数据的未认证只读健康/版本元数据 |
| GET | `/api/user/info`、`/api/user/sync`、`/api/vault` | 用户信息、官方 WebSocket 和 vault 发现；后两者按协议认证 |
| GET/POST/DELETE | `/api/note` | 使用已认证用户 token 读取、创建/更新或删除笔记 |
| GET | `/api/notes` | 分页笔记列表 |
| POST | `/api/note/rename` | 改名 |
| PUT | `/api/note/restore` | 从回收站恢复 |
| GET/POST/DELETE | `/api/file` | 使用已认证用户 token 下载、上传或删除附件 |
| GET | `/api/file/info`、`/api/files` | 附件元数据与列表 |
| POST | `/api/file/rename` | 附件改名 |
| PUT | `/api/file/restore` | 恢复附件 |
| GET | `/api/folder`、`/api/folders`、`/api/folder/notes`、`/api/folder/files`、`/api/folder/tree` | 文件夹读取与发现 |
| POST/DELETE | `/api/folder` | 创建/更新或删除文件夹 |
| GET | `/api/setting`、`/api/settings` | 读取/列出 Obsidian `.obsidian` 设置 |
| POST/DELETE | `/api/setting` | 创建/更新或删除设置 |
| POST | `/api/setting/rename` | 设置改名 |

公网登录与修改密码路由被有意排除在默认 allowlist 之外。原生 WSS 客户端需要私下签发的窄权限 token；FNS 账户、token 和密码修改通过私有路径管理，不通过公网边缘。

**明确排除**（公网请求应返回 `404`）：

- `/api/user/login` 与 `/api/user/change_password`（公开 FNS 登录与密码修改）、`/api/user/register`（注册）、`/api/user/auth/oidc/*`、`/api/oauth/*`、`/api/webgui/config`
- `/api/admin/*`（配置、用户管理、重启/升级/GC、WS 客户端/强制登出）
- `/api/token`、`/api/tokens*`、`/api/token/:id/*`（FNS token 管理）
- `/api/share*`（匿名分享与 Share-Token 读取）
- `/api/mcp*`（FNS 原生 MCP 读写端点）
- `/api/backup/*`、`/api/storage*`、`/api/git-sync/*`、`/api/sync-logs`、`/api/support`、`/api/version/probe`
- `/api/vault` 写入/删除/重建/强制删除操作；`/api/note/histories`、`history/restore`、`append/prepend/replace/frontmatter/backlinks/outlinks`、`recycle-clear` 以及未列出的 `/api/folder/*` 写操作
- `/`、`/webgui/*`、`/share/*` 等 WebGUI/分享页面；通过单独的私有端口或路径管理，不要放到公网 FNS 主机

策略重要性：

- 唯一允许匿名读取的是 `/api/health` 与 `/api/version` 元数据。不允许匿名笔记、附件或分享数据路由。
- 用户数据路由需要 FNS 用户 token。FNS 用户、管理员、CallerWiki owner 与 CallerWiki 的 FNS service token 彼此独立。CallerWiki 的内部 service token 不需要经过公网 FNS 代理；原生客户端使用自己的 FNS 账户和私下签发的窄权限 token。
- FNS 管理、注册、公开登录/修改密码和 token 管理只通过私有 VPN、回环或受控管理路径。`render-config` 继续默认关闭 `webgui-port`、`share-port` 与注册。公网代理不会添加或伪造 `X-Client: WebGui`，而是保留原生插件的 client scope。
- 现有 FNS 配置渲染器保持 `trusted-proxies` 为空（3.7.2 默认信任回环）。在 Docker+FRP 路径下，FNS 看到的对端不是稳定公网客户端，因此不应盲目启用 XFF 信任。CrowdSec 和防火墙规则补充 FNS 内置限速；CallerWiki 自身的每账户与每客户端限速见第 4 节。绝不要把 FNS `trusted-proxies` 设置为 `*`。

## 7. Caddy、FRP 与 CrowdSec 通用示例

模板位于 `deploy/public-edge/`：

- `Caddyfile.example`：TLS 终止、精确 CallerWiki/FNS allowlist、安全请求头、默认拒绝、日志轮转与默认凭据脱敏。
- `frps.toml.example` / `frpc.toml.example`：TLS 与环境提供的 token；FRP 远程代理只绑定公网 VPS 回环端口 `127.0.0.1:18787/19001`。
- `env.public-edge.example`：占位主机名和环境值，不含真实 secret。
- `crowdsec/`：Caddy JSON 日志采集示例与 firewall-bouncer 说明。

通用步骤（替换占位符；本地自动检查均未实际执行这些步骤）：

1. 在私有主机上创建 `secrets/fns_token`、`secrets/bootstrap_password` 以及可选的 `secrets/mfa_key` 等 secret 文件。它们必须是权限 `0600`、属主 UID/GID 10001 的普通文件。绝不把值放入 `.env`、shell 历史、聊天或仓库。
2. 从 `deploy/public-edge/env.public-edge.example` 填写私有部署环境值。生成 `FRP_AUTH_TOKEN` 并通过进程环境或 secret manager 注入，不写入提交的 `.toml` 或示例文件。`CALLERWIKI_PUBLIC_HOST` 与 `FNS_PUBLIC_HOST` 使用真实公网 TLS 名称；`CALLERWIKI_PUBLIC_ORIGIN` 是规范 `https://` 值。
3. 在私有主机运行 `frpc.toml`，在公网 VPS 运行 `frps.toml` 和 Caddy。公网 VPS 只允许来自私有主机固定出口 IP 的 FRP 控制端口，并向公网开放 `80/443`。`proxyBindAddr=127.0.0.1` 使 `18787/19001` 仅监听回环；宿主机防火墙不得放行它们。
4. 使用现有部署手册启动 CallerWiki/FNS。公网 overlay 命令示例：

   ```bash
   cd <checkout>/deploy
   docker compose -f compose.yaml -f compose.fns.yaml \
     -f compose.public-edge.yaml [-f compose.mfa.yaml] up -d --build
   node ../scripts/check-public-edge-policy.ts
   ```

5. 从公网边缘验证 `https://<callerwiki-public-host>` 与 `https://<fns-public-host>`。先做健康检查和负向检查，确认 `/api/user/login`、`/api/user/change_password`、`/api/user/register` 返回 `404`，再运行正向 FNS 原生协议和 CallerWiki MCP 测试。使用 `caddy validate --config ... --adapter caddyfile` 验证并重载 Caddy；对已安装 FRP 版本使用匹配的 `frps verify`/`frpc verify` 命令。
6. CrowdSec 请遵循 `deploy/public-edge/crowdsec/README.md`：只采集 Caddy 日志，并通过宿主机防火墙 bouncer 执行处置。不要公开 CrowdSec API 或管理端口。

防火墙原则（示例，不会自动修改系统）：

- 公网 VPS 入口：`80/tcp` 与 `443/tcp`；`7000/tcp` 仅允许私有主机出口 IP；拒绝其他全部流量，尤其是 `18787/19001/8787/19000`。
- 私有主机：`8787/19000` 只绑定 `127.0.0.1`；Compose 发布绝不使用 `0.0.0.0`、`::` 或 `network_mode: host`。
- FNS 3.7.2 管理、注册、公开登录/修改密码和 token 不在公网 Caddy allowlist 中。通过回环 SSH 隧道或 VPN 管理。

## 8. 静态策略检查与负例

`npm run public-edge:check`（`node scripts/check-public-edge-policy.ts`）检查：

- 每个 Compose 文件都不使用 host network，所有端口都以 `host_ip` `127.0.0.1` 发布；不存在短语法公网发布。公网 overlay 不增加端口，并强制规范 origin、安全 Cookie 与显式可信代理 CIDR；
- Caddy 没有字面明文公网站点，关闭管理 API，不记录凭据，只为 CallerWiki 暴露 `/`、`/assets/app.css`、`/assets/app.js`、`/api/*` 与 `/mcp`，精确匹配 JSON FNS allowlist，两台主机都默认拒绝未匹配路径，并排除公开登录与密码修改、注册、管理、token、分享、备份、存储、git-sync、原生 MCP 和 WebGUI 路由；
- FRP 把代理监听器绑定到回环，启用 TLS，只允许 `18787/19001`，绝不把 `8787/19000` 直接映射到公网端口，并从环境模板获取 token；
- 公网环境示例使用 HTTPS origin、安全 Cookie、非通配可信代理、占位主机名以及与 Caddy 输出匹配的 CrowdSec 日志路径。

`tests/p4-public-edge-policy.test.ts` 会修改模板（公网主机 IP、新增端口、公开登录/修改密码路由、注册/管理路由、移除 `404`、通配代理、记录凭据、直接 FRP 端口），并断言策略拒绝每种修改。

## 9. 验证计划与限制

### 9.1 本仓库已执行的检查

- 默认 Node 测试套件（共 110 项：99 项通过、11 项可选外部编译器测试跳过、0 项失败）覆盖 TOTP RFC 6238 向量、AES-256-GCM seed 与用户绑定、恢复码哈希与单次使用、待确认注册、重放拒绝、MFA 停用/重新生成/本地重置、缺密钥失败关闭、API token/MCP 独立性、公网启动配置失败关闭、`__Host-`/Secure Cookie、Host/Forwarded/Origin/CSRF 负例、XFF 伪造抵抗、每账户分布式与每客户端限速及 `Retry-After`、有界限速映射、畸形/超大请求边界、审计/日志脱敏、FNS allowlist 精确性和策略拒绝不安全模板。
- 密码轮换测试拒绝缺少 CSRF、错误当前密码、错误 MFA 因素、弱密码和密码复用。它们验证成功轮换会使旧会话与未完成 MFA 挑战失效，新密码加新因素可以登录，且 read/author scoped MCP token 仍可用。测试还覆盖并发轮换（只有一个提交成功，过期会话不能提交）、CLI 受限文件/环境、拒绝命令行密码参数、持久失败限速、单次恢复码以及错误因素时不改变凭据。还覆盖从回环 MFA 到公网 HTTPS 登录的分阶段流程、现有 bearer 通过 `/mcp` 访问、UI 入口和重新登录状态清理。
- `npm run public-edge:check` 运行静态策略断言。
- `node --check assets/app.js` 检查浏览器资产语法。

本地套件**不**运行 Docker、Caddy、FRP 或 CrowdSec，不连接真实 FNS 服务，也不验证 Android/Obsidian 设备、真实网络路径或真实模型请求。

### 9.2 公网暴露前必须完成的独立验证

1. `docker compose config`、构建/启动、`/api/health/live|ready`，以及数据卷/secret 所有权、非 root 与只读根行为。
2. `caddy validate`、FRP `verify`、证书/ACME/DNS、Caddy 日志脱敏、CrowdSec 决策和防火墙 bouncer。
3. 从公网确认 `8787/19000/18787/19001/7000` 不可达，并确认 FNS `/api/user/login`、`/api/user/change_password`、`/api/user/register`、`/api/admin/*`、`/api/token*`、`/api/share*`、`/api/mcp*` 和 `/api/webgui/*` 都返回 `404`；确认未列入 allowlist 的 CallerWiki 路径也返回 `404`。
4. 对 Host/Forwarded/Origin 伪造、最左 XFF 伪造、重复 Cookie、缺少 CSRF、带 `Retry-After` 的登录限速和未知账户一致响应做负例测试。
5. 使用真实 FNS 3.7.2 实例关闭注册，创建隔离用户与 vault，并通过私有路径签发窄权限 token。然后使用桌面和 Android Obsidian 客户端通过 HTTPS + WSS 连接 `/api/user/sync`。验证笔记、附件和重连行为；登录、修改密码和管理仍留在私有路径。
6. 使用兼容外部 MCP 客户端，以公网暴露的最小权限 bearer token 执行读取、来源写入、提案和独立审核。验证撤销立即生效，且 MFA 不阻塞 API token。
7. 如果启用 TOTP，测试注册、确认、退出/登录、恢复码、重新生成、停用、错误/重放验证码、密钥丢失后的失败关闭，以及本地 `auth-mfa-reset`。确认没有强制 owner 轮换密码。
8. 测试真实浏览器和 CLI 密码轮换：当前密码加 MFA，CSRF、密码和因素负例，拒绝弱密码与复用，旧会话和未完成挑战失效，新密码加 MFA 登录，以及现有 scoped API/MCP token 继续访问。按第 5.6 节在切换到 HTTPS 前私下注册 MFA。
9. 备份密钥、恢复码和数据卷，通过部署手册恢复，并验证恢复后的 MFA、会话、API token 和已撤回内容。

## 10. 分阶段上线与未验证项

推荐顺序：**私有/回环基线** -> **关闭注册且管理私有的 FNS；原生 Obsidian 连接测试 vault** -> **精确公网 FNS allowlist + WSS** -> **带安全 Cookie、Origin/CSRF 校验与限速的公网 CallerWiki HTTPS** -> **带恢复演练的可选 TOTP** -> **CrowdSec/防火墙策略** -> **扩大流量前进行受控监控与备份演练**。任一阶段失败时，回退到上一已验证镜像/配置及其兼容数据备份。回环或静态策略通过不等于公网验收。

未验证项与限制：

- 本地未运行 Docker、Caddy、FRP 或 CrowdSec；模板语法必须与真实环境中已安装版本核对。
- 未连接真实 FNS 3.7.2 服务，也未使用真实 Android/桌面 Obsidian 验证 WSS、分块附件或离线合并。上游 WebSocket 与附件操作仍使用 last-write-wins/非强一致语义。
- 不支持 passkey/WebAuthn；TOTP 为可选项。丢失全部 MFA 材料且无法访问本地数据和账户密码时没有远程恢复路径；这是安全边界，不是缺陷。
- FNS 原生 MCP、管理、注册、公开登录与修改密码、token 管理、分享、备份、存储和 git-sync 均不公开。未来如需其中任一项，必须经过单独审核并修改 allowlist/测试；不要大面积开放 `/api/*`。
- 真实证书/ACME、CrowdSec hub 下载、移动端信任链和隐私/数据保留策略均未在此验证。
