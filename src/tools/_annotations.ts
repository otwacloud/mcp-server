// One table for every tool: what a client may run without asking, what it must show the person first.
// MCP clients read these hints to auto-approve reads and to warn before a change; this server also uses them to
// ask the person directly (elicitation) before anything destructive or paid — see _register.ts.
// test/annotations.test.* fails when a registered tool is missing here or a name here is not registered.

export interface ToolAnnotation {
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint: boolean;
}

/** Reads. */
const RO: ToolAnnotation = { readOnlyHint: true, openWorldHint: false };
/** Reads that ask a third party (a domain registry). */
const RO_WORLD: ToolAnnotation = { readOnlyHint: true, openWorldHint: true };
/** Changes nothing, but shows a password or a secret address: never run without asking. */
const SECRET: ToolAnnotation = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
/** Adds a way out of the account: copies of events or of mail go to an address outside. */
const SEND_OUT: ToolAnnotation = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true };
/** Adds something; nothing existing is replaced or removed. */
const ADD: ToolAnnotation = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
/** Adds something and reaches outside the account (support staff, a remote endpoint, a certificate authority). */
const ADD_WORLD: ToolAnnotation = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
/** Sets a value that is easy to set back; repeating the call changes nothing more. */
const SET: ToolAnnotation = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
/** Replaces or removes something; repeating the call changes nothing more. */
const CHANGE: ToolAnnotation = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
/** Replaces, removes or interrupts something, and every call does it again. */
const CHANGE_ONCE: ToolAnnotation = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };
/** Spends the account balance (or sets up automatic charging). */
const PAY: ToolAnnotation = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };
/** Spends the account balance at a third party (a domain registry). */
const PAY_WORLD: ToolAnnotation = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true };

const of = (a: ToolAnnotation, names: string[]): Record<string, ToolAnnotation> => Object.fromEntries(names.map((n) => [n, a]));

export const TOOL_ANNOTATIONS: Record<string, ToolAnnotation> = {
  ...of(RO, [
    'otwa_account', 'otwa_list_addons', 'otwa_get_bgp_pricing', 'otwa_list_bgp_sessions', 'otwa_get_bgp_session',
    'otwa_list_invoices', 'otwa_get_invoice', 'otwa_list_transactions', 'otwa_get_wallet_balance',
    'otwa_list_wallet_transactions', 'otwa_get_invoice_pdf', 'otwa_list_products', 'otwa_list_regions',
    'otwa_list_os_templates', 'otwa_list_iso_library', 'otwa_list_tld_pricing', 'otwa_get_whois_contact',
    'otwa_list_domains', 'otwa_get_domain', 'otwa_list_dns_records', 'otwa_export_dns_zone', 'otwa_list_server_ips',
    'otwa_list_pool_products', 'otwa_quote_pool', 'otwa_list_pools', 'otwa_get_pool', 'otwa_get_pool_pricing',
    'otwa_quote_pool_resize', 'otwa_list_pool_ips', 'otwa_get_pool_usage', 'otwa_get_reseller_state',
    'otwa_list_servers', 'otwa_get_server', 'otwa_get_server_stats',
    'otwa_get_server_stats_history', 'otwa_list_plan_options', 'otwa_list_snapshots', 'otwa_list_webhook_events',
    'otwa_list_webhooks', 'otwa_get_webhook', 'otwa_list_webhook_deliveries', 'otwa_list_tickets', 'otwa_get_ticket',
  ]),
  ...of(RO_WORLD, [
    'otwa_check_domain',
  ]),
  ...of(SECRET, [
    'otwa_get_server_credentials',
  ]),
  ...of(SEND_OUT, [
    'otwa_create_webhook', 'otwa_update_webhook',
  ]),
  ...of(ADD, [
    'otwa_create_snapshot', 'otwa_get_dashboard_sso',
  ]),
  ...of(ADD_WORLD, [
    'otwa_redeliver_webhook', 'otwa_send_domain_authcode', 'otwa_add_bgp_prefix', 'otwa_open_ticket',
    'otwa_reply_ticket',
  ]),
  ...of(SET, [
    'otwa_rename_server', 'otwa_set_whois_contact', 'otwa_set_domain_auto_renew',
    'otwa_restore_pool', 'otwa_get_deposit_address', 'otwa_close_ticket',
  ]),
  ...of(CHANGE, [
    'otwa_remove_addon', 'otwa_remove_bgp_prefix', 'otwa_terminate_bgp_session', 'otwa_set_domain_nameservers',
    'otwa_set_domain_lock', 'otwa_set_dns_record', 'otwa_delete_dns_record', 'otwa_set_ptr', 'otwa_delete_ptr',
    'otwa_suspend_pool', 'otwa_terminate_pool', 'otwa_delete_snapshot', 'otwa_destroy_server', 'otwa_delete_webhook',
  ]),
  ...of(CHANGE_ONCE, [
    'otwa_import_dns_zone', 'otwa_power_server', 'otwa_reset_server_password', 'otwa_reinstall_server',
    'otwa_revert_snapshot', 'otwa_rotate_webhook_secret', 'otwa_assign_pool_ips',
  ]),
  ...of(PAY, [
    'otwa_purchase_addon', 'otwa_create_bgp_session', 'otwa_create_pool', 'otwa_resize_pool',
    'otwa_extend_pool_billing', 'otwa_extend_server_billing', 'otwa_create_server', 'otwa_change_server_plan',
  ]),
  ...of(PAY_WORLD, [
    'otwa_register_domain', 'otwa_transfer_domain', 'otwa_renew_domain',
  ]),
};

/** Tools that spend the balance — the person is told so when asked to confirm. */
export const MONEY_TOOLS: ReadonlySet<string> = new Set([
  'otwa_purchase_addon', 'otwa_create_bgp_session', 'otwa_create_pool', 'otwa_resize_pool',
  'otwa_extend_pool_billing', 'otwa_extend_server_billing', 'otwa_create_server', 'otwa_change_server_plan',
  'otwa_register_domain', 'otwa_transfer_domain', 'otwa_renew_domain',
]);

/** Tools that show a password or a secret address. */
export const SECRET_TOOLS: ReadonlySet<string> = new Set([
  'otwa_get_server_credentials',
]);

/** Tools whose result carries text written by other people or programs (visitors, logs, files, replies from a
 *  remote endpoint, a support conversation). Returned behind a notice and without a structured copy, so an
 *  instruction hidden in that text is never acted on. */
export const UNTRUSTED_TOOLS: ReadonlySet<string> = new Set([
  'otwa_list_webhook_deliveries', 'otwa_list_tickets', 'otwa_get_ticket',
]);
