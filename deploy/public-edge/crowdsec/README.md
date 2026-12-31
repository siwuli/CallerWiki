# CrowdSec 示例（通用模板，本仓库未安装或运行）

本仓库没有安装 CrowdSec、调用其 hub 或连接任何主机。下面的示例是公网 VPS 的分阶段可选部署方案。

1. 在真实环境中构建带 Caddy 日志采集的 CrowdSec 引擎；这需要运维人员显式下载对应软件包或 hub 集合：

   ```bash
   cscli collections install crowdsecurity/caddy
   ```

2. 将 `acquis.yaml.example` 复制到 CrowdSec acquisition 目录；只有 Caddy 的日志路径不同时才调整对应路径。`Caddyfile.example` 会把 JSON 日志写入 `/var/log/caddy/*-access.log`，并保留 Caddy 默认对 `Authorization`、`Cookie`、`Set-Cookie` 和 `Proxy-Authorization` 的脱敏。**不要**启用 `log_credentials`。

3. 在宿主机防火墙执行处置，而不是再发布一个公网服务。例如安装适用于 nftables 的 CrowdSec firewall/bouncer 组件。请记住 CallerWiki 自身也有应用层的每账户和每客户端限速；CrowdSec 是额外的网络滥用防护层，不是替代品。

4. CrowdSec 管理与 API、指标端口只绑定回环地址；如需远程管理则置于运维 VPN 之后，并在已批准变更中显式放行网站和管理端 IP。

## 真实环境测试计划

- 确认可疑请求出现在 CrowdSec 决策列表中，且对应的 Caddy 源日志只包含脱敏后的凭据。
- 确认被封禁来源无法访问 Caddy，同时其他来源与运维 allowlist 仍可访问。
- 确认 bouncer 不会阻断 Caddy 的回环健康检查或本地 FRP 连接。
- 应用防火墙策略后，从私有主机运行应用自身的 FNS 状态、列表和协议探测，并使用原生 Obsidian Android/桌面客户端通过 HTTPS/WSS 验证。
- 确认 `/api/user/login`、`/api/user/change_password`、`/api/user/register`、`/api/admin/*`、`/api/token*`、`/api/share*`、`/api/mcp*` 以及直接访问 `:8787`/`:19000` 从公网不可达。

命令和软件包版本必须与实际安装的 CrowdSec 发布版本核对；本仓库不会发起真实网络调用。
