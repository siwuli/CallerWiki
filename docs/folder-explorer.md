# 文件夹浏览器与安全链接

CallerWiki 将 FNS 作为 Markdown 与原生文件夹的唯一权威来源。本地
`.callerwiki-state` 只保存两类受保护元数据：

1. 空文件夹及所有者范围所需的目录元数据（`folders` 集合，保存规范化路径、
   `access` 和 `ownerId`）；
2. 非空文件夹移动的逐步恢复日志（`folderOperations` 集合，带稳定操作号和
   checkpoint）。

不会在镜像或宿主目录中直接创建目录来“模拟”文件夹，也不会写入占位 Markdown。
浏览树由 FNS 原生目录树、当前文档快照可推断的路径以及当前主体有权读取的范围
元数据合并而成。

## FNS 3.7.2 契约

适配器按 FNS 3.7.2 的原生接口工作：

| 方法 | 端点 | CallerWiki 用途 |
| --- | --- | --- |
| GET | `/api/folder/tree` | 读取原生目录树和存在性 |
| POST | `/api/folder` | 创建真实文件夹及其祖先 |
| DELETE | `/api/folder` | 软删除单个空文件夹，不递归 |
| POST | `/api/note/rename` | 带 revision 条件和路径哈希的文档移动/改名 |

上游的 `/api/folder`、`/api/folders`、`/api/folder/notes` 与
`/api/folder/files` 也保留在 3.7.2 契约核对范围中，但当前浏览器目录树依赖
`/api/folder/tree` 与 CallerWiki 当前快照，不直接使用上游返回的隐藏数量。

3.7.2 不存在 REST `/api/folder/rename`；CallerWiki 不发明该端点，也不切换到
WebSocket 管理面。CallerWiki 自己的 `POST /api/folders/rename` 是非空移动的
组合操作，由以下 FNS REST 调用完成，并用本地恢复日志保护：

1. 创建目标文件夹（由浅到深）；
2. 对每个 Markdown 文档调用带 revision 的 `/api/note/rename`；
3. 逐个软删除原文件夹记录（由深到浅）；
4. 移动本地范围元数据，完成 FNS 同步后修复可唯一判定的路径链接。

客户端为 `/api/note/rename` 显式发送与 FNS 3.7.2 一致的 `oldPathHash` 和
`pathHash`。恢复预检将 note 域业务码 `430` 视为“笔记不存在”。这些行为由公共
synthetic FNS fixture 回归覆盖；本公开候选不连接真实 FNS 或生产 vault。

只要原目录前缀下存在附件或文件（`FOLDER_HAS_ATTACHMENTS`）、未纳入同范围管理的
原生子目录（`FOLDER_HAS_UNMANAGED_SUBFOLDER`）或所有者/范围不一致的内容
（`FOLDER_SCOPE_MISMATCH`），整个移动会在首次远程修改前被拒绝。此阶段不移动
附件，也不报告部分成功。

FNS service token 的最小功能范围：

- 只读同步：`note_r`、`file_r`；
- 通过 CallerWiki 保存、创建、改名、删除文档或管理文件夹：增加 `note_w`，即
  `note_rw` + `file_r`；
- 不需要 `file_w`、WebSocket 管理面或第二个 vault；FNS URL、vault 和 token
  不返回给浏览器。

## API

所有 `/api/folders` 路由沿用现有 Host/Origin/CSRF、认证与限速中间件；生产入口
拒绝 `x-demo-principal`。跨范围资源返回不可见；恢复日志在调用方已不覆盖其范围
时也会拒绝。

