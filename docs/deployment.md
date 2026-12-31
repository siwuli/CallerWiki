# 自托管部署手册

本手册描述在 Linux 上使用 Docker Engine 和 Compose v2 部署单主机、调用方模型架构的方式。默认栈不包含服务器端模型或 API key：连接的 MCP 客户端使用自己的模型。FNS 3.7.2 是同一私有栈中的可选权威来源。

本次候选发布中的模板和测试是经过审核的起点，不代表已经执行过真实部署。在用于重要环境之前，请在受控环境中验证镜像、代理、FNS 版本、凭据和备份流程。

## 拓扑与安全默认值

| 组件 | 默认状态 | 边界 |
|---|---|---|
| `callerwiki` | `compose.yaml` | caller-only 镜像；无第三方服务端运行时依赖，无编译器运行时；图谱静态资产随固定版本源码构建并提交；UID/GID 10001；只读根文件系统 |
| `fns` | 可选 `compose.fns.yaml` | 固定上游 3.7.2 镜像；独立 vault/auth；UID/GID 10001；只读根；内部网络；无默认账户、密码、vault 或 token |
| 可选编译器 | 仅外部提供 | 用户提供的运行时以只读方式挂载进服务；镜像绝不安装；要求显式出站同意 |
| 可选混合检索 | 可选 `compose.embeddings.yaml` | 默认不启用；需要部署方自行选择的 OpenAI 兼容端点和仅属主可访问的嵌入密钥；出站、已发布知识与查询许可默认全部为 0 |
| 可选持久化存储 | 可选 `compose.vault.yaml` / `compose.data-dir.yaml` | 默认 `callerwiki-data:/data` 不变；仅显式 overlay 才把 vault 或整个 `/data` 改为宿主 bind，不自动创建路径 |

- CallerWiki 发布 `127.0.0.1:8787`，FNS 发布 `127.0.0.1:19000`。两者都不得使用 `0.0.0.0`、`::`、通配 DNS 或 host networking。
- 远程访问需要经过审核的私有 TLS 反向代理或私有 VPN。设置显式 `CALLERWIKI_ALLOWED_HOSTS` 与 `CALLERWIKI_ALLOWED_ORIGINS`。只有验证可信 TLS 终止层后才设置 `CALLERWIKI_SECURE_COOKIES=1`。
- Secret 来自仅属主可访问的文件以及客户端自身环境或 secret manager。Compose 使用长格式 secret 条目，UID/GID 为 10001，容器权限为 0400。宿主机文件应为普通文件、权限 0600、属主 UID 10001，绝不能提交。
- FNS 是唯一人读可编辑的权威来源。CallerWiki 的 `/data` 卷是可恢复镜像，另含候选、审核状态、认证哈希和附件 blob，不是 FNS 备份。
- 可选编译器 CLI 不随仓库分发。运维人员提供前必须审查其上游及传递依赖许可证。参见[编译器指南](compiler-operations.md)。
- 可选混合检索 overlay 使用独立 secret 与独立许可开关，不改变默认端口或网络。配置、CLI、缓存与回滚见[混合检索指南](hybrid-retrieval.md)。
- 可选持久化位置由 `compose.vault.yaml`（仅把 Markdown/附件镜像 bind 到 `/data/vault`，命名卷仍承载 `/data` 内部状态）和 `compose.data-dir.yaml`（高级：整个 `/data` bind 到 `CALLERWIKI_DATA_DIR`）控制，默认命名卷不变；见[存储配置指南](storage-config.md)。`FNS_CONFIG_DIR`/`FNS_DATA_DIR` 保持独立。
- 文件夹浏览器和图谱不需要新增服务或环境变量。文件夹创建/删除/移动和经 CallerWiki 改写文档需要 FNS token 具备最小 `note_w`（`note_rw` + `file_r`）；仅只读同步可保持 `note_r` + `file_r`。图谱使用提交的固定版本静态资产，运行时不执行 npm、不访问 registry 或 CDN；可选预算环境变量只影响 `GET /api/graph` 的有界构图。完整说明见[文件夹浏览器](folder-explorer.md)与[交互图谱](graph.md)。

## 前提条件

- 部署主机上有 Linux Docker Engine 与 Compose v2。
- 管理主机上有 Node.js 24 或更高版本，用于渲染配置。
- 按 Apache-2.0 条款单独获取并保存在 Git 之外的 upstream FNS 3.7.2 `config/config.yaml`。
- 私有 TLS 反向代理/VPN 方案、受限 secret 存储，以及与运行时卷分离的备份目标。
- 首个测试 vault 不含真实数据。请从合成笔记开始。

