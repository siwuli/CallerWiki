# 可复现验证与限制

本指南记录任何人都可以从干净检出开始复现的检查。它不声称访问过真实部署、真实 FNS 账户、外部模型供应商或第三方客户端。所有内置 fixture 和测试身份均为合成内容。

## 核心套件

要求 Node.js 24 或更高版本以及 Git。核心套件不需要运行 `npm install`。

```sh
npm test
```

测试套件只启动回环服务，覆盖：

- 合成 fixture 导入、确定性编译、证据校验、访问范围与 `appliesTo` 过滤、stale/撤回行为以及密钥脱敏/隔离；
- owner 引导、会话 Cookie、CSRF/Origin/Host 校验、哈希化 bearer token、撤销、角色限制和响应式 Web 资产；
- FNS 分页（包括 null/空页）、双读一致性、修订冲突、条件写源和快照恢复；
- 原生 FNS 文件夹 API、范围合并、空目录元数据、条件移动与恢复日志、附件前缀和隐藏范围预检，以及移动后的 Wiki/Markdown 路径链接修复与歧义报告；
- 调用方 MCP 初始化、无状态认证、按 capability 过滤的工具、作者写入、提案证据校验、过期候选拒绝、幂等和审核；
- 备份 manifest 生成、安全恢复、路径穿越/符号链接拒绝和离线恢复行为；
- 无秘密凭据清单校验以及合成部署/配置模板；
- BM25 词法检索、中文二元组、技术标识符、可选嵌入适配器、加密向量缓存、RRF 混合检索、缓存失效、明确回退、CLI/HTTP/MCP 检索参数和默认关闭策略；
- 只读图谱 API 的 ACL、新鲜度、隐藏内容、真实链接、证据/关系边、分页与硬上限、CSP 与 token 隔离，固定版本依赖/资产哈希，以及图谱懒加载和 Canvas/列表降级契约；
- 界面文案静态检查、直接导航规则、关键安全提示、响应式布局约束，以及仅在回环合成环境运行的浏览器 QA 脚本。

部署测试只检查文件和生成的配置，不运行 Docker，也不连接 FNS。

## 可选编译器检查

真实编译器运行时不随仓库分发。只有在运维人员按文档路径独立提供 `llm-wiki-compiler@1.8.0`，或显式设置 CLI 路径后，源码适配器及其测试才能执行。

```sh
CALLERWIKI_COMPILER_CLI_PATH=/path/to/compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js \
  npm test
```

缺少该外部 CLI 时，真实运行时编译器测试会报告为跳过；其余测试仍会运行。这些测试使用回环合成模型 provider fixture，绝不会向真实模型发送任何内容，因此只能证明协议与生命周期行为，不能证明模型质量、成本或供应商兼容性。

可选 Compose overlay 只经过静态检查。Docker、Linux 所有权、FNS 镜像行为、私有 TLS 和真实客户端握手仍需在部署侧验证。

## 文件夹与图谱检查

```sh
npm run graph:check
npm run public-edge:check
```

`graph:check` 校验固定依赖版本、registry 来源、manifest 与已提交的
`assets/graph.js`、`assets/graph-worker.js`、`assets/graph.css` 哈希一致，不需要
执行打包器。`public-edge:check` 检查公网 compose 的仅回环端口、显式 CallerWiki
路径 allowlist（包括图谱资产、`/api/graph` 与文件夹路由），以及 FNS 3.7.2 的
显式路由和拒绝前缀（包括不存在的 `/api/folder/rename`）。

如要从源码重建图谱资产，需要本机 Node.js 与 npm；安装只使用官方 registry 并
禁止安装脚本，构建完成后 `graph/` 的 `node_modules` 与缓存不属于提交内容：

```sh
cd graph
npm ci --ignore-scripts
npm run build
npm run check
```

回环合成浏览器检查使用公开候选内置的 synthetic preview 和 Playwright：

```sh
# 终端一：只启动回环合成 preview
npm run preview

# 终端二：对同一回环 preview 执行浏览器检查
python scripts/folder-graph-qa.py --base-url http://127.0.0.1:18788 \
  --out-dir runtime/folder-graph-qa
```

脚本默认使用本机 `chrome` 通道，可通过 `--browser-channel` 选择已安装的
Chromium 通道，只接受回环地址。截图和 JSON 报告写入被 Git 忽略的 `runtime/`，
不进入仓库。它覆盖 1280/390/320 视口、WebGL Sigma、Canvas 降级、Worker 静态
降级、同名中文路径、目录与文档移动、刷新后的稳定 ID、移动后的链接/图谱以及
零外部请求。不得把该结果等同于真实 FNS、物理设备或生产网络验收。

当前公开候选的实测记录：

- `npm test`：192 项，181 通过、0 失败、11 跳过；跳过项均为需要外部可选编译器 CLI 的测试。
- `npm run graph:check`：通过，固定依赖、manifest 与提交资产哈希一致。
- `npm run public-edge:check`：96 项通过。
- `scripts/folder-graph-qa.py`：60/60 通过，零外部请求；报告和截图位于被忽略的本地 `runtime/`。

这些结果只对应本仓库中的公共合成数据和回环环境；当前仓库没有把它们扩展描述
为真实 FNS、真实设备、生产网络或性能认证。完整范围与限制见[合成集成报告](folder-graph-integration.md)。

## 手动只读验证

通过合成数据仓启动私有实例后：

```sh
curl -fsS http://127.0.0.1:8787/api/health/live
curl -fsS http://127.0.0.1:8787/api/health/ready
```

然后使用最小权限 reader token，按[调用方 MCP 指南](caller-mcp.md)在 `/mcp` 上调用 `tools/list`，并查询一条合成知识项。确认 reader 看不到其他访问范围中的合成知识项，也看不到待审候选。绝不要把 token 值粘贴到命令行历史、仓库文件、issue、截图或报告中。

备份验证只使用合成数据，并遵循[备份指南](backup.md)。可选 FNS overlay 请遵循 [FNS overlay 指南](fns-overlay.md)，在私有测试主机上执行。

## 限制

- 本仓库自动化检查不覆盖真实 FNS 部署、账户、vault、service token、数据库或附件恢复。
- 离线测试不证明真实 Docker 构建、Compose 运行时、Linux 安装包、容器 digest、私有 DNS、防火墙、TLS 代理或 secret manager 集成。
- 不使用真实模型端点、配额、供应商账单或账户凭据。可选编译器的外部依赖许可证需要在分发前由维护者审查。
- 第三方 MCP 客户端可能在协议版本、请求头、工具加载或 Streamable HTTP 支持上存在差异。请验证实际使用的客户端版本。
- 来源/附件并发限制以及 FNS 配套客户端的离线/合并行为仍属于上游问题。避免对同一来源或附件并发写入。
- 文件夹浏览器只使用合成 FNS fixture 验证，未执行真实 FNS 3.7.2、文件夹移动故障注入、真实 Docker/Compose 或灾难恢复演练；不移动附件，引用式 Markdown 定义也不自动修复。
- 图谱只验证了回环合成数据的 ACL、分页、降级和浏览器功能；未在真实语料、物理设备或生产硬件上建立性能基准，也不承诺全量渲染或新增绕过 ACL/新鲜度的缓存。
- 恢复较早备份可能恢复旧审核状态。请与当前 FNS 权威来源对账并保留墓碑，绝不静默重新发布已撤回内容。

这些测试支持可复现源码发布，不构成安全认证、法律审查或生产就绪声明。
