# 交互图谱

图谱是独立模块：服务端只提供只读 `GET /api/graph`，浏览器端按路由懒加载
`/assets/graph.js`、`/assets/graph.css` 和同源外部 Worker
`/assets/graph-worker.js`。默认镜像没有第三方服务端依赖，页面不加载 CDN、
远程脚本或遥测，不使用 `blob:` Worker、`eval` 或内联脚本。

## 入口与导航

- 桌面一级入口为“文档、AI知识、图谱”，位于独立的 `.primary-nav`；文件树在
  `.sidebar-scroll` 内独立滚动，不会把入口挤走。
- 移动端底部主导航为“文档、搜索、AI知识、图谱”；侧栏抽屉中一级入口位于顶部，
  文件树独立滚动，底部用户区不随树滚动。
- 路由为 `#/graph`，可在 hash 查询串中保留 `scope`、`focus`、`depth`、`folder`、
  `type`、`q`、`large`。从文档页进入时默认显示当前文档的一跳局部图；直接进入图谱
  或显式带 `scope` 参数时显示全局概览。

## 依赖与可复现构建

浏览器资产由 [`graph/`](../graph/) 中的固定版本源码构建：

| 依赖 | 版本 | 许可证 | 用途 |
| --- | --- | --- | --- |
| Sigma.js (`sigma`) | 4.1.4 | MIT | WebGL 渲染 |
| Graphology (`graphology`) | 0.26.0 | MIT | 图数据结构、邻接与布局输入 |
| Graphology ForceAtlas2 (`graphology-layout-forceatlas2`) | 0.10.1 | MIT | Worker 内 ForceAtlas2 |
| Graphology utils (`graphology-utils`) | 2.5.2 | MIT | 间接运行时依赖 |
| Graphology types (`graphology-types`) | 0.24.8 | MIT | 间接类型依赖 |
| `events` | 3.3.0 | MIT | 间接运行时依赖 |
| esbuild | 0.28.2 | MIT | 仅构建时打包 |

来源、tarball、SHA-512 完整性值和许可证全文见
[`graph/package-lock.json`](../graph/package-lock.json)、
[`graph/manifest.json`](../graph/manifest.json) 与
[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)。安装只使用官方 npm registry
`https://registry.npmjs.org/`，`.npmrc` 固定 `ignore-scripts=true` 与 `save-exact=true`。

```powershell
cd graph
npm ci --ignore-scripts
npm run build
npm run check
```

`assets/graph.js`、`assets/graph-worker.js`、`assets/graph.css` 已提交；运行时不执行
`npm`、不访问 registry。`npm run graph:build` 从固定源码重建并刷新清单；
`npm run graph:check` 验证锁定版本、registry 来源、清单与已提交产物哈希一致，
且不需要执行打包器。Worker 显式开启 `barnesHutOptimize: true` 与
`barnesHutTheta: 0.5`，按小批次计算并在批次间让出事件循环；`cancel`/`stop`、路由
切换和页面卸载都会终止 Worker，布局结束后不保留空闲 Worker。

## API

`GET /api/graph` 需要登录；`scope=documents` 要求 `docs:read`，
`scope=knowledge` 要求 `knowledge:read`。响应为
`application/json; charset=utf-8`，带 `cache-control: no-store`，安全响应的 CSP
明确包含 `worker-src 'self'`，没有 `unsafe-inline`、`unsafe-eval` 或 `blob:`。

### 参数（先规范化，再访问数据）

| 参数 | 说明 |
| --- | --- |
| `scope` | `documents`（默认）或 `knowledge` |
| `focus` | 局部图中心：`doc:<docId>` 或 `item:<itemId>`（也接受裸 ID）；命名空间不匹配返回 400 |
| `depth` | 0–3；有 focus 时默认 1，无 focus 时固定 0 |
| `folder` | 仅文档图谱；按相对路径目录前缀过滤，规范化 `/`、大小写与 `vault/`，拒绝 `..` 和控制字符 |
| `type` | 文档：`note/manual/reference/meeting`；知识：`fact/manual/relation` |
| `q` | NFKC、压缩空白、转小写，最多 120 字符 |
| `status` | 文档：`current`/`all` 均规范化为 `current`；知识：仅 `fresh`（`current` 同义），拒绝 stale/pending |
| `maxNodes` / `maxEdges` | 默认 1000 / 3000；`large=1|true` 时默认升到硬上限 5000 / 15000；不得越过硬上限 |
| `limit` / `offset` | 对已选定子图做节点分页；只返回两端都在当前页的边；`limit` 不得超过 `maxNodes` |
| `large` | 显式大图模式 `true/false/1/0`；不传则使用部署默认值 |