## 准备栈

在 `deploy/` 下执行：

```sh
export COMPOSE_FILES="-f compose.yaml -f compose.fns.yaml"
cp .env.example .env
```

编辑 `.env`（绝不要提交）：

- 网络内 FNS 服务使用 `CALLERWIKI_FNS_URL=http://fns:9000`；
- `CALLERWIKI_FNS_VAULT=<你在 FNS 中创建的唯一生产 vault>`；
- `CALLERWIKI_ALLOWED_HOSTS=127.0.0.1:8787,localhost:8787,<private-wiki-host>`；
- `CALLERWIKI_ALLOWED_ORIGINS=http://127.0.0.1:8787,http://localhost:8787,https://<private-wiki-host>`；
- 只有在经过验证的 TLS 后才设置 `CALLERWIKI_SECURE_COOKIES=1`；
- FNS bind 路径以及如有调整的 `FNS_PUBLISHED_PORT` 必须保持显式。

只有显式选择存储 overlay 时，才需要在 `.env` 填入已预创建、绝对路径且 UID/GID 10001 可读写的专用目录；启动前在仓库根目录执行 `npm run storage:check -- --env-file deploy/.env`。缺失路径不会被 Compose 自动创建；完整示例、备份、迁移/回滚和 NAS 浏览边界见[存储配置指南](storage-config.md)。

不要把 token 或密码写入 `.env`。创建受保护目录以及可以通过可信 secret 存储填充的 secret 文件：

```sh
umask 077
install -d -m 0700 secrets fns/config fns/storage
install -m 0600 -o 10001 -g 10001 /dev/null secrets/bootstrap_password
install -m 0600 -o 10001 -g 10001 /dev/null secrets/fns_token
```

使用可信工具生成 owner 引导密码并直接写入仅属主可访问的文件；不要回显到 shell 历史、日志或聊天中。FNS service token 将在下文的一次性 FNS 引导后添加。

## 一次性引导 FNS

1. 渲染本地 FNS 配置，首次引导时启用注册并使用新生成的签名密钥。输出被 Git 忽略且可能包含签名密钥，因此保持仅属主可访问：

   ```sh
   node ../integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out ./fns/config/config.yaml \
     --registration enabled
   ```

   渲染器拒绝缺失的预期字段，并在后续运行中复用已有生成签名密钥。它绝不打印密钥。

2. 只启动 FNS 并检查回环健康状态：

   ```sh
   docker compose $COMPOSE_FILES up -d --no-deps fns
   docker compose $COMPOSE_FILES ps fns
   curl -fsS http://127.0.0.1:19000/api/health
   ```

3. 通过回环或私有管理路径使用 FNS 3.7.2 官方管理入口/API，创建隔离的自动化账户、一个生产 vault 和手动 **service token**（`issueType=2`）。不要使用登录 token。只授予目标 vault、REST client 访问以及 [FNS 指南](fns-operations.md) 所述最小权限：通常为 `note_r,file_r`，只有 CallerWiki 将编辑来源时才增加 `note_w`。不要授予管理、其他 vault 或附件写入权限。将 token 只保存在受保护的 `secrets/fns_token` 文件中。

   渲染器默认关闭 FNS Web UI 与分享端口。如果所选 FNS 版本的管理界面需要额外端口，请仅临时发布到回环或私有代理，完成引导后关闭端口并重建 FNS。绝不要公开管理界面。

4. 在保持同一签名密钥的情况下关闭注册，重建 FNS，并再次确认健康状态：

   ```sh
   node ../integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out ./fns/config/config.yaml \
     --registration disabled

   docker compose $COMPOSE_FILES up -d --no-deps --force-recreate fns
   curl -fsS http://127.0.0.1:19000/api/health
   ```

`deploy/fns/config`、`deploy/fns/storage` 和 `deploy/fns/backup` 目录被 Git 忽略。

## 初始化并启动 CallerWiki

执行一次性 owner 引导。镜像入口为 `serve`，因此该命令使用 `node` 显式覆盖入口。密码来自挂载的仅属主可访问文件，绝不打印：

```sh
docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node callerwiki \
  src/server.ts auth-bootstrap --data /data --username owner \
  --name "Wiki owner" --scopes team:alpha,team:beta,team:gamma
```

把示例 `team:*` 范围替换为你自己的范围。命令拒绝第二次创建 owner。

启动栈。如果首次就绪检查尚无成功同步状态，先运行一次同步，再检查存活与就绪：

