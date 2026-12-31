# 可选持久化存储（vault 与 data 根）

本页补充[自托管部署手册](deployment.md)和[备份指南](backup.md)。目标只是让 Compose 持久化位置可配置：**默认仍用 `callerwiki-data` 命名卷挂载 `/data`**；需要时把 Markdown/附件镜像单独放到宿主目录，或由高级用户把整个 `/data` 放到宿主目录。不新增应用存储抽象，不改协议、UI、权限、FNS 或现有 `FNS_CONFIG_DIR`/`FNS_DATA_DIR`。

## 1. 选择与物理布局

| 显式叠加的 overlay | 容器内挂载 | 物理位置 |
|---|---|---|
| 无（默认 `compose.yaml`） | `callerwiki-data:/data` | 命名卷内同时有 `/data/vault` 和 `/data/.callerwiki-state` 等内部数据 |
| `compose.vault.yaml` | 命名卷仍在 `/data`，另加 `CALLERWIKI_VAULT_DIR -> /data/vault` | 只有 Markdown/附件镜像在宿主 vault；状态、索引、向量缓存、附件 blob、锁仍在命名卷 |
| `compose.data-dir.yaml` | `CALLERWIKI_DATA_DIR -> /data`，替换服务根挂载 | 整个数据根都在所选宿主目录；基线命名卷声明保留但不被该 overlay 挂载 |
| 同时叠加后两者 | `CALLERWIKI_DATA_DIR -> /data`，其中嵌套 `CALLERWIKI_VAULT_DIR -> /data/vault` | 内部数据在 data 根；vault 独立挂载，可在另一块盘或 NAS |

`/data/vault` 是 FNS 的 Markdown/附件镜像，不是权威源。数据库式状态（认证哈希、来源快照、候选/审核、知识历史、附件 blob/哈希索引、向量缓存及密钥）位于 `/data/.callerwiki-state`，锁位于 `/data/.callerwiki-locks`；可选编译器的工作目录 `/data/compiler-runs` 也不在 vault。**只迁移 vault 时，高频内部 I/O 保持原命名卷不变。**

## 2. 准备与启用

路径由部署者选择，必须在启动前已经存在、可绝对定位、为专用目录，并允许容器 `user: "10001:10001"` 读写。在 Linux 专用目录上可用：

```bash
sudo install -d -m 0700 -o 10001 -g 10001 <absolute-precreated-vault-dir>
sudo install -d -m 0700 -o 10001 -g 10001 <absolute-precreated-data-dir>
```

NAS 场景先完成宿主挂载，再确保该专用子目录对 UID/GID 10001 可写（或配置等效 ACL）；不要递归 `chown` 整个共享根。目录应为空或已按下一节的受控迁移流程准备。

在 `deploy/.env` 中只取消需要使用的变量（示例为占位绝对路径，替换成实际位置；不要写 `$` 变量或 `~`）：

```dotenv
# CALLERWIKI_VAULT_DIR=/srv/callerwiki/vault
# CALLERWIKI_DATA_DIR=/srv/callerwiki/data
```

`CALLERWIKI_DATA_DIR` 不得等于 `CALLERWIKI_VAULT_DIR` 或位于其内部，否则内部状态会落进本应只含镜像的目录；vault 位于 data 根内部是允许的。两个变量可同时在 `.env` 中出现，分别由相应 overlay 使用。

从仓库根目录运行不创建、不修改任何路径的前置检查（进程环境变量优先于 `.env`，与 Compose 一致）：

```bash
npm run storage:check -- --env-file deploy/.env
```

缺少变量时 Compose 的必填插值直接失败；路径不存在、不是绝对路径或目录、使用变量展开或 `~` 时预检失败。两个新 overlay 都用长格式 bind 并设置 `bind.create_host_path: false`，**不会静默创建空宿主目录**。

然后在 `deploy/` 按需叠加（不用独立 FNS 时去掉 `-f compose.fns.yaml`）：

```bash
# 只迁移 Markdown/附件镜像；内部状态仍在命名卷
docker compose -f compose.yaml -f compose.fns.yaml -f compose.vault.yaml up -d

# 高级选项：整个 /data 使用 CALLERWIKI_DATA_DIR
docker compose -f compose.yaml -f compose.fns.yaml -f compose.data-dir.yaml up -d

# 同时使用两个宿主目录（变量均需填写；overlay 顺序不改变结果）
docker compose -f compose.yaml -f compose.fns.yaml -f compose.vault.yaml -f compose.data-dir.yaml up -d
```

