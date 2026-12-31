# 混合检索：BM25 与可选 Dense 语义向量

## 范围与默认状态

CallerWiki 只检索已审核发布、未撤回、调用主体有权访问、`appliesTo` 匹配且证据当前有效的 AI 知识项。原始 Markdown、来源路径、证据摘录、附件、候选队列、待审或隔离内容以及历史版本都不会进入词法索引或向量出站输入。

默认部署不调用任何嵌入服务，搜索明确返回 `searchMode: "bm25"`。只有同时满足以下条件才会启用 `hybrid`：

1. 已配置有效的嵌入端点、模型和输出维度，且密钥文件满足仅属主可读写要求。公网端点必须使用 HTTPS 并提供密钥文件；本地回环或私有地址的 HTTP 服务可省略密钥文件。
2. 显式设置 `CALLERWIKI_EMBEDDING_EGRESS_ENABLED=1`。
3. 显式设置 `CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE=1`，允许发送经过过滤的已发布 AI 知识。
4. 显式设置 `CALLERWIKI_EMBEDDING_ALLOW_QUERY=1`，允许发送查询文本。
5. 当前查询不是空查询、不是疑似密钥内容、不超过长度限制，并且存在可向量化的 fresh 已发布知识。
6. 知识向量与查询向量都成功生成或从本地缓存读取。

任一条件不满足、上游超时、响应格式错误、维度不符或发生重定向时，搜索明确回退 `searchMode: "bm25"`，并在 `searchStatus.fallbackReason` 与 `searchStatus.fallbackReasons` 中标注原因，不会把纯 BM25 结果标记为 hybrid。

## 检索流程

1. 服务层从当前已发布项开始，按调用主体的访问范围、`appliesTo` 过滤。
2. 读取当前证据并判断 fresh、stale 或 source-missing；默认只保留 fresh。
3. 仅将通过过滤的知识项交给检索引擎。
4. 用这些项构建 BM25 语料。
5. 只对 fresh、非密钥样式且未超长的知识项读取或生成向量。
6. 异步嵌入返回后再次读取当前知识项，核对状态、版本、访问范围、`appliesTo` 与证据新鲜度；若期间发生更新、撤回或降权，丢弃过旧结果与缓存，并最多使用最新状态重跑一次。
7. 融合词法与向量结果，截断到 top K。

`includeStale: true` 是显式调用选择：stale 或 source-missing 项可参加本地 BM25 并返回，但永远不会成为向量出站候选；状态中会单列 `staleExcludedFromVector`。

## BM25 词法检索

实现位于 [src/search.ts](../src/search.ts)：

- 使用 NFKC 与小写归一化。
- 连续 Han 文本按重叠二元组索引，单字保留 unigram；不会把整段中文当作一个不透明 token。
- Latin 和数字保留完整技术标识符与数字，例如 `ERR_TLS_CERT_ALTNAME_INVALID`、`v2.4.1`、`C-0007`、`9443`，同时索引有意义的组成段。
- 按 `title`、`statement`、`key`、`appliesTo` 分字段维护词频、文档频率、文档长度和平均长度，字段权重分别为 2、4、2、1。
- 使用标准正 IDF 与长度归一化：
  `idf(t)=ln(1+(N-df+0.5)/(df+0.5))`，
  `tfNorm=tf*(k1+1)/(tf+k1*(1-b+b*|d|/avgdl))`。
- 默认 `k1=1.2`、`b=0.75`，可由 `CALLERWIKI_SEARCH_BM25_K1` 与 `CALLERWIKI_SEARCH_BM25_B` 配置。
- 完整 key、完整短语和技术标识符另行计算 exact 分数：
  - 完整 key 精确匹配为 tier 2；
  - key、标题、声明或 `appliesTo` 的完整短语、精确技术标识符为 tier 1。
- 确定性排序在最终同分时按 `itemId` 升序。

原有合成查询的召回门槛继续应用于 BM25 候选列表：完整短语或至少两个不同 token；向量专用候选不受该词法门槛限制。

## 向量适配器与配置

实现位于 [src/embeddings.ts](../src/embeddings.ts)。适配器只使用部署方配置的固定端点，协议为 OpenAI 兼容的 `POST <base>/embeddings`。请求不包含由查询调用方控制的 URL，也不绑定具体供应商。