```sh
docker compose $COMPOSE_FILES up -d --build
docker compose $COMPOSE_FILES exec callerwiki node src/server.ts fns-sync --data /data
docker compose $COMPOSE_FILES ps
curl -fsS http://127.0.0.1:8787/api/health/live
curl -fsS http://127.0.0.1:8787/api/health/ready
```

`/api/health/live` 只报告进程存活，不依赖 FNS。`/api/health/ready` 检查本地 owner 状态与最近 FNS 同步状态，不会在每次探测时连接 FNS。生产环境不要使用 `x-demo-principal` 或 `--mode demo`。

## 签发最小 token

优先使用 owner 的 Accounts and Tokens 页面。如果服务器为私有环境且需要一次性 CLI 签发，输出会且只会显示一次原始 token；请直接移入客户端 secret 存储：

```sh
docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node \
  -e CALLERWIKI_AUTH_PASSWORD_FILE=/run/secrets/bootstrap_password callerwiki \
  src/server.ts auth-token --data /data --username owner --label "MCP read" \
  --capabilities knowledge:read --scopes team:alpha
```

为作者写入（`sources:read,sources:write`）、提案（`proposals:write`）和独立审核（`proposals:review`）分别签发 token。默认是只读。不要把全部能力合并进通用 token。撤销在下一个请求生效。客户端配置见[调用方 MCP 指南](caller-mcp.md)。

## 私有访问

- CallerWiki：在已审核的反向代理上为 `https://<private-wiki-host>` 终止 TLS，并转发到 `127.0.0.1:8787`。保留外部 Host，并把该精确 host/origin 加入 allowlist。
- FNS/原生客户端：为单独的私有主机终止 TLS 并转发到 `127.0.0.1:19000`，或使用私有 VPN。原生 FNS 客户端使用自己的 FNS 账户，不使用 CallerWiki owner 或 MCP token。
- 不要把 8787 或 19000 端口直接暴露到公网 Internet。反向代理文件、DNS、防火墙规则和证书因部署而异，不包含在本仓库中。
- 如需公网 HTTPS 暴露，请遵循[公网 HTTPS 加固指南](public-https-hardening.md)，结合 `deploy/public-edge/` 中的 Caddy/FRP/CrowdSec 示例使用 `deploy/compose.public-edge.yaml`。设置规范 HTTPS origin、可信代理 CIDR、安全 Cookie 和显式 Host/Origin allowlist，然后运行 `npm run public-edge:check`。FNS 注册与管理保持私有；公网 FNS 主机只暴露经过审核的精确协议 allowlist。这里的模板仅做静态检查，未在 Docker 中运行，也不代表真实公网部署已通过验收。

## FNS 原生来源工作流

1. 在测试 vault 中使用 FNS 3.7.2 配套客户端或 API 以及隔离 FNS 账户创建合成 Markdown 文件和附件。
2. 来源文件需要稳定的 frontmatter ID、标题、类型、访问范围、`appliesTo` 和显式附件引用。避免将路径放入 `.obsidian`、`.trash`、`node_modules` 等保留工具目录。
3. 在已认证的 reviewer 会话中请求 FNS 同步，或执行：

   ```sh
   docker compose $COMPOSE_FILES exec callerwiki node src/server.ts fns-sync --data /data
   ```

4. 使用只读 MCP token 验证只返回访问范围内知识。FNS 附件写入和离线合并不提供强跨客户端修订锁，因此避免并发编辑同一附件或笔记。

本次候选发布的测试尚未执行 FNS 配套客户端行为、WebSocket/离线合并和附件冲突处理。

### 文件夹与图谱

- FNS 原生文件夹由 CallerWiki 受保护的 `/api/folders` 路由管理；空目录元数据和移动恢复日志位于 CallerWiki 数据卷的 `.callerwiki-state`，不会直接写宿主目录或占位 Markdown。非空移动不会移动附件；源前缀下存在附件、未管理子目录、隐藏/混合范围或目标碰撞时会在首次远程修改前拒绝。
- 部署时确保 FNS service token 的最小权限与预期操作一致：只读同步可用 `note_r` + `file_r`；需要经 CallerWiki 保存、创建、改名、删除或管理文件夹时增加最小 `note_w`，即 `note_rw` + `file_r`。不需要 `file_w`、WebSocket 管理面或第二个 vault，绝不把 token 或 FNS URL 暴露给浏览器。
- 图谱 API 仍是只读且按调用方 `docs:read` 或 `knowledge:read` 授权；浏览器按路由懒加载 `assets/graph.js`、`assets/graph.css` 与同源 Worker。无反代额外静态目录时也由 CallerWiki 同源提供这些资产；CSP 不使用 `unsafe-inline`、`unsafe-eval` 或 `blob:`。公网入口必须保留显式路径 allowlist 中的图谱资产与 `/api/graph`。
- 若要验证当前机器上的公开候选中合成页面，可使用 `npm run preview` 与 `scripts/folder-graph-qa.py`；该脚本只接受回环地址并写入被 Git 忽略的 `runtime/`。它不连接真实 FNS、生产账户或外部网络，不能替代本部署手册中的真实栈验收。

