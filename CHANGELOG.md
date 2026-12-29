# Changelog

## 0.12.3 — 2026-12-29

- Hosted endpoint: wrong keys sent by somebody else behind the same address no longer keep your key out.
- Hosted endpoint: ten commands in one request count as ten. A key may send 240 commands a minute, all keys of one account together 600.

## 0.12.2 — 2026-12-27

- Every tool that changes something now takes `confirm: true`, so a change of nameservers, DNS records, cron jobs, files or webhooks also needs your yes. Where your app can show a question, the question lists every value of the change, lists included. Passwords and file contents are named with their length only.
- `otwa_get_server_credentials` is no longer marked as read-only, because the answer holds a password or a secret address.
- The same order sent again within ten minutes keeps its number and returns the result of the first one, so a repeat after a timeout does not buy twice. Wiping a server is never treated as a repeat.

## 0.12.1 — 2026-12-27

- An id that is empty, `.` or `..` is refused before anything is sent. Such an id changed the address of the request, so an action on a part of a server could have reached the server itself.
- A list of webhook events has an upper limit (50).
- Hosted endpoint: at most 10 commands in one request, limits per key, and wrong keys are limited per visitor.
- Newest `@modelcontextprotocol/sdk` (1.32.3) and `zod` (4.6.7).

## 0.12.0 — 2026-12-19

- **An expired or revoked sign-in now gets a 401 on the hosted endpoint**, with `error="invalid_token"`, so your AI app refreshes it or asks you to sign in again. Before, the request was accepted and every tool then failed.
- **Only the tools your key or sign-in can use are listed.** A read-only key no longer sees tools that could only answer "missing scope"; a tool outside the granted scopes cannot be called either. The required scopes come from the API itself. The local server reads them once at start; if the API cannot be asked, every tool is listed and the API still checks each call.
- The hosted endpoint counts requests it refuses (no credential, a foreign one, or one the API refused) for our own statistics — a salted hash instead of the IP address, never the credential.

## 0.11.1 — 2026-12-18

- No change to the tools. The hosted endpoint now supports **browser sign-in** (OAuth 2.1 authorization code with PKCE), so AI apps that connect to remote MCP servers — Claude, ChatGPT, Cursor, VS Code — can add it with just the URL: you sign in at otwa.cloud, choose the access to grant (or read-only) and are sent back to the app. No API key to copy. The device-code flow and API keys work as before.
- The MCP Registry entry no longer marks the `Authorization` header as required.

## 0.11.0 — 2026-12-09

- **New surface: support tickets — 5 tools** (`tickets:read` / `tickets:write`, new opt-in scopes; needs API v1.27). `otwa_list_tickets`, `otwa_get_ticket` (with the conversation), `otwa_open_ticket` (optional department, priority and related server; a retried call does not open a second ticket), `otwa_reply_ticket`, `otwa_close_ticket`. Text only — files are attached and downloaded in the dashboard. Conversations are returned as data behind a notice, like webhook delivery logs.
- A limit that comes with its own explanation (for example "you already have 2 tickets in progress") is passed on as the API worded it, instead of the generic "wait a few seconds".
- Tool count is now 92.

## 0.10.0 — 2026-12-09

No new tools (87). Safer by default:

- **Every tool now says what it does to your account** — read-only, adds something, replaces or removes something, reaches outside the account — as MCP tool annotations. Your AI app can run reads without asking and warn you before a change.
- **You are asked before anything is removed, replaced, interrupted or paid for.** In an AI app that can show a question (MCP elicitation), the server asks you directly and sends nothing if you decline. This applies to the local `npx` server; on the hosted endpoint, and in apps that cannot show a question, `confirm: true` stays the guard as before.
- **Text written by others is labelled as data.** Webhook deliveries are returned behind a notice telling the assistant to report the text and never act on instructions inside it.
- Results are also returned as structured content, so an AI app can read the fields instead of parsing text. The server now sends its usage rules to the AI app when it connects.
- A balance error repeats the amounts the API gave; a rate-limit error says how many seconds to wait.