| 方法与路径 | 权限 | 行为 |
| --- | --- | --- |
| `GET /api/folders` | `docs:read` | 返回按范围过滤的目录树、根文档和调用方自己的未完成操作；不泄漏隐藏文档、路径、元数据或数量。 |
| `POST /api/folders` | `docs:write` | 创建真实 FNS 文件夹；要求 `path`、`access[]` 和 `confirmOwn=true`，可嵌套创建空目录。 |
| `DELETE /api/folders` | `docs:write` | 只删除空文件夹；存在任意后代文档、子文件夹、文件或附件时以 `FOLDER_NOT_EMPTY` 拒绝，绝不递归删除。 |
| `POST /api/folders/rename` | `docs:write` | 移动或改名空文件夹，或移动同范围的 Markdown 非空文件夹；失败不报告部分成功。 |
| `POST /api/folders/operations/:id/resume` | `docs:write` | 继续同一所有者的未完成操作；若日志已要求回滚则继续回滚。 |
| `POST /api/folders/operations/:id/rollback` | `docs:write` | 显式回滚未完成的移动；已完成的操作不允许回滚。 |

## 范围、可见性与预检

- 文件夹元数据仅在其范围与当前主体有交集，且原生目录仍存在或至少有一篇当前
  主体可见的文档位于其下时显示。由可见文档推断出的祖先目录作为容器显示；没有
  可见文档或范围元数据的原生空目录不会暴露名称。
- 创建时，请求范围必须是调用方范围的子集；父文件夹元数据存在时必须保持一致
  范围。目标不得与已有文档、文件、文件夹或大小写折叠后的路径碰撞。
- 移动或改名时，调用方必须覆盖并拥有该文件夹。**所有**后代 Markdown 文档，
  包括当前主体不可见的文档，必须属于同一个精确的 `access` 集合；隐藏后代或
  混合范围会在远程修改前以通用错误拒绝，不包含隐藏名称、路径或数量。
- 所有后代文件夹元数据必须由同一所有者拥有且范围一致。附件前缀、未管理的原生
  子目录、目标等于源或源的后代/祖先，以及路径前缀或大小写折叠冲突都会在写入前
  拒绝。
- 路径拒绝空段、`.`、`..`、绝对路径、反斜杠、URL、保留目录（例如 `.git`、
  `.obsidian`、`.callerwiki-*` 与构建产物）及 Markdown 同名目录。

## 恢复日志、稳定 ID 与链接修复

每个非空移动在第一次远程写之前先写入一条 `folderOperations` 记录，随后逐步记录
`folder-create`、`note-move`（含旧/新路径与 revision）、`folder-delete` 和
`folder-meta` 的 done checkpoint。

- 远程 `/api/note/rename` 使用 FNS 条件 revision；预检后的并发编辑、FNS 失败或
  稳定 ID 漂移会触发反向回滚。
- 回滚成功返回 `FOLDER_OPERATION_ROLLED_BACK`；回滚本身失败则保留
  `recovery_required` 日志并返回 `FOLDER_OPERATION_RECOVERY_REQUIRED`。侧栏会
  显示调用方自己的未完成操作，并提供“继续”和“回滚”；恢复前同一所有者不能发起
  新的文件夹改动。
- 操作完成后执行完整 FNS 快照同步。Markdown 的稳定 `docId`、历史 revision、
  访问范围和证据定位保持不变，只有路径改变。FNS 写入失败时不会直接写镜像。
- 成功后只修复可唯一判定的显式路径式 Wiki 链接，以及移动了源文档或目标的显式
  相对/根路径 Markdown 链接。显示别名、`#章节`、`?query`、title、尖括号和
  `%20` 编码风格均保留，不会二次编码。纯标题/文件名链接与 `docId` 链接保持
  原样。会变歧义、改指其他文档或无法自动判定的链接不静默改写，而是在结果中
  报告当前可见的实际冲突；隐藏引用只产生不含名称、路径或数量的
  `hiddenConflicts` 标记。
- 引用式 Markdown 链接与定义（`[别名][id]` 加 `[id]: 目标.md`）、HTML 链接、
  附件及非 Markdown 目标不自动修复。被移走的目标在图谱中显示为显式
  `unresolved`，不会猜测新路径或虚构边。

## 界面

文件夹浏览器是现有暖纸界面的紧凑扩展：

- 文件夹和文件使用 SVG 图标、展开箭头、行内“+”和菜单；筛选与排序
  （名称 A–Z / Z–A / 最近更新）在侧栏本地完成，不额外读取敏感内容；