## 备份、验证与恢复

### 备份边界

- 停止 CallerWiki 与 FNS，或使用原子存储快照。CallerWiki 锁被持有时备份工具会拒绝；它不是热备份工具。
- CallerWiki 备份包含 `vault/`、`.callerwiki-state/`（认证哈希、候选、审核状态、来源/知识项历史、附件 blob、`folders` 空目录元数据和 `folderOperations` 移动恢复日志）以及其他敏感运行期状态。manifest 只记录相对路径、字节数和 SHA-256。备份本身也需要受限存储。若存在未完成的文件夹移动，应先继续或回滚并核对 FNS；备份与恢复语义见[备份指南](backup.md)与[文件夹浏览器](folder-explorer.md)。
- 使用可选存储 overlay 时，备份必须覆盖同一停写时点的活跃内部状态与物理 vault：vault-only 需要命名卷 `/data` 与宿主 `CALLERWIKI_VAULT_DIR`；data-dir-only 需要宿主 `CALLERWIKI_DATA_DIR`；两者同时使用则两个宿主目录都要。对容器 `/data` 运行官方备份会包含当前挂载的两个分支；只复制宿主 vault 或只备份命名卷都不完整。见[存储配置指南](storage-config.md)。
- FNS 配置与存储是独立权威：停止 FNS 后，按 FNS 自身流程保留 `fns/config`、`fns/storage`、FNS 签名密钥和受保护 service token。同时包含 `.server_uuid` 等 FNS 持久化文件；完整文件集合以上游文档为准。不要把 CallerWiki 备份当作 FNS 备份。

在栈停止后，于 `deploy/` 执行：

```sh
install -d -m 0700 -o 10001 -g 10001 backup restore
docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node \
  -v "$PWD/backup:/backup" callerwiki \
  scripts/backup.ts backup --data /data --out "/backup/callerwiki-<timestamp>"
sudo tar -C . -czf "backup/fns-<timestamp>.tgz" fns/config fns/storage
```

### 验证并恢复到隔离副本

```sh
docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node \
  -v "$PWD/backup:/backup:ro" callerwiki \
  scripts/backup.ts verify --backup "/backup/callerwiki-<timestamp>"

docker compose $COMPOSE_FILES run --rm --no-deps --entrypoint node \
  -v "$PWD/backup:/backup:ro" -v "$PWD/restore:/restore" callerwiki \
  scripts/backup.ts restore --backup "/backup/callerwiki-<timestamp>" --data /restore
```

恢复工具只写入新建或空目录，拒绝覆盖、未被验证覆盖的 manifest 条目、符号链接、路径穿越和哈希不匹配。恢复后，先启动隔离服务并运行 `fns-sync`、健康检查、owner 登录、候选/知识项检查、附件检查和只读查询，再替换现有卷。

FNS 恢复是独立操作：停止 FNS 后，把 `fns/config` 与 `fns/storage` 恢复到空目录，修正所有权为 10001:10001 并设置仅属主权限，只启动 FNS，检查健康，再通过 FNS 账户/service token 验证 vault、修订与附件。完成这些步骤后才启动 CallerWiki。

较早的 CallerWiki 备份可能包含后来已撤回的知识。恢复它不会重新发布 FNS 历史，也不得自动让已撤回知识项重新生效。请对照当前 FNS 权威来源检查恢复后的审核状态，并显式撤回应保持撤回的内容。

## 升级与回滚

1. 记录当前 Git revision、镜像 ID/digest、FNS 镜像 tag 与 digest，以及已验证备份。保留上一 caller 镜像。
2. 构建 caller-only 镜像。默认构建不得运行 npm，也不得包含编译器运行时。只有经过条款审查后，才通过挂载单独提供的运行时和 `compose.compiler.yaml` 添加服务器端编译器。
3. 启动新栈，检查 `ps`、存活/就绪、MCP `tools/list` 和最小只读查询。FNS 使用固定 tag/digest、上游迁移说明和已验证 FNS 备份单独升级；绝不原地降级数据库。
4. 失败时停止服务，恢复上一镜像和兼容数据备份，然后重新验证。不要从 `itemVersions` 重新发布已撤回知识项；保留墓碑和审计历史。

