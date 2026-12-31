# 调用方工作流与 JSON 模板

本指南展示使用兼容 MCP 客户端连接 `https://<private-host>/mcp` 的一种安全方式。客户端使用自己的模型；CallerWiki 不需要服务器模型 key。请为每个角色签发独立的最小权限 token，并把 token 值保存在客户端外部环境或 secret 存储中。

## 选择最小 token

| 用途 | Capability | 数据范围 | 说明 |
|---|---|---|---|
| 读取已发布知识 | `knowledge:read` | 仅所需团队范围 | 安全默认值 |
| 读取当前来源 | `sources:read` | 仅所需团队范围 | 作者写入前需要 |
| 起草或编辑来源 | `sources:write` | 被修改的来源 | 只添加到专用 author token |
| 提议知识 | `proposals:write` | 仅所需团队范围 | 只创建待审候选，不能直接发布 |
| 审核提案 | `proposals:review` | reviewer 自身范围 | 独立 token，默认不与作者能力合并 |

不要创建一个拥有全部 capability 的 token。reader 不需要来源或审核权限；proposer 不需要审核 token。author token 只能通过已配置 FNS 权威来源写源，并且仍必须通过访问范围与策略校验。

## 读取来源

1. 使用窄查询或显式文档 ID 调用 `list_sources`：

   ```json
   {"query":"synthetic backup"}
   ```

   或：

   ```json
   {"docIds":["<docId>"]}
   ```

2. 读取当前来源，并记录稳定 ID、修订和内容哈希：

   ```json
   {"docId":"<docId>","revision":1}
   ```

   引用文本时使用结果中的 `lines[].locator`。定位符格式为
   `callerwiki://source/<docId>@<revision>#L<start>-L<end>`。

3. 任何写入后都重新读取。来源修订不是可以重复使用的缓存键。

## 条件更新或创建来源

需要 `sources:write` 以及有效 FNS 配置。正文是完整 Markdown，并且必须在 frontmatter 中保留原始稳定 ID。

```json
{
  "docId": "<docId>",
  "baseRevision": 2,
  "baseContentHash": "<optional full 64-character content hash>",
  "content": "<complete updated Markdown, including the stable id>",
  "idempotencyKey": "author-change-001"
}
```

成功结果包含新修订。用相同 key 原样重放成功请求会返回 `replayed: true`，不会再次写入 FNS。用相同 key 提交不同内容会返回 `IDEMPOTENCY_CONFLICT`。

创建来源时，发送不带 frontmatter 的正文 Markdown：

```json
{
  "path": "notes/aurora/my-new-note.md",
  "title": "My synthetic note",
  "type": "note",
  "access": ["team:alpha"],
  "appliesTo": {"product":"aurora","region":"north"},
  "content": "# My synthetic note\n\nSynthetic text only.\n",
  "confirmOwn": true,
  "idempotencyKey": "author-create-001"
}
```

`access` 必须来自 token 自身数据范围。服务器分配稳定文档 ID。调用方没有删除、改名或批量编辑来源的工具。

## 提交待审知识候选

只需要 `proposals:write`，不能直接发布。使用 `get_source` 返回的精确当前定位符：

```json
{
  "operation": "upsert",
  "kind": "fact",
  "itemKey": "caller.backup.target",
  "title": "Synthetic backup target",
  "statement": "The synthetic backup target is demo-777.",
  "appliesTo": {"product":"aurora","region":"north"},
  "citations": [
    {"locator":"callerwiki://source/<docId>@3#L24-L24"}
  ],
  "modelName": "client-declared-model-label",
  "idempotencyKey": "proposal-001"
}
```

也接受显式引用形式：

```json
{
  "docId": "<docId>",
  "revision": 3,
  "lineStart": 24,
  "lineEnd": 24,
  "quoteHash": "<lowercase SHA-256 of the trimmed line text in UTF-8>"
}
```

关系必须包含 `fromKey` 和 `toKey`；事实与手册不能包含它们。不要把 frontmatter 当作实质证据。服务器求所有被引来源范围的交集，并要求所有 `appliesTo` 映射都完全一致。调用方不能提供 `access` 来扩大提案范围。

如需提议撤回已发布知识，请使用相同的 `itemKey`、`kind`、`appliesTo` 和当前 `baseItemVersion`：

```json
{
  "operation": "withdraw",
  "kind": "fact",
  "itemKey": "caller.backup.target",
  "title": "Synthetic backup target",
  "statement": "The synthetic target was withdrawn.",
  "appliesTo": {"product":"aurora","region":"north"},
  "baseItemVersion": 1,
  "idempotencyKey": "withdraw-001"
}
```

该提案仍需 reviewer 批准。

## 独立审核

reviewer token 具有 `proposals:review` 和自身数据范围。先列出待审项、检查候选，再决定：

```json
{"status":"pending","limit":20}
```

```json
{"candidateId":"<candidateId>"}
```

```json
{
  "candidateId": "<candidateId>",
  "decision": "approve",
  "reason": "Checked the quoted line, current revision, and scope.",
  "idempotencyKey": "review-001"
}
```

批准时会重新检查当前来源修订、知识项版本、证据引用、访问范围和隔离状态。过期候选必须修改后重新提交。`reject` 只会把候选标记为已拒绝。不要仅因调用方声明的模型名称或声明听起来可信就批准。

批准后，使用独立 `knowledge:read` token 通过 `search_knowledge`、`get_item` 或 `get_context_pack` 验证。撤回后，`get_item` 返回墓碑，只读搜索不会返回旧声明。

## 通用客户端配置

不同客户端的字段名不同。下面只是通用 Streamable HTTP MCP 结构；请适配你的客户端 schema，并从客户端环境注入 token，而不是提交字面值。

```json
{
  "mcpServers": {
    "callerwiki-read": {
      "type": "http",
      "url": "https://<private-host>/mcp",
      "headers": {
        "Authorization": "Bearer ${CALLERWIKI_READ_TOKEN}"
      }
    }
  }
}
```

作者写入、提案和审核应使用不同客户端配置或 server 条目。不要把 author 或 reviewer token 放入通用只读配置。使用前请检查客户端实际支持的传输；本项目用回环客户端测试协议，并不代表测试了所有第三方产品。

## 常见故障

- **401**：token 缺失、无效、已撤销或账户被停用。请签发新的最小 token，不要放松认证。
- **403/421**：Origin/Host 不被允许。请修正私有代理或 allowlist。
- **工具缺失或被禁止**：token 缺少对应 capability。请为该角色使用不同 token。
- **冲突或过期引用**：重新读取当前来源、合并修改，并使用新修订和幂等键。
- **来源/候选被隔离**：需要人工清理来源或提案。错误有意不返回敏感值。
- **客户端未显示工具**：先调用 `tools/list`，再检查客户端加载的 server 条目、transport、URL 和 token 环境。

协议与安全细节见[调用方运维指南](caller-operations.md)。
