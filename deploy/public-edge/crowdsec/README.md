# CrowdSec example (generic, not installed or run here)

This task did **not** install CrowdSec, call its hub, or contact any host.
The examples below are a staged deployment option for the public VPS.

1. Build a CrowdSec engine with the Caddy log collection in the real
   environment (this requires an explicit package/hub download by the operator):

   ```bash
   cscli collections install crowdsecurity/caddy
   ```

2. Copy `acquis.yaml.example` into the CrowdSec acquisition directory and
   adjust only the log paths if the Caddy service writes elsewhere. The
   `Caddyfile.example` logs JSON to `/var/log/caddy/*-access.log` and leaves
   Caddy's default redaction of `Authorization`, `Cookie`, `Set-Cookie` and
   `Proxy-Authorization` enabled. Do **not** enable `log_credentials`.

3. Enforce decisions at the host firewall, not by publishing another public
   service. For example, install the CrowdSec firewall/bouncer component for
   nftables. Remember that CallerWiki also has application-level per-account and
   per-client limits; CrowdSec is an additional network-abuse layer, not a
   replacement.

4. Keep the CrowdSec management/API and metrics ports loopback-only, place
   them behind the operator VPN if remote administration is needed, and allow
   the website/admin IPs explicitly in the approved change.

## Test plan for the real environment

- Confirm suspicious requests appear in the CrowdSec decisions list with only
  redacted credentials in the source Caddy logs.
- Confirm a blocked source cannot reach Caddy while an unrelated source and
  the operator allowlist still can.
- Confirm the bouncer does not block Caddy's loopback health checks or local
  FRP connections.
- Run the application's native FNS status/list/protocol probe from the private
  host and a native Obsidian Android/desktop client over HTTPS/WSS after the
  firewall policy is applied.
- Confirm `/api/user/login`, `/api/user/change_password`,
  `/api/user/register`, `/api/admin/*`, `/api/token*`, `/api/share*`,
  `/api/mcp*`, and direct `:8787`/`:19000` remain unreachable from the public
  Internet.

Commands and package versions must be checked against the CrowdSec release
installed by the operator; this repository makes no live network call.
