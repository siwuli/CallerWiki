# CallerWiki

CallerWiki 是一个以证据为先的自托管 Wiki 项目名称。它把人读 Markdown 与派生知识分开保存：来源具有稳定 ID 和不可变修订，而生成或提议的知识在获得可核验引用并由人工显式审核之前始终处于待审状态。

默认的调用方模型工作流不需要服务器端模型 API key。兼容的 MCP 客户端自行提供模型，并使用最小权限的 bearer token 连接 `/mcp`。

CallerWiki 是由 siwuli 维护的开源、自托管知识库。仓库包含的演示数据全部为合成内容，不包含任何个人部署数据。

## 当前能力

- 稳定的 Markdown 文档 ID、不可变修订与冲突检测。
- 分层知识：人读来源、待审候选、版本化已发布知识项和撤回墓碑。
- 访问范围校验与证据绑定审核；用于离线演示的确定性 mock 编译器。
- 只读 stdio MCP 工具与合成 fixture 数据仓。
- owner 引导、scrypt 密码存储、哈希化 bearer token、CSRF/Origin/Host 校验以及响应式 Web 界面。
- 可选 FNS 3.7.2 适配器，用于条件写源与完整一致快照。
- 将 FNS 空页按空页处理；重复分页读取与逐笔记 revision 校验可发现漂移。
- 可选的审核门禁编译器适配器，包含逐修订出站同意以及对不安全或非法候选的隔离。上游编译器不随仓库分发。
- 通过 `POST /mcp` 提供无状态 Streamable HTTP JSON 调用方模型 MCP，并将作者、提案与审核能力分开授权。该工作流不需要服务器端模型或 API key。
- 加固的 caller-only 容器镜像：非 root UID 10001、只读根文件系统、移除 capabilities、仅发布到回环地址，并以仅属主可访问的方式挂载 secret。
- `/api/health/live` 与 `/api/health/ready` 端点；编译器不可用时显式报告，但不会阻塞调用方 MCP。
- 带 SHA-256 清单与安全恢复校验的离线备份、验证和恢复命令。
- 可选的 FNS Compose overlay 与配置渲染器，用于部署方自行管理的独立 FNS 3.7.2 服务。
- 默认使用 `callerwiki-data` 命名卷；可选 vault bind 与独立高级 data-root overlay，路径预检不会创建宿主目录，FNS 路径保持独立。
- 无秘密的凭据清单 schema 与离线校验器，不读取 SSH 设置或 secret 值。
- 默认使用本地 BM25、可选出站 OpenAI 兼容向量的混合检索：中文二元组、技术标识符与数字、字段级 TF/DF/IDF、独立 exact 评分、RRF 融合、AES-256-GCM 加密缓存以及明确的模式与回退状态。远程出站默认全部关闭。
- 原生 FNS 文件夹浏览器、空目录元数据、条件 revision 移动与恢复日志；移动前检查范围和附件，保留稳定文档 ID，并仅修复可唯一判定的路径链接。
- ACL 感知的只读图谱：文档图和 AI 知识图分别要求 `docs:read` 与 `knowledge:read`，默认/硬上限和分页有界，证据边显式，不调用模型。
- 自托管固定版本 Sigma.js、Graphology 与 ForceAtlas2 浏览器资产，使用同源外部 Worker，支持 WebGL、Canvas 和列表降级，并按路由懒加载；不加载 CDN、远程脚本或遥测。
- 更紧凑的响应式界面文案，文档、AI 知识、图谱的一级入口，以及移动端底部“文档、搜索、AI知识、图谱”导航。

## 快速开始

要求 Node.js 24 或更高版本以及 Git。核心运行时没有第三方 npm 依赖。

```sh
npm run seed
npm run compile
npm run start
```

演示命令只使用 `fixtures/demo-vault` 中的合成数据仓，运行状态写入被 Git 忽略的 `runtime/`。启动演示服务后打开 `http://127.0.0.1:8787`。

```sh
npm test
```

默认测试命令完全在本地运行，不使用真实账户、真实凭据、外部模型调用或私有服务。
完整复现检查清单及其证明范围见[验证指南](docs/verification.md)。

当前公开候选的离线回归实测为 192 项：181 通过、0 失败、11 跳过（缺少可选外部编译器 CLI）；图谱资产检查与公共 edge 策略检查通过，回环合成文件夹/图谱浏览器 QA 为 60/60。具体命令、数据范围和限制见[验证指南](docs/verification.md)与[合成集成报告](docs/folder-graph-integration.md)。

## 安全模型

- 核心测试套件只使用回环服务、合成身份和合成数据。
- 不提交真实用户数据、本机 secret、日志、截图或环境文件。
- 已发布知识始终绑定证据和版本；过期候选不能绕过审核。
- 撤回会生成墓碑，不能从历史版本重新复活旧内容。
- 生产模式在缺少已初始化 owner 或有效私有 FNS 配置时失败关闭。
- Secret 来自运行期环境或仅属主可访问的文件；仓库示例不包含可用凭据。
- MCP 作者、提案、审核与只读访问使用分别授权的最小权限 bearer token。
- 容器示例只将端口发布到宿主机回环地址；远程访问需要部署方显式配置的私有 TLS 反向代理或 VPN。

