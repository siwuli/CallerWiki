# 调用方 MCP 运维与安全

调用方模型工作流允许兼容的 MCP 客户端使用**自己的模型**读取受范围限制的来源、起草或条件编辑来源、提交知识候选并审核候选。CallerWiki 服务端提供确定性存储、授权、修订校验、证据校验、审核生命周期和审计状态。该工作流不调用服务器端 LLM，也不需要服务器模型 API key。

可选外部编译器独立于这条路径。即使未配置编译器，调用方工作流仍然可用。

## 传输与协议

- 端点：与 `/api` 使用同一服务器、Host/Origin 边界的 `POST /mcp`。
- 传输：Streamable HTTP JSON 响应（`application/json`）。不存在服务器发送的 SSE 流、服务器发起请求，也不支持 `GET`/`DELETE` 传输。
- 会话模型：每个请求无状态。每个请求都会重新认证 bearer token，并检查撤销、capability 和数据范围。
- 支持的协议版本：`2025-03-26`、`2025-06-18`、`2025-11-25` 和 `2026-07-28`。
- 支持的方法包括 `initialize`、`notifications/*`、`ping`、`tools/list`、`tools/call`、`resources/list`、`resources/read` 与 `resources/templates/list`。
- 请求体上限 1 MiB；响应上限 4 MiB；返回的来源副本最多 512 KiB。`list_sources` 最多返回 20 条匹配，候选列表最多 50 条。
- 拒绝 JSON-RPC 批量数组。不支持 MCP sampling、elicitation，以及任意 URL 或文件系统工具。

认证只接受 `Authorization: Bearer <callerwiki_pat_...>`。HTTP MCP 端点不接受 Cookie 会话、URL query token 或 demo 身份头。已撤销 token 在下一个请求失败。

服务器不设置通配 CORS 策略。发送 `Origin` 的客户端必须命中已配置 allowlist；`Host` 也必须通过现有 allowlist。远程部署应使用回环绑定的后端，并置于私有 TLS 反向代理或 VPN 之后，绝不使用公网通配绑定。

## Capabilities 与工具

| Capability | 工具 | 边界 |
|---|---|---|
| `knowledge:read` | `search_knowledge`、`get_item`、`get_related`、`get_context_pack`、只读资源 | 只读已发布知识；不能读取来源、候选或审核状态 |
| `sources:read` | `list_sources`、`get_source` | 当前、可访问且通过策略检查的来源元数据与行 |
| `sources:write` | `create_source`、`update_source` | 经已配置 FNS 权威来源的条件写入；没有删除、改名、批量或清空工具 |
| `proposals:write` | `submit_knowledge_candidate`、`get_knowledge_candidate`（仅提交者自己的候选） | 只创建待审候选，不能发布 |
| `proposals:review` | `list_knowledge_candidates`、`get_knowledge_candidate`、`review_knowledge_candidate` | 在 token 自身数据范围内审核；批准时仍会重新校验所有条件 |

`proposals:review` 是独立 capability，只授予准备用于审核的 token。`owner:manage` 不能分配给 API token。现有 `docs:write`、`review:write` 等人类 capability 不会增加调用方工具。每个工具列表都会按 capability 过滤；缺少所需 capability 的直接调用不会执行工具。

数据范围来自 token，而不是请求参数。`team:alpha` token 不能读写 `team:beta`；对于范围外资源，服务端可以用未找到结果隐藏其存在。

## 读取与写入来源

`list_sources` 需要非空查询或显式文档 ID，拒绝导出整个 vault。它返回 ID、修订、标题、类型、适用范围、哈希、行数和字节数，不返回完整正文或内部路径。策略隔离的来源会计入数量，但不会列出。

`get_source` 返回当前可访问修订的规范化 Markdown、内容哈希以及带定位符的逐行记录。历史修订、附件字节和内部路径不会返回。过期修订是冲突，不能借此静默覆盖。

`update_source` 需要 `docId`、`baseRevision`、完整新 Markdown 和 `idempotencyKey`。可选 `baseContentHash` 提供额外乐观校验。适配器保留稳定文档身份，并通过已配置 FNS 条件写入路径提交，随后读取新的完整一致快照。它没有删除、改名、批量或清空工具。

`create_source` 需要相对 `.md` 路径、标题、类型、与 token 兼容的 access 列表、`appliesTo`、不带 frontmatter 的正文、`confirmOwn: true` 和 `idempotencyKey`。它拒绝覆盖已有路径，并由服务器分配稳定文档 ID。疑似凭据或提示注入的来源内容会被拒绝或隔离，且不回显值。

