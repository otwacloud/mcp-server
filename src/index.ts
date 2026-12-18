#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server';
import { readEnv } from './util/env';
import { packageInfo } from './util/version';
import { whoami } from './util/whoami';

async function main(): Promise<void> {
  // Surface CLI version/help without trying to read the API key — useful for
  // doctor-style checks before the customer has set OTWA_API_KEY.
  const argv = process.argv.slice(2);
  if (argv.includes('--version') || argv.includes('-v')) {
    const pkg = packageInfo();
    process.stdout.write(`${pkg.name} ${pkg.version}\n`);
    return;
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    printHelp();
    return;
  }

  let env;
  try {
    env = readEnv();
  } catch (err: unknown) {
    // Write to stderr so it shows up in MCP-client logs; exit non-zero so
    // the client surfaces it as an install error.
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[otwa-mcp] ${msg}\n`);
    process.exit(1);
  }

  // Which scopes the key carries decides which tools are listed. If the API cannot be asked, list everything —
  // the API still checks every call. A refused key is reported here and on every tool call.
  const pkg = packageInfo();
  const who = await whoami(env.apiBase, env.apiKey, `${pkg.name}/${pkg.version}`);
  if (who.status === 'invalid') process.stderr.write(`[otwa-mcp] the API refused OTWA_API_KEY: ${who.message}\n`);
  const server = createServer(env, { scopes: who.status === 'ok' ? who.scopes : null });
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Graceful shutdown so the LLM client doesn't see a hang on Ctrl-C / SIGTERM.
  const shutdown = async (signal: string): Promise<void> => {
    try {
      await server.close();
    } catch {
      // best-effort
    }
    process.stderr.write(`[otwa-mcp] shutdown on ${signal}\n`);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

function printHelp(): void {
  const pkg = packageInfo();
  process.stdout.write(
    `${pkg.name} ${pkg.version}\n` +
      '\n' +
      'Official Model Context Protocol server for otwa.cloud.\n' +
      '\n' +
      'Usage:\n' +
      '  npx @otwa/mcp-server          Start the stdio MCP server (the normal case —\n' +
      '                                spawned by Claude Code, Cursor, Windsurf, Zed)\n' +
      '  npx @otwa/mcp-server --version  Print version and exit\n' +
      '  npx @otwa/mcp-server --help     Show this help\n' +
      '\n' +
      'Environment:\n' +
      '  OTWA_API_KEY        Required. Generate at https://otwa.cloud/dashboard/api\n' +
      '  OTWA_API_BASE       Optional. Default https://api.otwa.cloud\n' +
      '  OTWA_TELEMETRY      Optional. Set to 1 to send anonymous usage pings.\n' +
      '\n' +
      'Docs: https://otwa.cloud/docs/integrations/mcp\n',
  );
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.stack || err.message : String(err);
  process.stderr.write(`[otwa-mcp] fatal: ${msg}\n`);
  process.exit(1);
});