`FNS_CONFIG_DIR`、`FNS_DATA_DIR` 保持原有独立 bind；FNS 仍是独立权威服务，不要求与 CallerWiki 的卷或 vault 同盘。继续备份和保护 `deploy/fns/` 与 `deploy/secrets/`。

## 3. 路径、原子写入与附件边界

- 存储层仍以 `/data` 为根，未增加新的后端。文件键拒绝绝对路径、反斜杠、`.`/`..`/空段和 `.callerwiki-*` 内部状态路径；遍历镜像时跳过符号链接。Compose bind 不改变这些校验。
- 文本原子写入在**目标目录内**创建临时文件，再同目录 `rename` 到最终文件；成功或失败都不会把临时文件留在镜像或状态树。因此临时文件不会从命名卷跨挂载点改名到 vault，但仍要求所选文件系统支持同目录原子 rename。
- 附件名继续拒绝路径分隔符、`..`、NUL 和非法扩展名；未知或超限附件仍失败关闭。附件 blob、哈希索引与当前文档权限/快照引用检查仍在内部状态和应用服务中，bind vault 不会新增公开下载路径或绕过权限。

## 4. 备份与恢复

**必须从同一停写时点成对保存“活跃内部状态”和“活跃 vault”。** 对 vault-only，活跃内部状态在命名卷 `/data` 的 `.callerwiki-state`、`.callerwiki-locks` 等路径，活跃 vault 在宿主 `CALLERWIKI_VAULT_DIR`；物理快照工具要分别覆盖这两处。对 data-dir-only，要备份完整 `CALLERWIKI_DATA_DIR`；同时叠加时两个宿主目录都要在同一时点备份。FNS 的 `config`/`storage` 始终另行备份，CallerWiki 备份不能替代权威 FNS 备份。

推荐的逻辑备份仍由官方工具完成：停止 CallerWiki 后对容器内 `/data` 运行 `scripts/backup.ts backup`。在 vault overlay 下，`/data` 同时呈现命名卷内部状态和物理 vault 子挂载，因此一个带 SHA-256 清单的备份会覆盖两个活跃分支；先把备份目录预建为 UID/GID 10001 可写，且不能位于数据目录内：

```bash
cd <checkout>/deploy
export CALLERWIKI_COMPOSE="-f compose.yaml -f compose.fns.yaml -f compose.vault.yaml"
docker compose $CALLERWIKI_COMPOSE stop callerwiki
sudo install -d -m 0700 -o 10001 -g 10001 <absolute-backup-dir>
docker compose $CALLERWIKI_COMPOSE run --rm --no-deps --entrypoint node \
  -v "<absolute-backup-dir>:/backup" callerwiki \
  scripts/backup.ts backup --data /data --out "/backup/callerwiki-<timestamp>"
```

之后用同一 Compose 变量执行 `scripts/backup.ts verify --backup /backup/callerwiki-<timestamp>`，并只在空目录演练恢复。若使用存储层快照或单独拷贝命名卷和物理 vault，必须在同一停写时点完成并记录同一备份编号；恢复时也不能混用不同时点的状态和 vault。

只备份宿主 vault 会丢失账户哈希、候选/审核、知识历史和附件 blob；只备份命名卷会丢失当前活跃的宿主 vault。备份含原始资料与认证状态，按敏感数据限制访问。

## 5. 只迁移 vault、验证与回滚

以下流程以“已有默认命名卷部署，只把 vault 迁到宿主目录”为例；先完成第 4 节已验证的迁移前备份，并预先创建空 vault 目录（UID/GID 10001）。

1. **停止旧 CallerWiki 并保留完整回滚点**。用**尚未追加 vault overlay** 的 Compose 停止 CallerWiki，并用该 base Compose 对 `/data` 执行第 4 节相同的备份和验证（此时 `/data/vault` 与内部状态都在旧命名卷内）。FNS 可继续作为权威服务；要做一致的 FNS 备份时另停 FNS。
2. **从命名卷复制镜像到宿主目录**。一次性容器仍使用 base Compose，因此 `/data/vault` 来自命名卷；宿主目录只允许为空：

```bash
export CALLERWIKI_COMPOSE="-f compose.yaml -f compose.fns.yaml"
docker compose $CALLERWIKI_COMPOSE run --rm --no-deps \
  -v "<absolute-precreated-vault-dir>:/vault" --entrypoint sh callerwiki \
  -c 'test -z "$(ls -A /vault)" && cp -a /data/vault/. /vault/'
```

3. **核对副本**。在同一 base 容器中比较两棵树；有差异就停止，不要启动 overlay：