| 环境变量 | 默认值或要求 | 说明 |
| --- | --- | --- |
| `CALLERWIKI_EMBEDDING_BASE_URL` | 必填 | 由部署方固定的端点；必须使用 HTTPS，或明确的回环/私有地址 HTTP；拒绝 URL 凭据、query 和 fragment |
| `CALLERWIKI_EMBEDDING_MODEL` | 必填 | 部署方批准的模型 ID |
| `CALLERWIKI_EMBEDDING_DIMENSIONS` | 必填 | 正整数；每个输出向量必须等长且全部为有限数值 |
| `CALLERWIKI_EMBEDDING_API_KEY_FILE` | 公网端点必填；本地无认证服务可省略 | 仅普通文件，不允许符号链接；POSIX 下要求权限 0600 且属主为当前进程 UID |
| `CALLERWIKI_EMBEDDING_EGRESS_ENABLED` | `0` | 总出站开关 |
| `CALLERWIKI_EMBEDDING_ALLOW_PUBLISHED_KNOWLEDGE` | `0` | 允许已发布 AI 知识出站 |
| `CALLERWIKI_EMBEDDING_ALLOW_QUERY` | `0` | 允许查询文本出站 |
| `CALLERWIKI_EMBEDDING_TIMEOUT_MS` | `8000` | 100–60000 毫秒，覆盖请求与响应体读取 |
| `CALLERWIKI_EMBEDDING_MAX_INPUT_CHARS` | `4000` | 128–32000；超长知识不参与向量出站，超长查询回退 BM25 |
| `CALLERWIKI_EMBEDDING_MAX_BATCH` | `20` | 1–20；适配器拒绝超过 20 的批次 |
| `CALLERWIKI_EMBEDDING_MAX_CONCURRENCY` | `2` | 1–8 |
| `CALLERWIKI_EMBEDDING_RATE_PER_MINUTE` | `60` | 请求之间的最小间隔限速 |
| `CALLERWIKI_EMBEDDING_DAILY_TOKEN_BUDGET` | `1000000` | 进程内 UTC 日预算；发送前按输入预留 token，上游返回合法 usage 后校正，失败或歧义请求也计入 |
| `CALLERWIKI_EMBEDDING_MAX_REQUESTS_PER_DAY` | `500` | 进程内 UTC 日请求数上限 |
| `CALLERWIKI_EMBEDDING_MAX_CACHED_VECTORS` | `5000` | 持久向量缓存条数上限，超出后按更新时间淘汰 |
| `CALLERWIKI_EMBEDDING_QUERY_CACHE_ENTRIES` | `64` | 查询向量 LRU 条数上限，1–512，仅保存在进程内存 |
| `CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD` | `0.6` | 向量专用候选的余弦相似度下限，范围 0–1 |
| `CALLERWIKI_SEARCH_MODE` | `auto` | `auto`、`hybrid` 或 `bm25`；这里只配置默认请求模式，不绕过出站授权 |
| `CALLERWIKI_SEARCH_TOP_K` | `20` | 1–100；请求可用 `topK` 或 `--top-k` 覆盖 |
| `CALLERWIKI_SEARCH_RRF_K` | `60` | RRF 常数 |
| `CALLERWIKI_EMBEDDING_CACHE_KEY_FILE` | 可选 | 仅属主可读写的 32 字节 base64 缓存加密密钥文件；未设置时在数据目录的 `.callerwiki-state/retrieval-vector-cache.key` 自动创建 |

适配器的安全与健壮性约束：

- 使用固定配置的来源；采用 `redirect: "manual"` 并拒绝任何 3xx；响应 URL 的来源和路径必须与固定端点一致。
- 响应体设置 8 MiB 硬上限；仅接受 `application/json`；拒绝非 200 状态、非法 JSON、缺失/重复/越界 `index`、向量数量不符、维度不符、非有限数值和零向量。
- 错误消息、日志与审计不包含 API 响应体、输入 payload、API key 或查询内容。
- API key 只在 `Authorization: Bearer` 请求头中使用，不写入仓库、状态文件或向量缓存。
- 每个请求都受超时、并发、限速、批次、输入长度、每日请求数与 token 预算约束。
- 疑似密钥样式的内容在出站前由本地扫描阻断，客户端再执行一次纵深校验。
- 端点不可达时只回退本地 BM25，不会将查询或知识发送到备用地址。

## 加密向量缓存与失效

实现位于 [src/vector-cache.ts](../src/vector-cache.ts)：

