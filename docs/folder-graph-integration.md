# 文件夹、共享链接与只读图谱的合成验证

本报告记录 CallerWiki 公开候选在 `5326bc50f6b4219def06a77f4ee24d4df5e927d5`
之上集成的文件夹浏览器、共享链接修复和只读图谱。验证目标是确认三者共享的
稳定 `docId`、revision、ACL、权限、FNS 条件写与恢复语义一致，并且不把浏览器
合成结果表述为真实 FNS 或生产部署验收。

本轮只使用回环服务、公共 synthetic fixture 与合成浏览器数据。没有 push、没有
部署、没有连接生产容器、真实 vault、真实账户或生产凭据。

## 保留的共享不变量

- FNS 仍是 Markdown 和原生文件夹的唯一权威来源。本地只保存不可变快照、
  空目录范围元数据和文件夹移动恢复日志；不使用隐藏占位 Markdown。
- 文档 ID 不随移动改变，revision 与历史保持连续；来源写入仍走 FNS 条件修订。
- 所有文件夹路由沿用 `docs:read` / `docs:write`、CSRF/Origin、范围和所有者
  检查；隐藏后代、附件前缀、混合范围和目标冲突在远程修改前拒绝。
- 非空移动先写恢复日志，再逐步记录 checkpoint；远程失败或并发编辑触发回滚，
  回滚失败保留可继续的 `recovery_required` 日志，不报告部分成功。
- 页面渲染、移动后的链接修复和图谱共用 `src/wiki-links.ts`。路径身份使用
  NFC、小写和精确路径，不对全角/半角或空白数量做额外折叠；歧义、代码块、
  嵌入和不存在目标不产生猜测边。
- 图谱 API 是只读的。文档图只包含调用方可见且存在的当前快照与真实链接；
  知识图只包含可见、已发布、当前证据新鲜的知识项，以及显式关系/证据边。
  隐藏文档名称、路径、数量、候选和撤回正文不进入节点、边或计数。

## 模块与界面

### 文件夹浏览器

`src/folders.ts` 与 `src/folder-domain.ts` 实现范围合并、预检、原生 FNS 文件夹
组合操作和恢复日志。FNS 客户端显式发送 3.7.2 的 `oldPathHash`/`pathHash`；
恢复预检将 note 业务码 `430` 作为不存在。非空目录移动不移动附件，也不调用不
存在的 FNS `/api/folder/rename`。

### 共享链接索引与修复

`src/wiki-links.ts` 解析路径限定 Wiki 链接、相对/根路径 Markdown 链接、尖括号
与 `%20` 编码，并屏蔽代码和嵌入。`src/link-repair.ts` 只在移动后存在唯一目标
时走现有条件保存流程改写链接，保留别名、章节、query、title 与编码风格；
冲突以可见结果报告，隐藏引用只给通用标记。

### 只读图谱

`GET /api/graph` 在构图前执行 capability、ACL、存在性和新鲜度检查；支持文档
与知识范围、focus/depth、目录/类型/搜索筛选、分页和显式 `large` 预算。响应
带 `cache-control: no-store`；CSP 包含 `worker-src 'self'`，不使用
`unsafe-inline`、`unsafe-eval` 或 `blob:`。

浏览器按 `#/graph` 懒加载 `assets/graph.js`、`assets/graph.css` 与同源外部
Worker。Sigma.js WebGL 渲染失败时使用同一数据和 Worker 的 Canvas 退化；
Worker 不可用时使用静态位置，Canvas 也不可用时提供列表。路由切换、重新加载
和页面卸载会释放图实例、观察器、请求和 Worker。导航固定为桌面“文档、AI知识、
图谱”和移动端“文档、搜索、AI知识、图谱”；文件树在独立区域滚动。

## 合成验证证据

### 离线回归与可复现构建

```powershell
npm test
npm run graph:check
npm run public-edge:check
node --test --experimental-test-isolation=none tests/folder-graph-links.test.ts
```