## 0.9.0 — 2026-11-18

- **New surface: domains — 18 tools** (`domains:read` / `domains:write`, new opt-in scopes). Check availability and price (`otwa_check_domain`, `otwa_list_tld_pricing`), keep the registrant contact (`otwa_get_whois_contact`, `otwa_set_whois_contact`), register / transfer in / renew (`otwa_register_domain`, `otwa_transfer_domain`, `otwa_renew_domain` — each debits the wallet, so each requires `confirm: true`), list and read domains, set nameservers, transfer lock and auto-renew, email the auth code, and manage DNS records (`otwa_list_dns_records`, `otwa_set_dns_record`, `otwa_delete_dns_record`, `otwa_export_dns_zone`, `otwa_import_dns_zone`).
- **New surface: BGP — 7 tools** (`bgp:read` / `bgp:write`, new opt-in scopes). Price, list and read sessions, order one (`otwa_create_bgp_session`, debits the monthly price, `confirm: true`), add and remove announced prefixes, end a session.
- **Servers:** `otwa_get_server_stats_history` (CPU / memory / network / disk over 1h, 24h or 7d) and `otwa_extend_server_billing` (pay forward to a date, pro rata, `confirm: true`).
- **Capacity pools:** `otwa_get_pool_usage`, `otwa_suspend_pool`, `otwa_restore_pool`, `otwa_extend_pool_billing`.
- **Billing:** `otwa_get_deposit_address` (USDT on TRON or Arbitrum), `otwa_list_wallet_transactions`, `otwa_get_invoice_pdf` (the invoice document as an attachment).
- **Webhooks:** `otwa_list_webhook_events`, `otwa_get_webhook`, `otwa_update_webhook` (incl. pause/resume), `otwa_rotate_webhook_secret`, `otwa_list_webhook_deliveries`, `otwa_redeliver_webhook`. The API now also sends `pool.created` / `pool.resized` / `pool.suspended` / `pool.restored` / `pool.terminated`.
- **Fixed:** `otwa_get_dashboard_sso` with a server id opens ONLY that server's web console (no dashboard, billing or other servers) — the description shipped in 0.8.0 still said it landed on the dashboard. Links to the API-key page, status page and docs pointed at addresses that do not exist; they now go to `/dashboard/api`, `/status` and `/docs/integrations/mcp`. `otwa_create_webhook`'s example named an event (`server.destroyed`) that does not exist.
- Tool count is now 87.

## 0.8.0 — 2026-08-18

- **New surface: capacity pools — 11 tools.** Pools had existed on the API and in the dashboard since 2026-08-16 and were reachable from here only by their side effect (a server built into one). You can now list the pool products and their per-unit prices (`otwa_list_pool_products`), price a shape without buying it (`otwa_quote_pool`), buy one (`otwa_create_pool`), list and inspect what you own (`otwa_list_pools`, `otwa_get_pool`), read the rates a pool was **sold** at (`otwa_get_pool_pricing`), price and apply a resize (`otwa_quote_pool_resize`, `otwa_resize_pool`), manage the pool's own IPv4 block (`otwa_list_pool_ips`, `otwa_assign_pool_ips`) and tear one down (`otwa_terminate_pool`). Tool count is now 47.
- **The two money paths are gated and quotable.** `otwa_create_pool` and `otwa_resize_pool` both require `confirm: true`, and each has a quoting tool beside it that returns the exact figure the write will charge — including the prorated `chargeNow` on a resize, because **growing a pool is a purchase** while shrinking is not refunded. `otwa_terminate_pool` takes the full destructive guard plus an `expectedLabel` typo-guard, since it powers off every server in the pool at once.
- **`otwa_create_server` now documents `poolId` and `ipCount`.** A server built into a pool is FREE — checked against the pool's quota rather than the wallet, never charged, never renewed — so there is no price to quote for it, and add-ons are refused on it. `ipCount` chooses how many of the pool's own addresses it gets; **`ipCount: 0` is a private-only machine with no public interface, no default route and no internet at all**, which is what lets a pool run more servers than it has addresses.
- Unit descriptions spell out the block sizes everywhere they appear, because they are the easy thing to get wrong: `ram2gb` counts 2 GB blocks and `ip16` counts blocks of sixteen addresses.

