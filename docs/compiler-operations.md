# 可选外部编译器集成

CallerWiki 的可选编译器适配器可以把明确批准的来源修订交给部署方单独提供的 `llm-wiki-compiler` 1.8.0 CLI，并将其审核输出转换为待审知识候选。默认调用方模型工作流不需要它。

本仓库**不**打包或安装上游编译器、package lockfile、依赖树、任何 SDK 或编译器容器镜像。适配器代码由本项目编写；上游 CLI 是运维人员必须独立获取并审查的外部依赖。上游包采用 MIT，但其依赖关系图包含采用独立或专有条款的组件。安装或再分发前必须完成许可证审查。参见 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)。

## 运行时位置

默认情况下，适配器查找：

```text
compiler-runtime/node_modules/llm-wiki-compiler/package.json
compiler-runtime/node_modules/llm-wiki-compiler/dist/cli.js
```

该包必须声明自身为 `llm-wiki-compiler` 且版本为 `1.8.0`。运维人员可以用 `CALLERWIKI_COMPILER_CLI_PATH` 显式提供 CLI 路径。可选 Compose overlay 会把用户提供的 compiler-runtime 目录只读挂载到 `/app/compiler-runtime`；它不会自行构建或下载运行时。

绝不要提交 `node_modules/`、本地生成的 lockfile 或上游运行时目录。如果该位置缺失，编译器会报告为不可用，生产编译返回稳定的配置错误。它绝不会在缺少配置时静默回退到确定性 mock 编译器或服务器端模型。

## 配置

适配器只从服务器进程环境读取自身的 `CALLERWIKI_COMPILER_*` 变量：

| 变量 | 必填 | 行为 |
|---|---|---|
| `CALLERWIKI_COMPILER_PROVIDER` | 是 | 只接受 `anthropic` |
| `CALLERWIKI_COMPILER_MODEL` | 是 | 运维人员选择的模型标识符 |
| `CALLERWIKI_COMPILER_BASE_URL` | 是 | provider 兼容端点；公网地址必须使用 HTTPS；不得包含内嵌凭据、query 或 fragment |
| `CALLERWIKI_COMPILER_API_KEY_FILE` | 是 | 仅属主可访问的普通 secret 文件；不支持内联 key 变量；POSIX 权限必须为 0600，且拒绝符号链接 |
| `CALLERWIKI_COMPILER_CLI_PATH` | 否 | 外部 1.8.0 CLI 的显式路径 |
| `CALLERWIKI_COMPILER_TIMEOUT_MS` | 否 | 每次运行的硬超时，默认 120000 毫秒 |
| `CALLERWIKI_COMPILER_MAX_SOURCES` | 否 | 每次运行最多允许的来源数，默认 16 |
| `CALLERWIKI_COMPILER_MAX_SOURCE_BYTES` | 否 | 每篇来源规范化后的最大字节数 |
| `CALLERWIKI_COMPILER_MAX_TOTAL_BYTES` | 否 | 全部批准来源的最大总字节数 |
| `CALLERWIKI_COMPILER_WORK_DIR` | 否 | 临时工作根目录；每次运行后清理 |

应使用专门为该端点签发的凭据，不要使用用户账户密码、FNS token 或从其他客户端复制的凭据。错误消息只包含稳定错误码和数值详情，不回显上游消息、提示词、路径或 key。

## 显式出站同意

配置只使功能可用，并不批准任何来源出站。

1. reviewer 打开编译面板。面板列出当前可读来源及其文档 ID、修订、路径/范围元数据与策略原因，不返回来源正文、提示词或凭据。
2. 只有本地策略判定合格的来源才能被选中。疑似包含凭据、疑似提示注入、没有可用访问范围或体积过大的来源会显示为排除项并给出稳定原因码。保存同意时和编译前都会再次检查。
3. reviewer 确认具体的 `docId@revision` 对。同意绑定到来源审核、provider、模型和端点指纹。
4. 编辑、删除或缩小来源访问范围会使该同意失效。模型或端点变化也会使其失效。此时编译会以同意过期或配置不匹配错误失败，不发出任何 provider 请求。
5. 撤销同意会阻止后续出站，但不会删除已经发布的知识。已发布知识需要单独撤回。

API 使用现有 reviewer 会话以及 CSRF/Origin 规则：

- `GET /api/compiler/status`
- `POST /api/compiler/consent`，请求体为 `{ "sources": [{ "docId", "revision" }] }`
- `POST /api/compiler/consent/revoke`
- `POST /api/compiler/dry-run`
- `POST /api/compile`
- `POST /api/compiler/cancel`

本地维护 CLI 提供对应命令（`compiler-status`、`compiler-consent`、`compiler-dry-run`、`compiler-compile`、`compiler-cancel` 和 `compiler-revoke-consent`）。本地 `--principal` 只是合成 demo 身份，不是生产认证。真实生产入口是经过认证的 reviewer 会话/API。

## 运行暂存与候选处理

每次运行都会创建隔离的临时目录。只有已批准、规范化后的 Markdown 副本和固定的编译器防护指令会进入项目输入；附件不会发送。子进程：

- 接收显式参数数组和最小环境；
- 不继承无关的用户凭据、供应商 key 或 profile；
- 有硬超时并可取消；
- 在成功、失败、取消或超时后清理临时项目。

适配器只读取上游候选 JSON。上游工具生成的 live wiki 页面会被拒绝，不会导入。候选引用必须解析到已批准来源修订、当前行范围和匹配的引用哈希；来自 YAML frontmatter、未知来源或越界行的证据会导致隔离。多来源候选采用来源范围的严格交集，并要求 `appliesTo` 完全相同。

确定性 mock 编译器保持独立。成功的外部运行会生成带上游引擎标记、模型/来源元数据、检查结果和可能隔离原因的待审候选。每个候选都必须经过正常审核路径由 reviewer 批准；编译绝不会直接写入已发布知识项。如果已批准的来源修订编译完成后，原先支持的概念消失，适配器可以提议撤回候选，同样需要审核。

## 状态、取消与恢复

运行记录会在 `running`、`succeeded`、`failed`、`cancelled` 和 `dry-run` 状态之间变化，并带有稳定错误码。试运行只验证计划，不请求 provider。取消会终止子进程且不导入部分输出。同一进程内第二个活动编译会被拒绝；每个数据目录只使用一个写入方。来源或同意不匹配必须通过重新读取、重新同意解决，不能重试过期任务。

## 限制

- 只支持配置的 `anthropic` 兼容端点。回环合成测试不能证明真实模型质量、成本、限速或供应商兼容性。
- 编译器集成本身不实现嵌入、语义搜索、任意工具调用或实时 wiki 导入；仓库可选的混合检索是独立能力，见[混合检索指南](hybrid-retrieval.md)。
- 提示注入与凭据检查是保守启发式方法，不是完整分类器。人工审核仍是发布门禁。
- 本次候选发布中，可选 Compose overlay 只经过静态测试；带用户提供运行时的真实 Docker/Linux 构建仍需独立验证。