- 缓存 key 由稳定 `itemId`、当前版本、嵌入内容哈希以及 provider、model、维度、配置指纹组成。
- 缓存值使用 AES-256-GCM 加密，每次使用随机 IV，并以缓存 key 绑定 AAD；格式、标签、身份、维度或数值范围任一不符都视为 miss 并删除。
- 缓存内容只包含已发布 AI 知识字段的向量，不包含原始 Markdown、证据摘录、附件或查询文本。
- 加密密钥与缓存记录均为仅属主可访问：POSIX 下密钥文件权限 0600，状态目录 0700；存储记录以 0600 写入。
- 模型、维度、固定端点或输入模板变化会产生新的指纹，旧记录自动失效并清理。
- 知识项批准更新或撤回时主动清除该 item 的全部向量；检索时发现 stale、source-missing、密钥样式或超长项也会删除其当前缓存。旧版本不会按新版本身份复用。
- 异步嵌入返回后、写入缓存前再次核对知识项的发布状态与版本。
- 查询向量缓存仅保存在进程内存，key 为指纹加查询文本的 SHA-256 摘要，不保留查询明文；条目数有界，进程重启即清空。

## 融合与阈值

- 词法列表由 `Bm25Index.search(query, { gate: true })` 产生。
- dense 列表由精确余弦相似度产生，仅保留大于或等于阈值的候选。
- 两路按 Reciprocal Rank Fusion 融合：`sum 1/(rrfK + rank)`，rank 从 1 开始，权重相同。
- 融合排序依次比较：exact tier、RRF 分数、BM25 分数、余弦分数、`itemId` 升序。
- 仅 dense 命中、词法未命中的项可以进入结果；`searchStatus.vector.vectorOnlyCandidateCount` 给出数量。查询为空、疑似密钥、超过长度限制或没有可用向量时不做向量专用检索。

[fixtures/hybrid-retrieval-eval.json](../fixtures/hybrid-retrieval-eval.json) 是手工构造的合成余弦分数评估表，不是任何真实模型输出。它包含六个释义正例和十六个难负例；[tests/retrieval-threshold.test.ts](../tests/retrieval-threshold.test.ts) 扫描阈值并确认默认 0.6 位于正负样本间隔中部。部署方应根据自身数据、语言分布与模型重新评估阈值，并通过 `CALLERWIKI_EMBEDDING_VECTOR_THRESHOLD` 覆盖。

仓库不包含真实模型质量或费用评估；默认测试只使用本地确定性 HTTP fixture 验证代码路径。

## 状态、API 与 CLI

`searchKnowledge`、HTTP 与 MCP 的 `search`、`get_context_pack` 响应包含：

- `searchMode`：`hybrid` 或 `bm25`；
- `searchStatus.searchMode`、`hybridActive`、`fallbackReason` 与 `fallbackReasons`；
- `searchStatus.indexState`：`not_configured`、`egress_disabled`、`permission_denied`、`not_built`、`unavailable`、`partial` 或 `ready`；
- `searchStatus.vector`：配置、启用、使用状态，provider、model、dimensions、fingerprint、threshold、查询嵌入状态、查询缓存命中与向量专用候选数；
- `searchStatus.vector.indexCoverage`：`corpusSize`、`vectorCandidates`、`indexed`、`coverageRatio`、`complete`、`skippedSecretLike`、`skippedOversize`、`staleExcludedFromVector`、`cacheHits` 与 `newlyEmbedded`；
- `searchStatus.fusion`：`rrf` 或 `none`；另有 `revisionRechecked`、`attempts` 与 `warnings`。

HTTP 接口：

- `GET /api/search?q=...&topK=...&searchMode=auto|hybrid|bm25`，既有 `filter.*`、`appliesTo` 与 `includeStale` 行为保持不变。
- `GET /api/context-pack?...` 同样接受 `topK` 与 `searchMode`。

旧认证、访问范围、来源定位、`get_item`、`get_related`、MCP 工具、资源和 capability 语义保持不变。`search_knowledge` 新增可选的 `topK` 与 `searchMode` schema 字段，旧客户端可以忽略新增响应字段。

CLI 示例：

```powershell
node src/server.ts search --data <dir> --principal alpha-reader --query "网络入口监听端口" --top-k 5 --search-mode auto
node src/server.ts retrieval-status --data <dir> --principal admin-reviewer
node src/server.ts retrieval-rebuild --data <dir> --principal admin-reviewer
```