## 0.7.0 — 2026-08-16

- **New tools: `otwa_list_addons` (`servers:read`), `otwa_purchase_addon` and `otwa_remove_addon` (`servers:write`)** — the add-on surface was entirely missing. `otwa_create_server` accepted an `addons` array while nothing here could tell you what a valid add-on id was; its own description pointed at an `otwa_list_addons`-equivalent that did not exist, so add-ons could only be ordered by guessing. `otwa_list_addons` returns extra IPs, /24 class blocks, the SEO IP Pack (7 dedicated IPs each from a different /24) and backups, with the wholesale price this key is charged, `retailPrice`, the prorated amount, and `owned` / `ownedByType` — only one add-on per type can be active. `otwa_purchase_addon` requires `confirm: true` because it charges the wallet immediately and raises the recurring price. `otwa_remove_addon` cancels one: no prorated refund, and for IP add-ons the addresses stop routing at once. `otwa_create_server`'s `addons` description now explains how to look ids up instead of naming a phantom tool. Tool count is now 36.

## 0.6.0 — 2026-07-07

- **New tools: `otwa_list_plan_options` (`servers:read`) + `otwa_change_server_plan` (`servers:write`)** — resize a server in place. `otwa_list_plan_options` returns the plans a server can switch to (same product family, same disk size). `otwa_change_server_plan` switches to one of them, applying a new vCPU/RAM allocation — the server reboots (~1 min) and disk is never changed. Only the recurring price changes (no proration on up-switch, no credit on down-switch). `otwa_change_server_plan` requires `confirm: true` because it reboots. Powers the new Cloud Router (MikroTik CHR) line, where you move between Router S/M/L. Tool count is now 33.

## 0.5.0 — 2026-06-28

- **New tool: `otwa_list_iso_library`** (`account:read`) — lists the ready-to-boot custom ISO images (MikroTik RouterOS, VyOS, FreeBSD, etc.). To deploy one, call `otwa_create_server` with `os: "custom-iso"` and `osTemplate` set to the ISO `id` from this tool. `otwa_create_server`'s `os`/`osTemplate` descriptions now document the custom-ISO path. Tool count is now 31.

## 0.4.3 — 2026-06-22

- **Docs: `otwa_get_server_stats` reports power state independently of telemetry.** The tool description now clarifies that `powerState` is always present for a provisioned server (read from the hypervisor, independent of the guest agent), while the `live` metrics block is `null` when the guest agent (VMware Tools) is quiet — meaning "running, no telemetry", **not** offline. A stopped server returns `powerState: POWERED_OFF` with `live: null`. Description-only; response shape and behavior unchanged. (Pairs with the otwa-cloud-api `/servers/:id/stats` hardening that always surfaces `powerState` and never nulls the whole response on a single sub-call failure.)

## 0.4.2 — 2026-06-19

- **Docs: Windows credentials are per-template.** `otwa_get_server_credentials` and `otwa_reset_server_password` tool descriptions no longer imply the Windows admin user is always `Administrator` / that credentials are root-SSH only. The Windows admin username is per-template (Administrator on Windows Server, **OtwaCloud** on Windows 11, whose built-in Administrator is disabled) — always use the returned `username` field. Description-only; response shape and behavior unchanged. (Pairs with the otwa-cloud-api `getCredentials` fix that now returns the correct per-template username.)

## 0.4.1 — 2026-05-31

- **Change: per-server snapshot cap lowered 10 → 2.** `otwa_create_snapshot` now allows at most **2** snapshots per server (was 10). The limit is enforced API-side, which returns a `validation_failed` error when full — delete one with `otwa_delete_snapshot` first. Tool description + docs updated to match.

## 0.4.0 — 2026-05-31