当前公开候选的离线回归为 **192 项：181 通过、0 失败、11 跳过**。跳过的 11 项
是依赖外部可选编译器 CLI 的真实运行时测试，不影响核心调用方工作流。文件夹、
共享链接、图谱 API/HTTP、图谱资产和界面专项测试均通过。

图谱资产从 `graph/` 的固定版本源码构建：

```powershell
cd graph
npm ci --ignore-scripts
npm run build
npm run check
```

提交的 `assets/graph.js`、`assets/graph-worker.js` 与 `assets/graph.css` 由
`graph/manifest.json` 记录字节数与 SHA-256；`npm run graph:check` 校验依赖锁定、
registry 来源、清单与资产哈希一致。运行时不执行 npm、不访问 registry。

`npm run public-edge:check` 通过 **96 项**静态策略检查。CallerWiki 公网入口使用
显式路径 allowlist，包含图谱资产与 `/api/graph`、文件夹路由；FNS allowlist
明确拒绝 `/api/folder/rename`，并保持登录、修改密码、注册、管理、token、分享、
备份、存储和原生 MCP 默认不公开。

### 浏览器合成 QA

先启动只监听回环地址的合成 preview：

```powershell
npm run preview
```

在另一个终端运行：

```powershell
python scripts/folder-graph-qa.py --base-url http://127.0.0.1:18788 `
  --out-dir runtime/folder-graph-qa
```

脚本默认使用本机 `chrome` 通道；可根据已安装的 Chromium 浏览器通过
`--browser-channel` 选择通道。它只接受回环地址，截图和 JSON 报告写入被 Git
忽略的 `runtime/`，不进入仓库。

当前合成 preview 的浏览器检查为 **60/60 通过**，覆盖：

- 1280、390 与 320 视口；桌面一级导航、移动端底部四标签、独立滚动文件树和
  无横向溢出；
- WebGL Sigma 渲染、Canvas 降级、Worker 不可用时的静态布局与列表回退；
- 同名中文路径、目录移动、文档移动、图谱点击与刷新后的稳定 ID；
- 移动后的唯一可判定链接修复、歧义保留与刷新后的图谱边；
- 所有页面、资源、API、Worker 与布局请求均不产生外部请求。

该结果是回环合成数据、本机浏览器通道下的功能验收，不是硬件性能基准，也不代表
真实 FNS、物理设备、真实数据或生产网络验收。`scripts/graph-qa-server.ts` 可
单独提供只读合成图谱服务，但完整文件夹与图谱联合回归应使用上述 `npm run
preview` 的合成 FNS fixture。

## 已知限制与未验证范围

- 没有连接真实 FNS 3.7.2、生产 vault、真实账户、service token 或生产数据库；
  `note_rw`/`file_r` 与真实运行时 DTO 细节需部署方在受控环境核对。
- 没有执行真实 Docker 构建、Compose 栈、TLS/Caddy/FRP/CrowdSec、公网入口或
  灾难恢复演练；公共 edge 检查为静态策略检查。
- 没有验证真实手机或平板；320/390 是浏览器视口的合成模拟。
- 没有针对 5k/10k 语料在特定硬件上的性能基准，也没有新增绕过 ACL/新鲜度的
  图索引缓存；图谱预算和分页有界，但不承诺首屏延迟或全量渲染。
- 不移动附件；引用式 Markdown 定义、HTML 链接、外部 URL、附件和非 Markdown
  目标不自动修复或入图。附件前缀存在时非空文件夹移动整体拒绝。
- 未调用真实模型、嵌入端点、供应商账户或付费 API；图谱构图不使用模型，
  默认混合检索仍保持远程出站关闭。

## 复核边界

本报告中的提交、测试计数与浏览器结果只对应本公开候选的合成验证。最终交付
HEAD 和提交链以本地 Git 历史为准；原始功能提交哈希若因恢复过程和新时间戳而
不同，应以重新验证的恢复提交为准，不应把旧哈希报告为当前 HEAD。
