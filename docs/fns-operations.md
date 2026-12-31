# FNS 集成与 Token 处理

CallerWiki 可以把单独部署的 `haierkeys/fast-note-sync-service`（FNS）3.7.2 实例作为权威的人读可编辑来源。FNS 是可选项：默认 caller-only 工作流和内置合成 demo 都不需要它。配置 FNS 后，它仍是唯一可写来源；CallerWiki 保存同步镜像和审核状态。

本指南说明集成边界，不能替代上游 FNS 文档或生产安全审查。

## 配置

在 CallerWiki 服务器进程中设置以下变量，不要在浏览器代码中设置：

| 变量 | 必填 | 用途 |
|---|---|---|
| `CALLERWIKI_FNS_URL` | 是 | 私有 FNS URL，通常为回环、私有网络或内部服务名 |
| `CALLERWIKI_FNS_VAULT` | 是 | 本实例允许读取的唯一 vault |
| `CALLERWIKI_FNS_TOKEN` | 二选一 | 通过运行期环境直接提供的 service token |
| `CALLERWIKI_FNS_TOKEN_FILE` | 二选一 | 包含 service token 的仅属主可读普通文件 |
| `CALLERWIKI_FNS_TIMEOUT_MS` | 否 | 请求超时 |
| `CALLERWIKI_FNS_PAGE_SIZE` | 否 | 有界上游分页大小 |
| `CALLERWIKI_FNS_MAX_ATTACHMENT_BYTES` | 否 | 单个附件安全上限 |

`CALLERWIKI_FNS_TOKEN` 与 `CALLERWIKI_FNS_TOKEN_FILE` 必须且只能配置一个。绝不提交任一值。URL 不得包含内嵌凭据、query 参数或 fragment。公网 FNS 地址会被拒绝；浏览器请求、Host 请求头或 query 参数无法改变配置的 URL 或 vault。

在 POSIX 系统上，token 文件必须是普通、非符号链接文件，且不包含组或其他用户权限。容器示例使用 UID/GID 10001，因此宿主机侧所有权必须允许该 UID 读取。在 Windows 上请保持同等严格的 NTFS ACL。

## FNS service token

为集成创建**手动 service token**，不要使用登录 token。在 FNS 3.7.2 上，登录 token 可能绑定 User-Agent，不适合后端适配器。不要伪造浏览器 User-Agent 来绕过该绑定。

- 使用独立的低权限 FNS 自动化角色，不要使用管理员或 owner 角色。
- 将 token 限定到一个目标 vault 以及 REST/client 集成。
- 只读使用需要笔记和文件读取权限（`note_r`、`file_r`）。
- 只有授权用户将通过 CallerWiki 保存、创建、改名或删除来源时，才添加笔记写入权限（`note_w`）。
- 不要为了让集成更容易而授予更广的 vault、管理或附件写入权限。
- 使用较短有效期并及时轮换。发生事件或替换 token 后应撤销旧 token。

适配器会发送 FNS 期望的 client name 请求头，绝不向浏览器响应暴露 token 或 URL。

## 首次启动

1. 启动私有 FNS 3.7.2 实例，并通过上游接口创建 vault、自动化角色和 service token。
2. 将 token 放入仅属主可访问的文件或服务器环境，设置 URL 与 vault。确认 FNS 地址只在预期私有路径上解析。
3. 使用单独管理的引导密码初始化 CallerWiki owner。已有 owner 后，引导命令会拒绝再创建 owner。
4. 运行 FNS 同步并检查状态后再启用写入：

   ```sh
   CALLERWIKI_FNS_TOKEN_FILE=<secret-file> \
     node src/server.ts fns-sync --data <data-dir>
   ```

5. 使用显式 Host 和 Origin allowlist 启动生产模式：

   ```sh
   CALLERWIKI_FNS_TOKEN_FILE=<secret-file> \
     CALLERWIKI_ALLOWED_HOSTS=127.0.0.1:8787,localhost:8787 \
     CALLERWIKI_ALLOWED_ORIGINS=http://127.0.0.1:8787,http://localhost:8787 \
     node src/server.ts serve --data <data-dir> --mode production --host 127.0.0.1 --port 8787
   ```

生产启动在缺少已初始化 owner、可用 FNS 配置或可接受的 secret 文件权限时会失败关闭。Demo 模式只是回环合成模式，不是生产认证。

## 同步语义

适配器通过重复分页读取和逐笔记修订校验获取一致快照。空页是合法空页，不会解释为删除。部分读取或失败读取会保留上一完整状态并记录错误。如果请求重叠或读取期间来源变化，快照会被拒绝，不会作为静默的部分状态提交。

来源同步后，在权威路径上创建、更新、改名或删除来源会使用 FNS 条件写入，并随后读取新的完整快照。修订或内容哈希冲突会返回调用方；服务器不会覆盖更新的来源。本地快照和审核历史永远不会被接受为 FNS 权威来源的替代品。

本地镜像是只读同步目标，包含不可变文档快照、审核状态、访问范围和知识项版本以及审计/哈希记录。文件适配器用于测试和 demo，不得指向与 FNS 相同的可写 vault。

## 附件与上游限制

附件字节与知识读取方隔离。支持的合成示例包括大小限制内的纯文本、CSV、SVG 文本和常见图片格式。适配器不会让附件写入并发具备强一致性，附件上传也不是 CallerWiki 功能。不要让多个客户端同时修改同一来源或附件。

FNS 配套客户端、WebSocket/离线合并行为、完整附件恢复、FNS 备份和真实 FNS 容器执行均未由本仓库自动化测试证明，需要单独审查和经过认证的私有部署。

## 备份边界

FNS 负责自身权威数据、配置、签名密钥、vault 数据和备份。CallerWiki 备份不能替代 FNS 备份；恢复 CallerWiki 镜像不会恢复 FNS。请在一致时间点分别备份两者并分别验证恢复。参见[备份指南](backup.md)。

可选本地 FNS 3.7.2 开发 fixture 见[集成说明](../integration/fns/README.md)。