## 提案与审核

`submit_knowledge_candidate` 需要 `proposals:write` 并创建待审候选。它支持 `upsert` 和 `withdraw`，以及 `fact`、`manual`、`relation` 类型。关系需要经过校验的 `fromKey` 与 `toKey`。upsert 需要一条或多条引用，每条为以下任一种：

- `get_source` 返回的定位符，例如
  `callerwiki://source/<docId>@<revision>#L<start>-L<end>`，或
- 显式文档 ID、当前修订、行范围和引用哈希。

对每条引用，服务器都会检查访问权限、策略安全、当前修订、行范围、非空文本、范围不落在 YAML frontmatter、引用哈希。候选 `access` 取所有被引来源范围的严格交集，不由调用方提供。所有被引来源必须具有完全相同的 `appliesTo` 映射。空交集、不匹配、未知来源或过期证据都会被拒绝。

`modelName` 只是不可信的声明标签，不授予任何权限，也不作为已验证的模型身份。服务器记录提交 token 的主体和确定性证据哈希。

`get_knowledge_candidate` 允许 reviewer 读取其范围内的候选，或允许 proposer 读取自己提交的候选。`list_knowledge_candidates` 需要 `proposals:review`。`review_knowledge_candidate` 接受 `approve` 或 `reject`；批准时会重新检查基础来源修订、证据、知识项版本、访问范围和隔离状态。过期来源会产生过期候选错误，不会发布。拒绝只改变候选状态。

人工 reviewer 仍可使用已认证的维护界面/HTTP 审核路径。调用方 token 不会取代人类责任：批准前请检查证据和原始行。

## 幂等、版本与审计

来源创建/更新需要幂等键。提案提交和审核也接受幂等键。作用域是提交主体、工具和 key。使用相同 key 重放成功请求会返回已记录结果并带 `replayed: true`，不会重复副作用。使用同一个 key 但不同参数会返回幂等冲突。修正失败请求后应使用新的 key。

幂等信息记录保存请求哈希和安全元数据，不保存原始 token 或完整请求内容。审计记录覆盖来源创建/更新、候选提交/审核和幂等完成，不保存凭据或请求头。

已发布知识项版本与墓碑遵循核心审核规则。撤回提案必须被批准；批准后的撤回清空当前声明/证据并留下墓碑。搜索、上下文和关系查询绝不回退到旧版本，但审计历史仍保留。

## 错误与排查

- `401`：bearer token 缺失、无效、已撤销或账户已停用。
- 带 `Origin` 请求头时返回 `403` 表示来源不在 allowlist；`421` 表示 Host 不在 allowlist。请修正私有代理和配置，不要放松安全校验。
- 未知或未授权工具返回 JSON-RPC `-32602` 和稳定授权错误，并且绝不会执行。
- `REVISION_CONFLICT` 或内容哈希不匹配：重新读取、合并，并使用新的基础修订和幂等键。
- `CITATION_REVISION_STALE`、`CITATION_QUOTE_HASH_MISMATCH` 或 `CITATION_APPLIES_TO_MISMATCH`：重新读取当前来源并重建证据。不要通过改写声明来绕过校验。
- `SOURCE_QUARANTINED` 或 `CANDIDATE_QUARANTINED`：需要人工检查并修正来源或提案。错误中不会返回值。
- `ACCESS_INTERSECTION_EMPTY`、`ITEM_KEY_COLLISION` 或 `ITEM_WITHDRAWN`：重新设计提案，不要扩大访问范围或复活墓碑。

## 限制

- 仅支持单实例文件存储和锁；没有分布式锁或多租户数据库。
- 来源读取使用当前同步快照。不具备相应人工/reviewer 权限的调用方不能强制刷新 FNS。
- 不暴露来源删除/改名/批量操作、附件上传或附件原始内容读取。
- 协议使用回环 HTTP 和合成客户端测试。真实第三方客户端版本、私有 TLS 代理、FNS 权威部署和外部模型质量需要单独验证。
- 密钥/提示注入检测是保守启发式方法。证据、访问范围、修订和审核校验仍然是强制要求。

JSON 示例见[调用方工作流](caller-workflow.md)，独立服务器端编译器见[外部编译器指南](compiler-operations.md)。
