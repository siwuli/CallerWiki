# 可选 FNS 集成 Fixture

本目录提供一个可选的本地开发环境，用于针对独立的 FNS 3.7.2 实例验证适配器。默认 caller-only 工作流不需要它，它也不是生产运行手册。

## 上游边界

该 fixture 引用固定到 `3.7.2` 标签的 `haierkeys/fast-note-sync-service`，但不内嵌该项目源码。上游仓库采用 Apache-2.0 许可证。获取或运行前请审查上游源码和许可证：

- https://github.com/haierkeys/fast-note-sync-service/tree/3.7.2
- https://github.com/haierkeys/fast-note-sync-service/blob/3.7.2/LICENSE

可选编译器属于另一项独立集成，不在此处安装。

## 本地设置

1. 获取上游 3.7.2 源码及其 `config/config.yaml`，放到你控制且不在版本控制中的目录。
2. 使用新生成的签名密钥渲染本地配置。输出可能包含生成的签名密钥，因此请保持未跟踪且仅属主可读：

   ```sh
   node integration/fns/render-config.mjs \
     --upstream <path-to-upstream-config.yaml> \
     --out integration/fns/runtime/fns/config/config.yaml \
     --registration enabled
   ```

   一次性引导完成后使用 `--registration disabled`。渲染器会复用现有生成密钥；若缺少预期的上游字段则以错误退出。

3. 仅启动隔离的 FNS 服务：

   ```sh
   docker compose -f integration/fns/compose.yaml up -d
   docker compose -f integration/fns/compose.yaml ps
   curl -fsS http://127.0.0.1:19000/api/health
   ```

4. 仅通过回环或私有管理路径使用上游 FNS 接口创建隔离 vault 和手动 service token，并授予 [FNS 指南](../../docs/fns-operations.md) 所述最小权限。绝不把登录 token 当作 service token，也不要把 token 放入本仓库。
5. 将本地 `CALLERWIKI_FNS_URL` 指向 `http://127.0.0.1:19000`，设置 `CALLERWIKI_FNS_VAULT`，并通过 `CALLERWIKI_FNS_TOKEN` 或 `CALLERWIKI_FNS_TOKEN_FILE` 提供 token。任何写入前先运行只读 smoke 检查：

   ```sh
   npm run fns:read
   ```

## 边界

- 仅使用合成笔记。不要将此 fixture 连接到真实笔记、账户、vault 或生产 FNS 数据。
- FNS 只发布到宿主机回环地址。不要把绑定地址改为通配地址，也不要添加 host networking。
- 本仓库自动检查不覆盖 FNS 配套客户端和 WebSocket 同步。FNS 附件写入仍为 last-write-wins；不要让多个客户端并发编辑同一附件或笔记。
- `integration/fns/runtime/` 下创建的运行期数据已被 Git 忽略，不得提交。