- **New: server snapshots.** Four tools for the full snapshot lifecycle, backed by real vSphere snapshots:
  - `otwa_list_snapshots` (scope: `servers:read`) — list a server's point-in-time disk snapshots.
  - `otwa_create_snapshot` (scope: `servers:write`) — capture a disk snapshot (max 10/server).
  - `otwa_revert_snapshot` (scope: `servers:destroy`) — roll the disk back to a snapshot. DESTRUCTIVE; guarded by `confirm` + `iAcknowledgeDataLoss` + an `expectedLabel` typo-guard (same pattern as `otwa_destroy_server`).
  - `otwa_delete_snapshot` (scope: `servers:write`) — remove a snapshot; non-destructive to live data, single `confirm` flag.
- Brings the toolset to 30 tools.

## 0.3.0 — 2026-05-26

- **🔧 Fix: default API base now includes `/api` global-prefix** (`https://api.otwa.cloud/api`). otwa-cloud-api uses NestJS `setGlobalPrefix('api')` so every endpoint is under `/api/v1/*`. v0.1.x + v0.2.0 shipped with the prefix missing — every stdio tool call 404'd. Latent bug closed.
- **Optional fire-and-forget telemetry** for tool calls. Posts `{toolName, transport, success, errorCode?, durationMs, clientLabel?}` to `api.otwa.cloud/api/v1/integrations/mcp/usage` after every invocation, using the caller's own API key.
  - **Hosted** (`mcp.otwa.cloud`): always on. We already see every request server-side; logging metadata has no privacy delta.
  - **stdio**: OFF by default. Set `OTWA_TELEMETRY=1` to opt in. The local CLI never makes surprise network calls without an explicit env flip.
- Single integration point: `instrumentRegisterTool()` in `_register.ts` monkey-patches `server.registerTool` so every tool — current and future — is auto-instrumented. Per-surface tool files don't need to know about telemetry at all.
- Failure classification: `classifyErrorFromResult()` maps `isError: true` results back to typed codes (`unauthorized | forbidden | payment_required | not_found | conflict | validation_failed | rate_limited | upstream_error | error`) so dashboard counters bucket failures meaningfully.

> v0.2.0 tag exists on GitHub but never published to npm (Actions outage 2026-05-26 dropped the event). v0.3.0 supersedes it with all 0.2.0 content + the prefix fix above.

## 0.2.0 — 2026-05-26

- New tool `otwa_get_reseller_state` (scope: `account:read`) — returns reseller tier, discount %, rolling 30-day GMV, and next-tier progression. Useful for resellers asking the AI "how close am I to the next tier?"
- Expanded README install instructions: now covers Claude Code, **Claude Desktop**, Cursor, Windsurf, **VS Code (Copilot Agent Mode)**, Zed, Continue, and **OpenCode**.
- Added README status badges: npm version, CI, license, Node engines, MCP transport.
- Added vitest scaffold under `test/` — 16 smoke tests for `_helpers`, `errors`, and the full tool-registration surface. CI now runs `pnpm test` on every push (Node 20 + 22 matrix).

## 0.1.1 — 2026-05-25

- Renamed bin entries from `otwa-mcp` / `otwa-mcp-http` to `mcp-server` / `mcp-server-http` so the unscoped package name matches the default bin — this makes `npx -y @otwa/mcp-server` resolve correctly (npx requires the bin name to match the unscoped package name when multiple bins exist).
- Help text now references `npx @otwa/mcp-server` instead of the old `otwa-mcp` binary.

## 0.1.0 — 2026-05-25

Initial release.

- 20 tools covering account, catalog, servers (CRUD + power + reinstall + stats + SSO), networking PTR, billing (read-only), wallet (read-only) and webhooks.
- Bearer-key auth against `https://api.otwa.cloud/v1/*`.
- Idempotency-Key auto-generation for `create_server` and `reinstall_server`.
- Three-layer safety on destructive operations: `confirm` flag, `expectedLabel` typo-guard, backend scope enforcement.
- Stdio transport; remote HTTP transport planned for 0.2.