演示主体与 `--mode demo` 仅用于回环开发，不能作为生产认证。在可信主机之外暴露实例前，请阅读[架构指南](docs/architecture.md)和[安全策略](SECURITY.md)。

## 混合检索：BM25 与可选向量

- 默认启动和默认容器部署保持纯本地 BM25，不调用任何嵌入服务。`search`、HTTP 与 MCP 响应始终包含 `searchMode` 与 `searchStatus`；向量未配置、出站未授权、索引为空或上游失败时明确标记回退原因。
- BM25 实际使用语料 TF、DF/IDF 和文档长度归一化；中文按重叠二元组索引，Latin 技术标识符与数字保持完整 token；完整 key、短语和技术标识符另计 exact 层级，同分时按 `itemId` 确定性排序。
- 可选 dense 检索使用部署方选择的 OpenAI 兼容 `POST /embeddings` 端点，配置项为 `CALLERWIKI_EMBEDDING_BASE_URL`、`CALLERWIKI_EMBEDDING_MODEL`、`CALLERWIKI_EMBEDDING_DIMENSIONS` 与仅属主可访问的 `CALLERWIKI_EMBEDDING_API_KEY_FILE`。总出站、已发布知识出站和查询出站三个许可分别默认关闭。
- 仅发送经过授权、`appliesTo`、发布状态与新鲜度过滤后的已发布 AI 知识字段；不发送原始 Markdown、证据摘录、附件或待审/撤回内容。疑似密钥样式的查询或知识在出站前阻断。
- 向量缓存使用 AES-256-GCM 与仅属主可访问的密钥，按知识项、版本、内容哈希以及 provider/model/dimensions/配置指纹区分；更新、撤回、stale、超长或模型变更不会复用旧向量。
- 词法与向量结果使用 RRF 融合；仅向量命中的释义候选须达到阈值后进入结果。完整架构、配置、API/CLI、可选 Compose overlay 和回滚步骤见[混合检索指南](docs/hybrid-retrieval.md)。

## 可选持久化存储（默认 named volume）

- 默认 `compose.yaml` 仍只使用 `callerwiki-data` 命名卷挂载 `/data`；`/data/vault` 保存 Markdown/附件镜像，状态、索引、向量缓存、附件 blob 和锁保存在 `/data/.callerwiki-state`、`/data/.callerwiki-locks` 等内部路径。
- 只把 Markdown/附件镜像迁到物理目录：设置已存在且可绝对定位的 `CALLERWIKI_VAULT_DIR`，再追加 `-f compose.vault.yaml`。命名卷继续承载内部状态和高频 I/O。
- 高级选项：设置已存在且可绝对定位的 `CALLERWIKI_DATA_DIR`，追加 `-f compose.data-dir.yaml`，整个 `/data` 改用宿主目录。两个 overlay 可同时使用；`CALLERWIKI_DATA_DIR` 不得等于或位于 `CALLERWIKI_VAULT_DIR` 内。
- 两条 bind 都要求变量必填、绝对路径、已预创建目录和 `create_host_path: false`；启动前运行 `npm run storage:check -- --env-file deploy/.env`，该预检不会创建或修改路径。`FNS_CONFIG_DIR`/`FNS_DATA_DIR` 保持独立，不要求与 CallerWiki 同盘。
- 备份必须覆盖同一停写时点的活跃内部状态与物理 vault；迁移、回滚、权限（UID/GID 10001）、NAS 只读浏览和“不要直接编辑镜像”的完整步骤见[存储配置指南](docs/storage-config.md)。

## 文件夹与只读图谱

- FNS 仍拥有 Markdown 与原生文件夹。文件夹浏览器只通过受保护的 `/api/folders` 路由操作，要求 `docs:read`/`docs:write` 及既有会话 CSRF/Origin；空目录元数据和移动恢复日志保存在 `.callerwiki-state`，不写占位 Markdown。
- 非空目录移动只在同一精确范围和同一所有者内执行。存在附件前缀、未管理子目录、隐藏或混合范围、目标碰撞时在远程修改前拒绝；移动使用带 revision 的条件操作和可恢复日志，保留稳定 `docId`。
- 页面渲染、移动后的链接修复和图谱共用 `src/wiki-links.ts`。同名中文路径、NFC、路径限定 Wiki、相对 Markdown、编码空格、歧义与代码块屏蔽由合成测试覆盖；不可唯一判定的链接只报告冲突，不猜测目标。
- `GET /api/graph` 是只读接口。文档图只包含调用方可见的当前快照和真实链接；知识图只包含可见、已发布且证据新鲜的知识项及显式关系/证据。隐藏文档名称、路径、数量、候选或撤回内容不进入节点、边或计数。
- 图谱资产由 `graph/` 中的固定版本源码构建并提交；运行时不执行 npm 或访问 registry。`npm run graph:check` 校验依赖、manifest 与资产哈希，`npm run graph:build` 可复现重建。浏览器按 `#/graph` 懒加载，无 WebGL 时使用 Canvas/列表降级。
- 完整边界、API、恢复日志、链接语义和限制见[文件夹浏览器与安全链接](docs/folder-explorer.md)、[交互图谱](docs/graph.md)和[合成集成报告](docs/folder-graph-integration.md)。

