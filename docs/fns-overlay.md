# 可选 FNS 3.7.2 Compose Overlay

`deploy/compose.fns.yaml` overlay 会把独立管理的 `haierkeys/fast-note-sync-service` 3.7.2 容器加入仅回环访问的 CallerWiki 栈。它是可选组件；基础 caller-only Compose 栈和调用方 MCP 工作流都不依赖它。

FNS 项目采用 Apache-2.0 许可证，不内嵌在本仓库中。请审查上游源码和许可证，然后自行提供上游配置。参见[集成说明](../integration/fns/README.md)。

## 前提条件

- 带 Docker Engine 和 Compose v2 的 Linux 主机。
- 宿主机上有 Node.js 24 或更高版本，用于运行配置渲染器。
- 存放在 Git 之外的上游 FNS 3.7.2 `config/config.yaml`。
- 如需要从回环之外访问，准备私有 TLS 反向代理或 VPN。
- 测试 vault 中不含真实笔记。

overlay 将 FNS 镜像 tag 固定为 `3.7.2`。它没有固定镜像 digest，因为 digest 选择属于部署方决定；在敏感环境中使用镜像前，请记录并验证 digest。

## 准备目录与 secret

在 `deploy/` 下执行：

```sh
umask 077
install -d -m 0700 secrets fns/config fns/storage
```

容器示例以 UID/GID 10001 运行，并要求为 FNS service token 提供仅属主可访问的 secret 文件。请通过你的 secret 管理流程创建该文件，不要把值回显到 shell 历史、日志或仓库中。宿主机文件权限应为 0600，且 UID 10001 可读。

将 `.env.example` 复制为 `.env`，至少调整：

- `CALLERWIKI_FNS_URL=http://fns:9000`
- `CALLERWIKI_FNS_VAULT=<你在 FNS 中创建的唯一 vault>`
- `CALLERWIKI_ALLOWED_HOSTS` 与 `CALLERWIKI_ALLOWED_ORIGINS`，填写你实际使用的私有主机名
- 只有在可信 TLS 终止层经过验证后才设置 `CALLERWIKI_SECURE_COOKIES=1`

不要把 FNS token 或 owner 密码写入 `.env`。

## 一次性引导 FNS

1. 渲染带有新生成签名密钥的确定性本地配置。输出路径放在被 Git 忽略的 `deploy/fns/config/` 下：

   ```sh
   node ../integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out ./fns/config/config.yaml \
     --registration enabled
   ```

   渲染器拒绝未知上游字段，并在缺少必填字段时失败。后续运行会复用已有生成签名密钥，绝不打印密钥。

2. 只启动 FNS 并检查其回环健康端点：

   ```sh
   docker compose -f compose.yaml -f compose.fns.yaml up -d --no-deps fns
   docker compose -f compose.yaml -f compose.fns.yaml ps fns
   curl -fsS http://127.0.0.1:19000/api/health
   ```

3. 通过回环或私有路径使用 FNS 3.7.2 管理界面，创建专用自动化账户、一个生产 vault 和手动 service token。不要使用登录 token。只授予目标 vault 和 [FNS 指南](fns-operations.md) 所述最小读写权限。将 token 保存到受保护的 secret 文件，供 `CALLERWIKI_FNS_TOKEN_FILE` 读取。

   如果所选 FNS 版本的管理界面需要额外端口，请仅临时发布到回环或私有代理，完成引导后关闭端口并重建 FNS。绝不要公开管理界面。

4. 在保留生成签名密钥的情况下关闭注册，然后只重建 FNS：

   ```sh
   node ../integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out ./fns/config/config.yaml \
     --registration disabled
   docker compose -f compose.yaml -f compose.fns.yaml up -d --no-deps --force-recreate fns
   curl -fsS http://127.0.0.1:19000/api/health
   ```

## 启动栈

先使用引导命令和 secret 文件初始化一次 CallerWiki owner，然后启动 caller-only 容器与 FNS：

```sh
docker compose -f compose.yaml -f compose.fns.yaml run --rm --no-deps \
  --entrypoint node callerwiki src/server.ts auth-bootstrap \
  --data /data --username owner --name "Wiki owner" \
  --scopes team:alpha,team:beta,team:gamma

docker compose -f compose.yaml -f compose.fns.yaml up -d --build
curl -fsS http://127.0.0.1:8787/api/health/ready
```

`team:*` 只是示例，应替换为你自己的访问范围。已有 owner 后，`auth-bootstrap` 会拒绝再次执行。就绪状态要求 owner 已初始化且首次 FNS 同步成功。

## 网络与安全边界

- FNS 只发布到宿主机回环地址（`127.0.0.1:19000`）；应用只发布到宿主机回环地址（`127.0.0.1:8787`）。不要把任一服务绑定到通配地址，也不要使用 host networking。
- FNS overlay 使用独立内部网络。FNS 没有公网网络，也没有出站 Internet 路径。
- FNS 数据和配置目录是属主为 UID 10001 的宿主机 bind mount，并被 Git 忽略。请与 CallerWiki 状态分开备份。
- FNS 容器以只读根文件系统、移除 capabilities 和 no-new-privileges 策略运行。只有上游服务和私有代理应能访问其端口。
- 真实 FNS 容器、TLS 反向代理、配套客户端、WebSocket 同步、附件恢复和 digest 固定仍需运维人员验证；仓库测试只检查配置和合成 fixture。

token 与同步规则参见 [FNS 集成指南](fns-operations.md)。