```bash
docker compose $CALLERWIKI_COMPOSE run --rm --no-deps \
  -v "<absolute-precreated-vault-dir>:/vault:ro" --entrypoint sh callerwiki \
  -c 'diff -r /data/vault /vault'
```

若镜像内没有 `diff`，用 Node 或主机侧只读挂载对两棵树生成文件列表和 SHA-256 清单再比较，结果必须一致。

4. **用预检后的配置启动 vault overlay**，确认 `/data/.callerwiki-state`、`/data/.callerwiki-locks` 仍存在，`/api/health/ready` 返回 200，再验证笔记、附件哈希和一次只读 MCP 查询。此时命名卷里旧的 `/data/vault` 只是被嵌套挂载遮住的迁移前镜像，不能单独与较新的 `.callerwiki-state` 配套；回滚按下一步把当前 vault 复制回去。
5. **运行后的回滚**。先停止 CallerWiki。若保留迁移后的新状态，使用 base Compose 的同一命名卷，把**当前**宿主 vault 覆盖复制回 `/data/vault`，然后仅用 base Compose 启动：

```bash
export CALLERWIKI_COMPOSE="-f compose.yaml -f compose.fns.yaml -f compose.vault.yaml"
docker compose $CALLERWIKI_COMPOSE stop callerwiki
docker compose -f compose.yaml -f compose.fns.yaml run --rm --no-deps \
  -v "<absolute-precreated-vault-dir>:/vault:ro" --entrypoint sh callerwiki \
  -c 'rm -rf /data/vault && mkdir -p /data/vault && cp -a /vault/. /data/vault/'
docker compose -f compose.yaml -f compose.fns.yaml up -d callerwiki
```

**不要只删掉 `-f compose.vault.yaml` 就直接重启**：命名卷里的旧隐藏镜像可能与迁移后更新过的 `.callerwiki-state` 不匹配。若要回到迁移时的精确状态，应把已验证的迁移前备份恢复进新的命名卷，而不是混用旧镜像与现状态；迁移后的 CallerWiki 变更会按备份时点丢弃，恢复后重新从 FNS 同步并复核审核或撤回状态。

data-dir-only 回滚同理：停止 CallerWiki，用 base Compose 一次性容器把当前 `CALLERWIKI_DATA_DIR` 完整复制回命名卷 `/data`（先清空目标挂载内容），再启动 base。同时使用两种 overlay 时，先把当前活跃 data 根复制回命名卷，再用当前活跃 vault 覆盖 `/data/vault`。**任何 overlay 增减都先停服务并把当前活跃分支迁回新目标，再启动；不要让旧隐藏目录重新暴露。**

## 6. 只读 NAS 浏览与编辑边界

宿主挂载必须让 CallerWiki 的 UID/GID 10001 可写；面向人的 NAS/SMB/NFS 共享可以另设为只读，用于浏览或下载。**只读浏览不等于可编辑镜像**：

- FNS 是唯一权威源；作者经 Wiki 授权页面、调用方 MCP 或带自己账号的 FNS/Obsidian 编辑。直接改 NAS 上的 Markdown/附件不会提交 FNS revision，不会更新 CallerWiki 快照、审核状态或知识时效，下一次成功 FNS 同步会覆盖镜像，并可能被应用判为 `SOURCE_DRIFT` 拒绝覆盖。
- NAS 文件权限只控制直接文件访问，**不能替代** CallerWiki 的账户、dataScopes、capability、当前文档权限、隔离候选和撤回过滤。能读整个 vault 共享的人能看到全部镜像；只应向确实可读整库的人开放只读共享。
- 发布知识仍按 FNS 同步、revision、人工审核和 stale/source-missing 语义判断新鲜度；浏览镜像文件的时间或直接改动文件不会让知识“变新”。

## 7. 离线验证

离线验证不运行 Docker、Compose Engine、真实 NAS 或生产数据。仓库测试覆盖：默认 named volume 未被替换；vault/data-dir overlay 的目标与合并结果（按 Compose 的目标路径键规则模拟）；必填变量、`create_host_path: false`；路径预检的真实文件系统集成（存在、绝对路径、目录、重叠、环境变量优先、失败不创建）；存储层 vault/内部状态分离、原子写无残留、路径与附件名穿越拒绝；以及公开边缘策略扫描仍通过。真实 bind 挂载、UID/GID 权限、NAS 文件系统原子 rename 和整套迁移或回滚命令仍应由部署方在隔离 Linux 环境验证并记录结果。
