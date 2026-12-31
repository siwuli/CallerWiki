# 备份、验证与恢复

CallerWiki 提供用于自身数据目录的离线备份工具。它不执行在线热备份，也不是独立 FNS 权威来源的备份。如果需要持续运行，请同时使用存储层一致快照。

## 覆盖范围

数据目录包含 `vault/` 与 `.callerwiki-state/`。备份包含同步镜像、不可变快照、候选、审核状态、认证哈希、来源/知识项历史、受保护附件 blob、`folders` 空目录元数据和 `folderOperations` 文件夹移动恢复日志。即使不会主动保存原始 token，备份仍可能包含敏感内容和认证记录。请以保护运行数据卷同等的谨慎程度保护备份。

使用可选存储 overlay 时，活跃 vault 与内部状态可能位于不同物理位置；必须从同一停写时点成对备份，避免只备份其中一个分支。配置布局与迁移步骤见[存储配置指南](storage-config.md)。

FNS 配置、签名密钥、其来源 vault、数据库和附件权威必须由 FNS 运维人员单独备份。恢复 CallerWiki 不会恢复 FNS，CallerWiki 镜像也不是权威 FNS 备份。

若存在未完成的文件夹移动，镜像中的 `folderOperations` 恢复日志和 FNS 当前状态必须视为同一停写时点的一致集合。备份前应先通过界面继续或回滚未完成操作；若必须连同 `recovery_required` 日志一起恢复，应在允许新改动前先完成恢复，并核对 FNS 原生目录与文档路径。FNS 文件夹和 Markdown 的权威恢复仍由 FNS 自身备份负责。

## 命令

备份前请停止 CallerWiki，或确保存在一致的存储快照。工具会拒绝带有活动锁的数据目录。请选择新建或为空、且不与数据目录重叠的输出目录。

```sh
node scripts/backup.ts backup --data <data-dir> --out <new-backup-dir>
node scripts/backup.ts verify --backup <backup-dir>
node scripts/backup.ts restore --backup <backup-dir> --data <new-restore-dir>
```

`backup` 会写入 `manifest.json`，其中包含格式版本、创建时间、相对路径、字节数和每个文件的 SHA-256。运行期锁文件和 `*.tmp` 文件不包含在内。符号链接和不支持的条目类型会导致失败，而不是产生不完整备份。

`verify` 校验 manifest 结构、相对路径、计数、大小和每个文件哈希。它会拒绝路径穿越、绝对路径、重复条目、缺失文件和多余文件。`restore` 会先验证备份，然后只写入新建或空的目标目录，并再次检查恢复后的内容。它绝不会覆盖已有数据目录。

## 恢复演练

1. 停止 CallerWiki，并把当前数据卷保留为回滚点。
2. 恢复到隔离的空目录。
3. 使用只读 FNS 同步、服务健康检查、owner 登录和关键只读查询验证恢复后的目录。
4. 只有上述检查成功后，才切换生产数据卷。在新卷被接受之前保留旧卷。

较早的 CallerWiki 备份可能包含当时已发布、后来已撤回的知识。恢复备份不会恢复 FNS 历史，也不能视为允许重新发布已撤回声明。服务该恢复数据前，请检查恢复后的审核状态并与当前 FNS 权威来源对账。保留知识项版本和墓碑用于审计，不要从历史版本复活已撤回声明。

## 验证限制

自动化测试覆盖 manifest 生成、哈希校验、重叠与路径穿越拒绝、符号链接处理和恢复到隔离目录。它们不证明与真实 Docker 卷、FNS 存储、FNS 管理的附件或完整灾备演练兼容。

独立 FNS 权威边界参见 [FNS 指南](fns-operations.md)。