`retrieval-status` 只读取本地加密缓存并报告覆盖情况，不发起嵌入请求、不生成新向量；发现损坏或被篡改的记录会按 miss 清除。`retrieval-rebuild` 只使用服务层过滤后的 fresh、已授权已发布项，缺矢量时分批嵌入并清理旧记录；未配置、未授权或失败时打印 `rebuilt:false` 并以非零状态退出。重建报告只包含计数、状态与用量，不包含查询或知识正文。

## 可选 Compose overlay 与密钥

默认 `compose.yaml` 不挂载嵌入密钥，也不设置任何 `CALLERWIKI_EMBEDDING_*` 变量，因此仍为纯本地 BM25。

1. 在宿主机准备仅属主可读写的普通文件 `deploy/secrets/embedding_api_key`（不要提交到仓库）：

```bash
sudo chown 10001:10001 deploy/secrets/embedding_api_key
sudo chmod 0600 deploy/secrets/embedding_api_key
stat -c '%u %g %a %n' deploy/secrets/embedding_api_key
```

2. 在 `deploy/.env` 中填写部署方批准的 `CALLERWIKI_EMBEDDING_BASE_URL`、`CALLERWIKI_EMBEDDING_MODEL`、`CALLERWIKI_EMBEDDING_DIMENSIONS`，并按需显式启用三个许可开关。不要把 key 写进 `.env`。
3. 单独合并 `deploy/compose.embeddings.yaml`：

```bash
docker compose -f compose.yaml -f compose.embeddings.yaml up -d --build
```

   该 overlay 只增加嵌入环境变量和长格式 secret mount（`uid/gid=10001`、`mode=0400`，容器路径 `/run/secrets/embedding_api_key`），不改变端口发布、网络或其他 secret。
4. 可选预热与检查（容器内命令；`/data` 是现有数据卷）：

```bash
docker compose -f compose.yaml -f compose.embeddings.yaml exec callerwiki \
  node src/server.ts retrieval-status --data /data --principal admin-reviewer
docker compose -f compose.yaml -f compose.embeddings.yaml exec callerwiki \
  node src/server.ts retrieval-rebuild --data /data --principal admin-reviewer
```

   真实部署中的主体与访问范围以部署方配置为准；`--principal` 只对应仓库内置的合成/演示身份层。
5. 回滚：先设置 `CALLERWIKI_EMBEDDING_EGRESS_ENABLED=0` 或移除 overlay 并重启，检索立即回退 BM25；加密缓存与密钥文件留在数据卷中，不影响既有知识、认证或 MCP。需要彻底清理时，停服后只删除 `<data-dir>/.callerwiki-state/retrievalVectors/` 与可选的缓存 key（确认路径后再操作）。

仓库没有执行真实 Docker 或真实供应商连通性验证；部署方应在隔离环境确认端点解析、TLS、密钥文件权限、计费预算与真实召回质量。

## 测试覆盖

离线测试使用本地确定性 fixture，不需要外部模型服务：

- `tests/search-bm25.test.ts`：NFKC、中文二元组、技术标识符与数字、TF/DF/IDF、长度归一化、精确 key/短语和确定性排序。
- `tests/embeddings.test.ts`：端点策略、密钥文件、权限开关、批次、索引重排、畸形响应、重定向、超时、预算、密钥阻断、加密缓存、篡改和版本失效。
- `tests/hybrid-retrieval.test.ts`：loopback `/embeddings` 端到端，精确 key、RRF、向量专用释义、查询缓存、过滤、出站内容检查、stale/撤回/竞态/模型变更和明确回退。
- `tests/hybrid-cli.test.ts`：`retrieval-status`、`retrieval-rebuild`、`search` 的 top K、hybrid 与显式 BM25。
- `tests/retrieval-threshold.test.ts`：合成阈值评估与设置回退。
- `tests/hybrid-deploy.test.ts`：Compose overlay、占位符、默认关闭和独立 secret 规则。
- 既有 20 道标注查询以及认证、MCP、备份、HTTP 边界与 UI 静态测试继续运行。

运行示例：

```powershell
node --test --experimental-test-isolation=none tests/search-bm25.test.ts tests/embeddings.test.ts tests/hybrid-retrieval.test.ts tests/hybrid-cli.test.ts tests/retrieval-threshold.test.ts tests/hybrid-deploy.test.ts tests/queries.test.ts
npm test
```

`npm test` 中可选的外部编译器测试在未提供 `compiler-runtime` 或 `CALLERWIKI_COMPILER_CLI_PATH` 时按预期跳过；其余核心与混合检索测试完全离线运行。