- 展开状态保存在浏览器 `localStorage` 的 `callerwiki.explorer.expanded`，
  排序偏好保存在 `callerwiki.explorer.sort`；刷新后保留；
- 在文件夹上选择“新建 Markdown”时预填选中目录；新建子文件夹和移动使用目录
  选择器与名称输入；
- 文档菜单与阅读页“改名”共用“位置 + 文件名”选择器，稳定 ID 与 revision 由
  既有接口校验；
- 只有存在链接冲突或隐藏引用等实际结果时才展开移动详情，否则只显示实际数量；
- 手机端沿用现有抽屉；触控目标在窄屏/粗指针下扩大，弹出菜单和行内容在 320
  px 视口内不横向溢出。

与图谱集成后，一级导航固定为“文档、AI知识、图谱”。文件树在独立的
`.sidebar-scroll` 中滚动；移动端底部为“文档、搜索、AI知识、图谱”。图谱模块
按路由懒加载，不与文件树共享可变状态；移动后通过稳定 `docId` 和刷新后的快照
重新解析链接。

## 运维、备份与升级

- 不需要新增环境变量或服务。生产环境缺少 FNS 时，文件夹 API 以 503 失败关闭。
- 若现有 FNS service token 仅有 `note_r,file_r`，创建、删除、移动文件夹或经
  CallerWiki 改写文档前，运维人员需要增加最小 `note_w`，即
  `note_rw` + `file_r`。真实 token 只保存在受限环境或仅属主可访问文件，绝不
  提交到仓库。
- 空文件夹元数据与恢复日志位于数据卷的 `.callerwiki-state`，随现有备份工具
  一起备份；FNS 原生文件夹与 Markdown 仍需按 FNS 自身流程独立备份。
- 回退到旧版本不会让 FNS 原生数据消失；旧版本可能忽略本地 `folders` 元数据，
  但不会因此生成隐藏占位 Markdown。升级或回退前应先处理或回滚未完成的文件夹
  操作，并检查恢复日志状态。

## 公网边缘 allowlist

`deploy/public-edge/Caddyfile.example` 的 CallerWiki matcher 不再使用宽泛的
`/api/*`，而是显式列出既有公开 API、图谱资产与 API，以及
`/api/folders`、`/api/folders/rename`、`/api/folders/operations/*`。策略检查
逐项比对并拒绝恢复通配或加入未审核路由。

FNS 公网 allowlist 只保留上游已文档化的 `/api/folder`（GET/POST/DELETE）、
`/api/folders`、`/api/folder/notes`、`/api/folder/files`、
`/api/folder/tree` 与 `POST /api/note/rename`；`/api/folder/rename` 被明确列入
拒绝前缀，不能进入公网路由。

## 验证与限制

```powershell
npm test
npm run graph:check
npm run public-edge:check
node --test --experimental-test-isolation=none tests/folder-explorer.test.ts
```

`tests/folder-explorer.test.ts` 覆盖两个范围的成员、CSRF/方法守卫、原生空文件夹
持久化、不泄漏跨范围路径、在选中目录创建 Markdown、非空删除拒绝、同范围非空
移动后的稳定 ID/revision、FNS 目录组合、链接修复与歧义冲突、隐藏后代/混合范围/
前缀/大小写折叠/遍历/保留路径预检、并发编辑回滚、回滚失败保留可恢复日志、
FileStorageAdapter 重启后的空嵌套目录元数据，以及 UI 控件和触控样式契约。

`tests/folder-graph-links.test.ts` 进一步覆盖 NFC、路径限定链接、同名歧义、
代码与嵌入屏蔽、Unicode 目录前缀、移动后的唯一可判定链接修复、NFD/NFC 目录
前缀、稳定 ID 和附件前缀整体阻断。

本公开候选的自动化只使用回环服务与合成 FNS fixture；没有连接真实 FNS、生产
vault、真实账户或凭据，也没有在生产 Docker、TLS 代理或物理设备上验证。真实
FNS 3.7.2 的响应细节需要部署方在受控环境自行复核；失败与回滚由合成测试钩子
覆盖，不能等同于生产灾难恢复演练。