升级前先查看文件夹浏览器中的未完成操作并继续或回滚；不要带着 `recovery_required` 日志升级或切换数据根。回退后 FNS 仍是原生文件夹与 Markdown 的权威来源，旧版本可能忽略本地 `folders` 元数据；`.callerwiki-state` 的双分支备份必须与 FNS 状态从同一停写时点保留。

增减 `compose.vault.yaml` 或 `compose.data-dir.yaml` 也是数据位置变更：先停 CallerWiki，按[存储配置指南](storage-config.md)的迁移或回滚步骤把当前活跃分支复制到新目标并核对，再启动新配置。不要只移除 overlay 就直接重启，否则可能让命名卷中的旧隐藏镜像与较新的 `.callerwiki-state` 配对。

## 凭据轮换与健康状态

- 轮换 FNS service token：在 FNS 签发新的最小 token，更新仅属主可访问的 `secrets/fns_token`，重建 `callerwiki` 服务。检查就绪状态和一次合成读写，然后撤销旧 token。`secrets/bootstrap_password` 只用于一次性 owner 引导/token 签发，不是 FNS token。为 FNS 账户和 CallerWiki owner 使用不同 secret。
- 修改私有主机或 origin：只调整 `.env` 中的显式 allowlist 和 `CALLERWIKI_SECURE_COOKIES`，重建 `callerwiki`，并测试错误 Host（421）与错误 Origin（403）。绝不用通配符替换 allowlist。
- 存活端点为 `/api/health/live`，就绪端点为 `/api/health/ready`。UI 维护面板读取编译器状态；可选服务器编译器缺失时，必须继续明确显示调用方 MCP 仍可用。

```sh
export CALLERWIKI_BASE="https://<private-wiki-host>"
curl -fsS "$CALLERWIKI_BASE/api/health/ready"
curl -fsS "$CALLERWIKI_BASE/api/health"
curl -fsS "$CALLERWIKI_BASE/mcp" \
  -H "Authorization: Bearer ${CALLERWIKI_READ_TOKEN}" \
  -H "Content-Type: application/json" -H "Accept: application/json" \
  -H "MCP-Protocol-Version: 2026-07-28" \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

客户端配置见[调用方 MCP 指南](caller-mcp.md)，无秘密引用 schema 见[凭据清单指南](credential-inventory.md)。

## 可选服务器编译器

当运维人员提供已单独安装的 `llm-wiki-compiler@1.8.0` 时，源码适配器可以调用它，位置为 `compiler-runtime/node_modules/llm-wiki-compiler`。本仓库不包含 manifest、lockfile、依赖树、SDK 或编译器镜像。安装前请审查全部上游及传递依赖许可证条款。

如果维护者批准使用，请设置编译器变量与 key 文件，在版本控制之外安装 CLI，并借助可选 overlay 只读挂载运行时：

```sh
CALLERWIKI_COMPILER_RUNTIME_DIR=../compiler-runtime \
  docker compose -f compose.yaml -f compose.fns.yaml -f compose.compiler.yaml up -d --build
```

编译器 overlay 必须保持仅回环端口发布，并要求逐修订显式同意。移除 overlay 及其环境变量后，调用方工作流必须仍可使用，并显式显示编译器不可用状态。

## 未验证项与限制

- 本仓库不声称完成过真实 Docker 构建、Compose 运行时、FNS 容器运行、Linux 包安装、TLS 代理或 FNS digest 验证。部署测试为静态测试并使用合成数据。
- 私有 DNS、防火墙规则、证书管理、反向代理请求头、真实 FNS 账户/vault/service token 以及真实第三方 MCP 客户端都需要独立验证。
- FNS 配套客户端 WebSocket/离线合并和附件 last-write-wins 行为仍属于上游限制。避免并发编辑。
- 恢复的备份可能包含后来被撤回的状态；必须与当前 FNS 权威来源对账。
- 可选编译器许可证与外部运行时仍是发布决定，不是本候选发布已清理的依赖。
- 本仓库没有执行真实 FNS 3.7.2、文件夹移动/回滚故障注入、真实 Docker/Compose、TLS 代理或物理设备验证；图谱/文件夹浏览器只使用回环合成 QA，不等于生产或真实数据验收。