环境变量 `CALLERWIKI_GRAPH_DEFAULT_MAX_NODES`、
`CALLERWIKI_GRAPH_DEFAULT_MAX_EDGES`、`CALLERWIKI_GRAPH_HARD_MAX_NODES`、
`CALLERWIKI_GRAPH_HARD_MAX_EDGES` 可在安全范围内调整预算；非法值回退到默认值，
硬上限为 5000 / 15000。

### 文档图谱语义

- 节点仅包含当前快照存在且调用方有权读取的文档，ID 为 `doc:<稳定 docId>`。
- 只解析真实 Markdown/Wiki 链接，不推断语义边。支持
  `[[路径/笔记#章节|别名]]`、`[别名](<相对 路径/文件 名.md#章节> "title")`、
  `%20` 编码的相对路径、根路径 `/目录/文件.md` 与引用式 `[别名][id]`；backlink
  是同一有向边集合的反向查询。自链接忽略；外部 URL、附件、嵌入 `![[...]]`、
  行内/围栏代码中的链接不作为正文图谱边。只给路径限定链接一个唯一候选；路径
  不存在时不会回退到同名笔记，也不会把多个可见同名文件之一伪造成唯一目标。
- 路径身份使用 NFC + 小写，不把全角/半角或空白数量折叠为同一路径；搜索 `q` 才做
  NFKC/空白压缩。链接只解析一次：先对可见文档构造路径、文件名、标题、docId
  索引，再对每条链接做常数次 Map 查找，不逐对文档比较。
- 不支持的内部目标显式进入 `diagnostics.unresolved`（例如被移动后未修复的
  引用式 Markdown 定义、不存在的路径），不生成节点/边；原始目标文本不回显，
  避免通过可见文档中的链接泄露隐藏文档名。被隐藏文档的同名目标不会让调用方
  看到隐藏名称；歧义只在多个**可见**候选之间报告，`diagnostics.ambiguous` 只回显
  可见候选 ID 和链接文本（该文本已被调用方可见的源文档包含）。
- 局部图从 focus 沿无向化的链接邻接做 BFS，depth 之外不扩展；孤立文档仍作为
  节点返回。

### AI 知识图谱语义

- 先要求 `knowledge:read`；只读取已发布且当前证据新鲜（`fresh`）的知识项，通过
  现有 ACL、敏感内容隔离和证据校验；pending、rejected、withdrawn、stale、
  source-missing 项在构图前剔除，且不计入任何节点、边或汇总。
- 知识节点 ID 为 `item:<itemId>`（`fact`/`manual`/`relation`），不含假语义边。
- `relation` 边仅来自已发布关系项的显式 `fromKey`/`toKey`，两端都必须可见且新鲜；
  一个关系项的两条 from/to 边都指向对应事实节点。无关系的事实仍作为孤立或证据
  节点保留。
- `evidence` 边来自知识项的真实 `evidence` 引用，指向 `source:<docId>` 证据节点；
  边携带 locator、行号、原文摘录和证据状态。具备 `docs:read` 的调用方能得到来源
  文档标题/路径；仅有 `knowledge:read` 的调用方只看到不透明 docId 锚点，不会越过
  文档权限。
- 局部知识图只沿显式 relation 边做 BFS；达到深度的知识项再附加其证据文档节点，
  不沿证据文档扩散到其他知识。
- 不调用任何模型、不发送文档到模型、不读取中间候选或向量缓存。

### 边界、截断与计数

构图顺序固定为：ACL/新鲜度 → 过滤 → 链接解析 → 预算内选取 → 分页 → 计算当前页
度数。`summary.eligible*` 是调用方可见且符合过滤条件的数量；`selected*` 是预算
截断后的数量；`returned*` 是当前页数量；`truncatedNodes/Edges` 为
`eligible - selected`。局部图按距离、来源分组、度数、稳定 ID 排序；全局文档
按度数降序再按稳定 ID。`page.hasMore/nextOffset` 只在可见内容上计算。

`limit` 会截取节点窗口，边只保留两端都在窗口内的部分；客户端默认一次取完整已选
子图，不跨页拼接。大图模式只提高上限，不承诺展示整个语料库；超过硬上限时通过
小计数徽标显示“截断”，悬停标题给出 eligible/selected 数量。图谱请求在截断前
仍会读取当前快照、ACL、链接或知识新鲜度，再按预算构图。

