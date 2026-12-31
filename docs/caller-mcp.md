# MCP 客户端配置与验证

任何支持 Streamable HTTP MCP 且使用 JSON 响应的客户端都可以连接 `https://<private-host>/mcp`。客户端自行提供模型；该工作流不需要 CallerWiki 配置服务器端模型 key。不要把服务器供应商凭据复制到 CallerWiki，也不要把客户端 token 复制到服务器。

本指南假设私有部署以及 Host/Origin allowlist 已经配置完成。协议与工具细节见[调用方运维指南](caller-operations.md)，JSON 模板见[工作流指南](caller-workflow.md)。

## 四种最小权限角色

| 角色 | Token capabilities | 数据范围 | 主要工具 |
|---|---|---|---|
| Reader | `knowledge:read` | 仅所需访问范围 | `search_knowledge`、`get_item`、`get_related`、`get_context_pack`、只读资源 |
| Author | `sources:read`、`sources:write` | 要修改的来源 | `list_sources`、`get_source`、`create_source`、`update_source` |
| Proposer | `proposals:write` | 提案范围 | `submit_knowledge_candidate`、查询自己的候选 |
| Reviewer | `proposals:review` | 审核范围 | 候选项列表/读取、`review_knowledge_candidate` |

从只有 reader token 开始。只有专门用于编辑合成或已批准来源的客户端配置才加载 author token。把作者、提案、审核和读取 token 放在不同条目或配置中。服务端也会校验 capability 和数据范围，但减少客户端暴露可以降低误写风险。

## 不使用模型验证服务

从客户端 secret 存储中取得临时 reader token。下列命令不会写入数据：

```sh
export CALLERWIKI_BASE="https://<private-host>"
curl -fsS "$CALLERWIKI_BASE/api/health/ready"
curl -fsS "$CALLERWIKI_BASE/api/health"
curl -fsS "$CALLERWIKI_BASE/mcp" \
  -H "Authorization: Bearer ${CALLERWIKI_READ_TOKEN}" \
  -H "Content-Type: application/json" -H "Accept: application/json" \
  -H "MCP-Protocol-Version: 2026-07-28" \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

只读 token 应只列出四个读取工具和只读资源。即使可选服务器编译器不可用，健康响应也应显示调用方工作流可用。缺少 bearer token 返回 401；不允许的 Origin 返回 403；不允许的 Host 返回 421。Cookie 会话、查询字符串 token 和 demo 身份头都无法认证此端点。

## 通用客户端配置

具体字段名和 token 注入语法因产品而异。下面只是通用 Streamable HTTP MCP 结构，不代表所有客户端都接受：

```json
{
  "mcpServers": {
    "callerwiki-read": {
      "type": "http",
      "url": "https://<private-host>/mcp",
      "headers": {
        "Authorization": "Bearer ${CALLERWIKI_READ_TOKEN}"
      }
    },
    "callerwiki-propose": {
      "type": "http",
      "url": "https://<private-host>/mcp",
      "headers": {
        "Authorization": "Bearer ${CALLERWIKI_PROPOSAL_TOKEN}"
      }
    }
  }
}
```

只加载当前配置需要的条目。为作者或 reviewer 创建单独配置或条目，不要把全部 token 放在同一客户端中。客户端必须从自身环境或 secret 存储展开 `${...}` 变量；仓库不提供字面 token。

## 验证顺序

每项检查都只使用合成数据：

1. **只读握手。** 加载 reader 条目，调用 `tools/list`，再用合成查询调用 `search_knowledge`。确认结果包含稳定 ID、新鲜度和证据定位符，并确认列表中没有任何作者或审核工具。搜索响应中的 `searchMode` 和 `searchStatus` 会说明当前是 BM25 还是已授权的 hybrid；默认关闭嵌入出站时为 BM25。
2. **作者写入。** 在仅有 author token 的专用客户端配置中调用 `list_sources` 和 `get_source`。使用当前 `baseRevision` 和新幂等键更新一篇专用合成笔记。再用旧基础修订和新幂等键重试，确认服务器返回冲突而不是覆盖。普通 reader 配置中不应存在 author token。
3. **提案。** 使用只有提案权限的 token，以精确当前定位符提交候选。确认其状态为 `pending`，且只读搜索尚未显示。验证候选引用当前来源和访问范围。
4. **独立审核。** 使用独立 reviewer token 列出并检查待审候选，然后批准或拒绝。验证审核时重新检查来源修订与证据。提交一个故意过期的候选，确认批准被拒绝。
5. **撤回。** 对一条合成已发布知识项提议撤回，用 reviewer token 批准，然后确认只读搜索不再返回声明，`get_item` 返回墓碑。历史版本不得作为当前内容返回。
6. **失败边界。** 确认缺少 bearer、已撤销 token、错误访问范围、不支持的方法和不可用 capability 都会失败关闭。不要放宽 Host/Origin 限制，或给 reader token 授予写权限来让客户端看似工作。

## 常见故障

- **没有出现工具：** 直接调用 `tools/list`，检查客户端加载的 server 条目、URL、transport、协议版本和 token 环境。
- **401：** bearer token 缺失、已撤销、账户被停用或 token 错误。签发新的最小 token；不要复用 Cookie 或 demo 主体。
- **403/421：** 修正私有反向代理的 Host/Origin 和显式 allowlist。
- **工具缺失或被禁止：** 使用具有所需 capability 的 token。读取 token 必须保持只读。
- **冲突或过期引用：** 重新读取当前来源，合并修改，并使用新的修订和幂等键。隔离错误需要人工清理来源或提案；错误文本不会泄露敏感值。

协议由回环测试验证，不代表每个第三方客户端都已测试。请在自己的私有环境中验证实际客户端版本、传输行为、代理和模型工作流。可选编译器缺失不会阻塞该配置。
