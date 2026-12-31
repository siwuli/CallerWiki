# 无秘密凭据清单

运维人员可能需要一份机器可读的主机及其所需 secret 引用列表。凭据清单只记录**位置和名称**：绝不保存密码、token、私钥、Bearer 请求头或密码管理器条目的内容。

这是一个离线 schema 校验器。它不读取 SSH 配置、不打开网络连接、不解析 secret，也不执行部署。

## 文件

- `deploy/credential-inventory.example.json`：包含占位 alias 与引用的合成模板。
- `src/credential-inventory.ts`：校验严格 schema。
- `scripts/check-credential-inventory.ts`：离线 CLI。

真实清单应保存在仓库之外，例如权限为 0600 的 `~/.config/callerwiki/credential-inventory.private.json`，或团队的 secret manager。忽略规则会排除 `deploy/credential-inventory.private.json` 和 `*.private.json`。

## 结构

```json
{
  "schemaVersion": 1,
  "description": "Synthetic template only.",
  "hosts": [
    {
      "id": "wiki-prod",
      "role": "callerwiki-and-fns",
      "sshAlias": "synthetic-ssh-alias",
      "sshAliasSource": "operator-ssh-config",
      "workspacePathEnv": "CALLERWIKI_DEPLOY_DIR",
      "secretRefs": {
        "fnsServiceToken": {
          "kind": "docker-secret-file",
          "ref": "secrets/fns_token"
        },
        "readClientBearer": {
          "kind": "client-env",
          "ref": "CALLERWIKI_READ_TOKEN"
        }
      }
    }
  ]
}
```

- `id` 是短小写 slug。
- `role` 只能是 `callerwiki-runtime`、`fns-authority`、`callerwiki-and-fns` 或 `operator-workstation`。
- `sshAlias` 是由你的 SSH 配置或自动化工具提供的裸 alias。它不是 `user@host` 目标、URL、端口、私钥路径或 shell 命令。
- `sshAliasSource` 当前只能为 `operator-ssh-config`，表明 alias 来自运维人员控制的 alias 列表。
- `workspacePathEnv` 保存的是包含部署目录的环境变量**名称**，不是目录路径本身。
- `secretRefs` 把引用名称映射到 `{ "kind", "ref" }`。支持的 kind 只有：

| Kind | 引用形式 | 示例引用 |
|---|---|---|
| `docker-secret-file` | `secrets/` 下受限制的相对路径 | `secrets/fns_token` |
| `client-env` | 大写环境变量名 | `CALLERWIKI_READ_TOKEN` |
| `password-manager-ref` | `provider:path`，不得是 URL 形式或路径穿越 | `vault:callerwiki/fns-token` |
| `systemd-credential` | systemd credential 名称 | `callerwiki-fns-token` |
| `client-config-ref` | `mcp-client/<safe-name>` | `mcp-client/callerwiki-read` |

引用不能包含空白、换行、`Bearer`、`..`、绝对路径或 `REPLACE_` 占位符。校验错误只指出字段或结构，不回显提交值。

## 用法

1. 使用自己的 SSH 配置或自动化工具确认目标 alias。把当前 alias 列表放入临时环境变量，不要放入密码或密钥材料：

   ```sh
   export CALLERWIKI_KNOWN_SSH_ALIASES="<current-alias-one>,<current-alias-two>"
   ```

2. 将模板复制到仓库外的私有文件，并替换占位 alias 和引用。只保留引用，绝不保留值。
3. 校验结构。提供 alias 列表还会验证每个 alias 是否仍然有效：

   ```sh
   node scripts/check-credential-inventory.ts \
     --file ~/.config/callerwiki/credential-inventory.private.json \
     --known-ssh-aliases "$CALLERWIKI_KNOWN_SSH_ALIASES"
   ```

   如果只校验结构，可省略 `--known-ssh-aliases`。命令只报告有效性、schema 版本、主机 ID/角色、引用计数和是否校验了 alias 列表，不打印 alias、引用、值或主机连接。

4. 仅在运行时通过可信 provider 解析值：`docker-secret-file` 使用 secret 文件，`client-env` 使用客户端环境，`password-manager-ref` 使用支持的密码管理器，`systemd-credential` 使用 systemd credential，`client-config-ref` 使用对应的客户端配置机制。绝不要把解析后的值写回清单。

## 明确非目标

- 不连接 SSH、不检查可达性、不读取配置、不访问私钥。
- 不接受内联凭据、未知字段、原始目标、绝对 secret 文件路径、Cookie 或携带用户信息的 URL。
- 不自动部署、分发 secret 或批准变更。清单只作为面向运维人员的引用映射。