## 浏览器交互与降级

- Sigma.js WebGL 渲染节点、边、按缩放/选中显示的标签与选中邻域高亮；大图使用
  轻量 2D overlay 做悬停/选中邻域高亮，避免重算整张 WebGL 数据纹理。标签仅在
  选中/悬停/邻域或放大到阈值时显示；无选中且缩得很小时隐藏边，仅保留计数与列表。
- 支持滚轮/双指缩放、拖拽平移、适配、重置、键盘工具栏、移动端底部抽屉；点击
  节点打开详情（文档链接、知识项、显式关系、证据原文），可打开文档/知识项、
  聚焦或局部加深。搜索本地节点优先，其次才请求 `/api/graph?q=...` 做直接聚焦。
- 路由离开、页面卸载、重新加载或切换范围时释放 Sigma 实例、Canvas、观察器、
  定时器、请求和 Worker；历史状态保存 canonical 查询与相机，返回图谱视图可恢复。
  相机历史写入经过节流，避免拖拽/缩放时每帧 `history.replaceState`。
- 无 WebGL2 或 Sigma 初始化失败时自动使用同一数据/同一 Worker 的 2D Canvas
  渲染器，保留平移/缩放/点击/键盘焦点/标签/列表。Worker 不可用或布局失败时图仍
  使用静态位置可交互；Canvas 也不可用时自动打开键盘可操作的节点列表。
- 列表默认每页渲染 150 行，可继续加载；完整节点集可用于搜索。所有面板有关闭
  按钮，Esc 可收起抽屉；320/390 宽度下底部导航和面板不横向溢出。

## 测试与限制

- `tests/graph-api.test.ts` 覆盖链接解析、backlink、稳定 ID、隐藏范围、歧义、
  不存在的目标、局部深度、过滤规范化、分页、知识 ACL、新鲜度、撤回、待审排除
  与硬上限。
- `tests/graph-http.test.ts` 覆盖 401/403/404、CSP、同源资产以及知识/文档 token
  隔离。
- `tests/graph-assets.test.ts` 覆盖锁定版本、manifest、MIT 声明、无远程代码和
  不安全原语、独立 Worker/CSS、懒加载、窄公共边缘 allowlist、移动端高度与路由
  竞态修复契约。
- `tests/folder-graph-links.test.ts` 覆盖中文同名笔记、路径限定 Wiki 链接、相对
  Markdown 链接、编码空格、NFC、代码屏蔽、歧义不伪造边、移动/改名后的链接修复、
  NFD 目录前缀与附件整体阻断。
- `tests/ui-cleanup.test.ts` 覆盖固定一级导航、独立滚动文件树与移动端图谱入口。

浏览器合成 QA 通过 `scripts/folder-graph-qa.py` 在回环地址上运行，只使用合成
preview。报告和截图写入被 Git 忽略的 `runtime/`，不进入仓库。脚本覆盖
1280/390/320 视口、WebGL Sigma、Canvas 降级、Worker 静态降级、同名中文路径、
文件夹与文档移动、刷新后的稳定 ID 以及零外部请求；可按本机已安装的 Chromium
浏览器选择通道。该结果不代表真实 FNS、物理设备、真实数据或生产部署验收。

本公开候选没有新增绕过 ACL/新鲜度的图索引缓存，也不承诺对任意语料规模的首屏
性能。已知不自动处理的范围包括：引用式 Markdown 定义自动改写、HTML 链接修复、
附件随目录整体移动、外部 URL/附件入图，以及 5k/10k 语料在特定硬件上的性能
基准。需要这些能力时应作为独立变更设计，并保留稳定 ID、范围、备份与回滚语义。

离线回归覆盖图谱 ACL、隐藏文档与隐藏知识、链接歧义与编码、稳定文档 ID、跨文件夹
移动后的链接修复、分页与硬上限、CSP 与作用域 token 隔离、固定依赖/manifest/资产
哈希，以及懒加载 UI 契约。浏览器 QA 使用合成数据在 320、390 和 1280 宽度检查
移动布局、WebGL、Canvas 降级、Worker 和外部请求边界。所有性能描述必须对应具体
合成数据、视口、浏览器与测量方式；仓库不声称已在生产数据、真实设备或生产部署
上完成验证。

文件夹、共享链接修复与图谱的联合合成 QA 与限制见[文件夹、链接与图谱集成](folder-graph-integration.md)及 `scripts/folder-graph-qa.py`。
