// The MCP server of the Claude Code plugin: newline-delimited JSON-RPC on stdio with one tool,
// `pick`, which returns only once the user has sent their picks.
//
// AGENTSEE_NO_OPEN=1 skips opening the browser. The picker URL is always logged to stderr.

import * as path from 'node:path';
import { openUrl, PickerResult, runPicker } from './picker';

const PROGRESS_MS = 15_000;
const VERSION = '0.1.0';

const running = new Map<unknown, AbortController>();

const send = (msg: object) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
const log = (line: string) => process.stderr.write(`agentsee: ${line}\n`);

function content(result: PickerResult) {
  if ('closed' in result) return [{ type: 'text', text: 'The user closed the picker without sending anything.' }];
  return [
    { type: 'image', mimeType: 'image/png', data: result.png.toString('base64') },
    { type: 'text', text: result.text },
  ];
}

async function pick(id: unknown, progressToken: unknown) {
  const abort = new AbortController();
  running.set(id, abort);
  const started = Date.now();
  let url = '';
  // Progress messages tell the client the tool is still alive while the user is picking.
  const timer = setInterval(() => {
    if (progressToken === undefined) return;
    const seconds = Math.round((Date.now() - started) / 1000);
    send({ method: 'notifications/progress', params: { progressToken, progress: seconds, message: `Waiting for Send at ${url}` } });
  }, PROGRESS_MS);
  try {
    const result = await runPicker({
      root: process.env.CLAUDE_PROJECT_DIR || process.cwd(),
      // The server and the helper sit together in dist/.
      helper: path.join(__dirname, 'agentsee-ax'),
      signal: abort.signal,
      onUrl: (link) => {
        url = link;
        log(`picker at ${link}`);
        if (!process.env.AGENTSEE_NO_OPEN) openUrl(link, log);
      },
      log,
    });
    send({ id, result: { content: content(result) } });
  } catch (err) {
    // A cancelled request gets no response.
    if (!abort.signal.aborted) send({ id, result: { content: [{ type: 'text', text: `AgentSee failed: ${(err as Error).message}` }], isError: true } });
  } finally {
    clearInterval(timer);
    running.delete(id);
  }
}

function onLine(line: string) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = msg;
  if (method === 'notifications/cancelled') return running.get(params?.requestId)?.abort();
  if (id === undefined) return;
  if (method === 'initialize') {
    return send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'agentsee', version: VERSION } } });
  }
  if (method === 'ping') return send({ id, result: {} });
  if (method === 'tools/list') {
    return send({
      id,
      result: {
        tools: [
          {
            name: 'pick',
            description:
              'Let the user point at parts of their running Android or iOS app. Opens a picker in the browser and blocks until they send their picks or close it. Returns the annotated screenshot with each pick’s component details, source locations and note.',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      },
    });
  }
  if (method === 'tools/call' && params?.name === 'pick') return void pick(id, params._meta?.progressToken);
  send({ id, error: { code: -32601, message: `Unknown method: ${method}` } });
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  const lines = (buffer + chunk).split('\n');
  buffer = lines.pop()!;
  for (const line of lines) onLine(line);
});
process.stdin.on('end', () => process.exit(0));