## 公网 HTTPS 入口、可选 MFA 与 FNS 路由

- 可选的公网入口 overlay（`deploy/compose.public-edge.yaml`）要求显式配置规范 HTTPS origin、可信代理 CIDR、安全 Cookie 以及 Host/Origin allowlist。缺失或不一致的值会失败关闭。回环或私有环境继续使用既有的 `callerwiki_session` 行为。
- 可选 TOTP 通过 `deploy/compose.mfa.yaml` 和受限的 `secrets/mfa_key` 文件启用。MFA 只有在确认注册后才生效；恢复码为单次使用，本地重置需要访问私有主机和账户密码。
- 已登录用户可以在账户设置中修改密码。修改要求当前密码；已启用 MFA 时还必须提供当前 TOTP 验证码或一个未使用的恢复码。成功后撤销全部浏览器会话和未完成的 MFA 挑战，保留既有的 scoped API/MCP token，并返回登录页。运维人员可在本机运行 `auth-password-rotate`；当前密码与 MFA 因素只来自受限环境变量或仅属主可访问的文件，新密码只能通过 `CALLERWIKI_NEW_PASSWORD` 或 `CALLERWIKI_NEW_PASSWORD_FILE` 提供，不能作为命令行参数传入。
- `deploy/public-edge/` 中提供通用 Caddy、FRP 与 CrowdSec 示例。机器可读的 FNS 3.7.2 公网路由 allowlist 为 `deploy/public-edge/fns-route-allowlist.json`。原生客户端使用官方 `/api/user/sync` WebSocket 端点以及私下签发的窄权限 token。FNS 公网登录、修改密码、注册、管理、token 管理、分享、备份、存储、git-sync 和原生 MCP 均不在默认 allowlist 中。
- 运行 `npm run public-edge:check` 可执行静态策略检查。仓库不声称已完成真实 Docker、Caddy、FRP、CrowdSec、FNS 或第三方客户端验证。
- 参见[公网 HTTPS 加固指南](docs/public-https-hardening.md)与[验收记录](docs/public-hardening-acceptance.md)。

## 可选外部编译器

仓库不打包、安装或再分发上游编译器、其依赖树或任何 SDK。源码适配器面向单独提供的 `llm-wiki-compiler` 1.8.0 CLI。安装前请审查上游包及其全部传递依赖的许可证条款。

真实运行时编译器测试只有在通过 `CALLERWIKI_COMPILER_CLI_PATH` 提供兼容 CLI，或将其安装于 `compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js` 时才会运行。否则这些测试显示为跳过；核心调用方工作流及其测试不依赖编译器。

环境变量约定、同意流程与限制见[编译器指南](docs/compiler-operations.md)。

## 容器模板

容器与 Compose 示例位于 `deploy/`。它们由当前仓库中的静态测试检查，但本工作区不声称已完成真实 Docker、TLS、FNS 或第三方客户端验证。请阅读[部署手册](docs/deployment.md)，并将每个地址、secret 路径和 allowlist 调整为适合部署方隔离环境的配置。

## 文档

- [架构与数据模型](docs/architecture.md)
- [FNS 集成与 token 处理](docs/fns-operations.md)
- [可选外部编译器集成](docs/compiler-operations.md)
- [调用方 MCP 运维与安全](docs/caller-operations.md)
- [调用方工作流与 JSON 模板](docs/caller-workflow.md)
- [混合检索：BM25 与可选向量](docs/hybrid-retrieval.md)
- [文件夹浏览器与安全链接](docs/folder-explorer.md)
- [交互图谱](docs/graph.md)
- [文件夹、链接与图谱合成集成](docs/folder-graph-integration.md)
- [可选持久化存储与迁移](docs/storage-config.md)
- [界面文案与密度规则](docs/ui-copy-style.md)
- [备份、验证与恢复](docs/backup.md)
- [可选 FNS Compose overlay](docs/fns-overlay.md)
- [无秘密凭据清单](docs/credential-inventory.md)
- [部署手册](docs/deployment.md)
- [公网 HTTPS 加固与可选 MFA](docs/public-https-hardening.md)
- [公网加固验收记录](docs/public-hardening-acceptance.md)
- [MCP 客户端配置与验证](docs/caller-mcp.md)
- [可复现验证与限制](docs/verification.md)
- [变更记录](CHANGELOG.md)
- [参与贡献](CONTRIBUTING.md)
- [安全策略](SECURITY.md)
- [第三方声明](THIRD_PARTY_NOTICES.md)

## 许可证

原始 CallerWiki 源码采用 [LICENSE](LICENSE) 中的 MIT License。第三方组件、服务和上游项目保留各自条款；在分发构建产物或启用可选集成前，请阅读 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
