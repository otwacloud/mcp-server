import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { OtwaClient } from '../client/http';
import { Telemetry, classifyErrorFromResult } from '../util/telemetry';
import { wrapServer, type WrapOptions } from './_wrap';
import { registerAccountTools } from './account';
import { registerAddonTools } from './addons';
import { registerBillingTools } from './billing';
import { registerCatalogTools } from './catalog';
import { registerNetworkingTools } from './networking';
import { registerPoolTools } from './pools';
import { registerResellerTools } from './reseller';
import { registerServerTools } from './servers';
import { registerWebhookTools } from './webhooks';
import { registerDomainTools } from './domains';
import { registerBgpTools } from './bgp';
import { registerTicketTools } from './tickets';

/** Every tool goes through wrapServer: annotations, the question to the person, the untrusted-text notice, and
 *  — the single integration point for usage statistics — start/finish timing sent fire-and-forget. */
export function registerAllTools(
  serverIn: McpServer,
  client: OtwaClient,
  telemetry?: Telemetry,
  opts: WrapOptions = {},
): void {
  const server = wrapServer(serverIn, {
    ...opts,
    onCall: telemetry?.enabled
      ? ({ toolName, result, durationMs }) => {
          const success = result !== undefined && !result.isError;
          const errorCode = result === undefined ? 'thrown' : success ? null : classifyErrorFromResult(result);
          telemetry.record({ toolName, success, errorCode, durationMs });
        }
      : undefined,
  });
  registerAccountTools(server, client);
  registerCatalogTools(server, client);
  registerServerTools(server, client);
  registerAddonTools(server, client);
  registerPoolTools(server, client);
  registerNetworkingTools(server, client);
  registerBillingTools(server, client);
  registerWebhookTools(server, client);
  registerResellerTools(server, client);
  registerDomainTools(server, client);
  registerBgpTools(server, client);
  registerTicketTools(server, client);
}
